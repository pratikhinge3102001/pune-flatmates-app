import { NextResponse } from "next/server";
import { runPreModeration, stripPrivateContacts } from "@/lib/ai";
import { resolveChannelSlug } from "@/lib/format";
import { authorizeAdminRequest } from "@/lib/supabase/admin";
import { parseTelegramPost } from "@/lib/telegram-parser";

export const maxDuration = 60;

interface RedditChild {
  data?: {
    id?: string;
    title?: string;
    selftext?: string;
    permalink?: string;
    author?: string;
    created_utc?: number;
  };
}

const DEFAULT_PUNE_SUBREDDITS = [
  "PuneClassifieds",
  "pune",
  "PCMC",
  "PuneFlatmates",
  "PuneRentals",
  "PuneRealEstate",
];

const ROOM_KEYWORDS =
  /\b(flatmate|flatmates|roommate|room|pg|hostel|1bhk|2bhk|3bhk|1rk|bhk|rent|vacancy|vacancies|sharing|flat|accommodation|co-living|coliving)\b/i;

const PUNE_LOCATION_HINT =
  /\b(pune|pcmc|wakad|hinjewadi|baner|balewadi|kothrud|viman\s?nagar|kharadi|hadapsar|magarpatta|aundh|pimpri|chinchwad|akurdi|nigdi|ravet|punawale|tathawade|chakan|bavdhan|pashan|sus|bhumkar|shivajinagar|fc\s?road|jm\s?road|deccan|koregaon|kalyani|yerwada|lohegaon|wagholi|undri|kondhwa|katraj|sinhagad|warje|karve|kalewadi|rahatani|pimple\s?saudagar|pimple\s?nilakh|pimple\s?gurav|sangvi|bhosari|moshi|talegaon|dhanori|tingre|mundhwa|keshav\s?nagar|fursungi|manjari|narhe|ambegaon|dhankawadi|bibwewadi|camp|swargate|sb\s?road|senapati|model\s?colony|prabhat|erandwane|law\s?college)\b/i;

const REDDIT_UA = "web:punesettle:v1.0.0 (by /u/punesettle_app)";

async function getRedditOAuthToken(): Promise<string | null> {
  const clientId = process.env.REDDIT_CLIENT_ID?.trim();
  const clientSecret = process.env.REDDIT_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  try {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const res = await fetch("https://www.reddit.com/api/v1/access_token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": REDDIT_UA,
      },
      body: "grant_type=client_credentials",
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { access_token?: string };
    return json.access_token || null;
  } catch {
    return null;
  }
}

async function fetchRedditJson(
  url: string,
  oauthToken: string | null
): Promise<{ children: RedditChild[]; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": REDDIT_UA,
        ...(oauthToken ? { Authorization: `Bearer ${oauthToken}` } : {}),
      },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return { children: [], status: res.status };
    const json = (await res.json()) as { data?: { children?: RedditChild[] } };
    return { children: json.data?.children || [], status: res.status };
  } catch {
    return { children: [], status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const rawSubInput = String(body?.subreddit || "all").trim();
  const query = String(body?.query || "flatmate OR PG OR room OR BHK").trim();
  const limit = Math.min(40, Math.max(1, Number(body?.limit) || 20));

  const isAll = !rawSubInput || rawSubInput.toLowerCase() === "all";
  const subreddits = isAll
    ? DEFAULT_PUNE_SUBREDDITS
    : rawSubInput
        .split(/[,\s+]+/)
        .map((s) => s.trim().replace(/^r\//i, "").replace(/[^a-zA-Z0-9_]/g, ""))
        .filter(Boolean);

  if (subreddits.length === 0) {
    return NextResponse.json(
      { error: "Enter 'all' or valid subreddit names (e.g., PuneClassifieds, pune, PCMC)." },
      { status: 400 }
    );
  }

  const oauthToken = await getRedditOAuthToken();
  const baseHost = oauthToken ? "https://oauth.reddit.com" : "https://www.reddit.com";

  const perSourceLimit = Math.min(20, Math.max(8, Math.ceil(limit / 2)));
  const urls: string[] = subreddits.map((sub) =>
    query
      ? `${baseHost}/r/${sub}/search.json?q=${encodeURIComponent(query)}&restrict_sr=1&sort=new&limit=${perSourceLimit}`
      : `${baseHost}/r/${sub}/new.json?limit=${perSourceLimit}`
  );

  // When searching all Pune & PCMC communities, also include a global Reddit search for Pune/PCMC room/PG posts
  if (isAll) {
    const globalQ = `(Pune OR PCMC OR Wakad OR Hinjewadi OR Baner OR Kharadi OR Kothrud) (${query || "flatmate OR PG OR room OR BHK"})`;
    urls.push(
      `${baseHost}/search.json?q=${encodeURIComponent(globalQ)}&sort=new&limit=${perSourceLimit}`
    );
  }

  const settled = await Promise.allSettled(urls.map((u) => fetchRedditJson(u, oauthToken)));
  const seenIds = new Set<string>();
  const combinedChildren: RedditChild[] = [];
  let blockedCount = 0;

  for (const r of settled) {
    if (r.status !== "fulfilled") continue;
    if (r.value.status === 403 || r.value.status === 429) blockedCount++;
    for (const child of r.value.children) {
      const id = child.data?.id || child.data?.permalink;
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      combinedChildren.push(child);
    }
  }

  if (combinedChildren.length === 0 && blockedCount > 0 && !oauthToken) {
    return NextResponse.json(
      {
        error:
          "Reddit blocked unauthenticated server requests (HTTP 403). Add free REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET (from reddit.com/prefs/apps) in Vercel & .env.local to enable OAuth access.",
      },
      { status: 502 }
    );
  }

  // Sort newest first across all communities
  combinedChildren.sort((a, b) => (b.data?.created_utc || 0) - (a.data?.created_utc || 0));

  const relevantPosts = combinedChildren
    .map((c) => c.data)
    .filter((d): d is NonNullable<RedditChild["data"]> => {
      if (!d?.title || !d?.permalink) return false;
      const combined = `${d.title}\n${d.selftext || ""}`;
      if (combined.length < 20 || !ROOM_KEYWORDS.test(combined)) return false;
      // For global search results outside Pune subreddits, require a Pune/PCMC location mention
      const inPuneSub = subreddits.some((s) =>
        d.permalink!.toLowerCase().startsWith(`/r/${s.toLowerCase()}/`)
      );
      return inPuneSub || PUNE_LOCATION_HINT.test(combined);
    })
    .slice(0, limit);

  const { data: existingRows } = await auth.supabase
    .from("listings")
    .select("source_ref, title, rent");

  const existingRefs = new Set<string>();
  const existingTitleRent = new Set<string>();
  for (const row of existingRows || []) {
    if (row.source_ref) existingRefs.add(String(row.source_ref));
    if (row.title && row.rent != null) {
      existingTitleRent.add(`${String(row.title).trim().toLowerCase()}|${row.rent}`);
    }
  }

  let inserted = 0;
  let skippedDuplicates = 0;

  for (const post of relevantPosts) {
    const sourceUrl = `https://www.reddit.com${post.permalink}`;
    if (existingRefs.has(sourceUrl)) {
      skippedDuplicates++;
      continue;
    }

    const combinedText = `${post.title}\n${post.selftext || ""}`.trim();
    const parsed = parseTelegramPost(combinedText, {
      sourceId: post.id,
      sourceUrl,
    });
    const title = (post.title || parsed.title).trim().slice(0, 120);
    const titleRentKey = `${title.toLowerCase()}|${Math.max(1000, parsed.rent)}`;
    if (existingTitleRent.has(titleRentKey)) {
      skippedDuplicates++;
      continue;
    }

    const cleanDescription = stripPrivateContacts(
      (post.selftext || post.title || parsed.description).trim()
    );
    const mod = await runPreModeration({
      type: "room",
      title,
      description: combinedText,
      rent: parsed.rent,
      isBroker: parsed.is_broker,
    });

    const phone = parsed.phone || null;
    const whatsapp = parsed.whatsapp || null;

    const { error } = await auth.supabase.from("listings").insert({
      owner_id: auth.adminUserId,
      channel_slug: resolveChannelSlug(parsed.area_name || parsed.channel_slug),
      area_name: parsed.area_name || "Pune",
      listing_category: parsed.listing_category,
      title,
      description: cleanDescription.length >= 10 ? cleanDescription : `${title} — Pune`,
      room_type: parsed.room_type,
      gender_pref: parsed.gender_pref,
      furnishing: parsed.furnishing,
      rent: Math.max(1000, parsed.rent),
      deposit: Math.max(0, parsed.deposit),
      vacancies: Math.max(1, parsed.vacancies),
      pg_sharing: parsed.pg_sharing,
      pg_occupant: parsed.pg_occupant,
      pg_food_included: parsed.pg_food_included,
      pg_meals: parsed.pg_meals,
      pg_services: parsed.pg_services,
      pg_rules: parsed.pg_rules,
      pg_gate_closing: parsed.pg_gate_closing,
      pg_room_options: parsed.pg_room_options || [],
      is_broker: parsed.is_broker,
      hide_contact: parsed.listing_category !== "pg",
      address_line1: parsed.address_line1 || parsed.area_name || "Pune",
      landmark: parsed.landmark || parsed.area_name || "Pune",
      pincode: /^[0-9]{6}$/.test(parsed.pincode) ? parsed.pincode : "411057",
      city: parsed.city || "Pune",
      state: "Maharashtra",
      country: "India",
      phone,
      whatsapp,
      email: !phone && !whatsapp ? "admin@punesettle.local" : null,
      status: "pending_review",
      ai_risk_level: mod.riskLevel,
      ai_risk_reasons: mod.reasons,
      ai_checked_at: new Date().toISOString(),
      source_type: "admin_import",
      source_ref: sourceUrl,
      is_unclaimed: false,
    });

    if (!error) {
      inserted++;
      existingRefs.add(sourceUrl);
      existingTitleRent.add(titleRentKey);
    } else {
      skippedDuplicates++;
    }
  }

  return NextResponse.json({
    ok: true,
    subreddit: isAll ? "all (Pune & PCMC communities)" : subreddits.join(", "),
    fetched: relevantPosts.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
  });
}
