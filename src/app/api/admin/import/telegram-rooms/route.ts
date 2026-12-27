import { NextResponse } from "next/server";
import { runPreModeration, stripPrivateContacts } from "@/lib/ai";
import { resolveChannelSlug } from "@/lib/format";
import { authorizeAdminRequest } from "@/lib/supabase/admin";
import { parseTelegramPost } from "@/lib/telegram-parser";

export const maxDuration = 60;

function decodeHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function extractChannelUsername(input: string): string | null {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/t\.me\/(?:s\/)?([a-zA-Z0-9_]{3,64})/i);
  if (urlMatch) return urlMatch[1];
  const handle = trimmed.replace(/^@/, "");
  if (/^[a-zA-Z0-9_]{3,64}$/.test(handle)) return handle;
  return null;
}

async function fetchChannelPosts(
  username: string,
  perChannelLimit: number
): Promise<{ username: string; posts: { postId: string; sourceUrl: string; text: string }[]; error?: string }> {
  try {
    const res = await fetch(`https://t.me/s/${username}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; IndiaSettleImporter/1.0)",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        username,
        posts: [],
        error: `@${username}: HTTP ${res.status}`,
      };
    }

    const html = await res.text();
    const blocks = html.split('data-post="').slice(1);
    const rawPosts: { postId: string; sourceUrl: string; text: string }[] = [];

    for (const block of blocks) {
      const postId = block.split('"')[0];
      const textMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      if (!textMatch) continue;
      const cleanText = decodeHtml(textMatch[1]);
      if (cleanText.length < 20) continue;
      rawPosts.push({
        postId,
        sourceUrl: `https://t.me/${postId}`,
        text: cleanText,
      });
    }

    return {
      username,
      posts: rawPosts.reverse().slice(0, perChannelLimit),
    };
  } catch {
    return { username, posts: [], error: `@${username}: network error` };
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const rawInputList: string[] = Array.isArray(body?.channels)
    ? body.channels.map(String)
    : String(body?.channel || "")
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const usernames = Array.from(
    new Set(rawInputList.map(extractChannelUsername).filter((u): u is string => Boolean(u)))
  ).slice(0, 10);

  const perChannelLimit = Math.min(30, Math.max(1, Number(body?.limit) || 15));

  if (usernames.length === 0) {
    return NextResponse.json(
      {
        error:
          "Enter at least one valid public Telegram channel username or URL (e.g., pune_flatmates or multiple separated by commas/new lines).",
      },
      { status: 400 }
    );
  }

  const channelResults = await Promise.all(
    usernames.map((u) => fetchChannelPosts(u, perChannelLimit))
  );

  const allPosts = channelResults.flatMap((r) => r.posts);
  const channelErrors = channelResults.map((r) => r.error).filter((e): e is string => Boolean(e));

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
  let failed = 0;
  let firstError: string | null = channelErrors[0] || null;

  for (const item of allPosts) {
    if (existingRefs.has(item.sourceUrl)) {
      skippedDuplicates++;
      continue;
    }

    const parsed = parseTelegramPost(item.text, {
      sourceId: item.postId,
      sourceUrl: item.sourceUrl,
    });
    const safeTitle = (parsed.title.trim().length < 5 ? `${parsed.title.trim()} Room` : parsed.title.trim()).slice(0, 120);
    const rentVal = Math.max(0, parsed.rent || 0);
    const titleRentKey = `${safeTitle.toLowerCase()}|${rentVal}`;
    if (existingTitleRent.has(titleRentKey)) {
      skippedDuplicates++;
      continue;
    }

    const cleanDescription = stripPrivateContacts(parsed.description);
    const mod = await runPreModeration({
      type: "room",
      title: safeTitle,
      description: item.text,
      rent: rentVal,
      isBroker: parsed.is_broker,
    });

    const phone = parsed.phone || null;
    const whatsapp = parsed.whatsapp || null;

    const { error } = await auth.supabase.from("listings").insert({
      owner_id: auth.adminUserId,
      channel_slug: resolveChannelSlug(parsed.area_name || parsed.channel_slug),
      area_name: parsed.area_name || "Pune",
      listing_category: parsed.listing_category,
      title: safeTitle,
      description: cleanDescription.length >= 10 ? cleanDescription : `${cleanDescription} — Pune`,
      room_type: parsed.room_type,
      gender_pref: parsed.gender_pref,
      furnishing: parsed.furnishing,
      rent: rentVal,
      deposit: Math.max(0, parsed.deposit || 0),
      vacancies: Math.max(1, parsed.vacancies || 1),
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
      email: !phone && !whatsapp ? "admin@indiasettle.local" : null,
      status: "pending_review",
      ai_risk_level: mod.riskLevel,
      ai_risk_reasons: mod.reasons,
      ai_checked_at: new Date().toISOString(),
      source_type: "admin_import",
      source_ref: item.sourceUrl,
      is_unclaimed: false,
    });

    if (!error) {
      inserted++;
      existingRefs.add(item.sourceUrl);
      existingTitleRent.add(titleRentKey);
    } else {
      failed++;
      if (!firstError) firstError = error.message;
    }
  }

  return NextResponse.json({
    ok: true,
    channels: usernames,
    fetched: allPosts.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
