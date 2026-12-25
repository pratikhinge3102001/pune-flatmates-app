import { NextResponse } from "next/server";
import { guessJobCategory } from "@/lib/jobs";
import { SEO_AREAS } from "@/lib/seo-areas";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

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

const GENERIC_BANNER_RE =
  /^(?:urgent\s+hiring|hiring\s+alert|job\s+alert|freshers?\s+job|walk[\s-]?in\s+drive|apply\s+now|we\s+are\s+hiring|job\s+opening|pune\s+jobs?|mega\s+drive|off[\s-]?campus|join\s+our|share\s+with|follow\s+us|telegram|whatsapp|#[a-z0-9_]+)$/i;

const GENERIC_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "yahoo.co.in",
  "outlook.com",
  "hotmail.com",
  "rediffmail.com",
  "icloud.com",
  "protonmail.com",
  "live.com",
]);

function stripEmojisAndNoise(line: string): string {
  return line
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, " ")
    .replace(/^[\s\-–—•*#:|!>]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function contentFingerprint(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/[^\s]+/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 140);
}

function parseJobText(raw: string) {
  const clean = raw
    .replace(/https?:\/\/(?:t\.me|telegram\.me)\/[^\s]+/gi, "")
    .replace(/(?:^|\s)@[a-zA-Z0-9_]{4,}/g, "")
    .trim();
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lower = clean.toLowerCase();

  const companyMatch =
    clean.match(/(?:company(?:\s+name)?|organization|employer|client)\s*[:\-–]\s*([^\n]{2,60})/i) ||
    clean.match(/^([A-Z][A-Za-z0-9&.,' -]{2,45})\s+(?:is\s+hiring|hiring\s+for|recruitment|off[\s-]?campus)/im);
  const roleMatch = clean.match(
    /(?:role|position|profile|designation|hiring\s+for|job\s+title|vacancy|post)\s*[:\-–]\s*([^\n]{3,80})/i
  );
  const salaryMatch = clean.match(/(?:salary|ctc|package|stipend|pay)\s*[:\-–]\s*([^\n]{2,50})/i);
  const urlMatch = clean.match(/https?:\/\/(?!(?:t\.me|telegram\.me))[^\s<>"]+/i);
  const emailMatch = clean.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = clean.match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/);

  // Pick a meaningful non-banner line for title fallback
  let meaningfulLine = "";
  for (const line of lines) {
    const cleaned = stripEmojisAndNoise(line);
    if (cleaned.length < 5) continue;
    if (GENERIC_BANNER_RE.test(cleaned)) continue;
    if (/^(?:location|experience|exp|salary|ctc|apply|email|link|website|contact|qualification|skills|batch)\s*[:\-]/i.test(cleaned)) {
      continue;
    }
    meaningfulLine = cleaned;
    break;
  }
  const fallbackTitle = meaningfulLine || stripEmojisAndNoise(lines[0] || "") || "Pune Job Opening";

  // Infer company from corporate email domain if not explicitly stated
  let inferredCompany = companyMatch?.[1]?.trim() || "";
  if (!inferredCompany && emailMatch?.[0]) {
    const domain = emailMatch[0].split("@")[1]?.toLowerCase() || "";
    if (domain && !GENERIC_EMAIL_DOMAINS.has(domain)) {
      const base = domain.split(".")[0];
      if (base && base.length >= 2) {
        inferredCompany = base.charAt(0).toUpperCase() + base.slice(1);
      }
    }
  }

  let areaName = "Pune";
  for (const a of SEO_AREAS) {
    if (a.matchTerms.some((t) => lower.includes(t))) {
      areaName = a.name;
      break;
    }
  }

  return {
    title: stripEmojisAndNoise(roleMatch?.[1] || fallbackTitle).slice(0, 120) || "Pune Job Opening",
    company: (stripEmojisAndNoise(inferredCompany) || "Hiring in Pune").slice(0, 80),
    area_name: areaName,
    category: guessJobCategory(clean),
    work_mode: (/\bremote\b|\bwfh\b/.test(lower) ? "remote" : /\bhybrid\b/.test(lower) ? "hybrid" : "onsite") as
      | "onsite"
      | "hybrid"
      | "remote",
    job_type: (/\bintern\b|\binternship\b/.test(lower)
      ? "internship"
      : /\bpart[\s-]?time\b/.test(lower)
        ? "part_time"
        : /\bcontract\b/.test(lower)
          ? "contract"
          : "full_time") as "full_time" | "internship" | "part_time" | "contract",
    experience_level: (/\bfresher\b|\b0[\s-]+1\b|\bgraduate\b|\b202[456]\s*batch\b/.test(lower)
      ? "fresher"
      : /\b[123][\s-]+3\b/.test(lower)
        ? "1_3_yrs"
        : /\b[345][\s-]+5\b/.test(lower)
          ? "3_5_yrs"
          : /\b[5-9]\+\s*yr/.test(lower)
            ? "5_plus_yrs"
            : "any") as "fresher" | "1_3_yrs" | "3_5_yrs" | "5_plus_yrs" | "any",
    salary_text: salaryMatch?.[1]?.trim().slice(0, 60) || null,
    apply_url: urlMatch?.[0] || null,
    contact_email: emailMatch?.[0] || null,
    contact_phone: phoneMatch?.[0] || null,
    description: clean.slice(0, 1800),
  };
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const mode = body?.mode === "bulk_paste" ? "bulk_paste" : "telegram";

  // Load existing jobs FIRST so Telegram pagination can automatically skip already-imported
  // posts and fetch older unseen messages via ?before=<oldestId>
  const { data: existingRows } = await auth.supabase
    .from("jobs")
    .select("source_ref, title, company, description")
    .order("created_at", { ascending: false })
    .limit(2000);

  const existingRefs = new Set<string>();
  const existingKeys = new Set<string>();
  const existingFingerprints = new Set<string>();

  for (const r of existingRows || []) {
    if (r.source_ref) existingRefs.add(String(r.source_ref));
    if (r.title && r.company && String(r.company).toLowerCase() !== "hiring in pune") {
      existingKeys.add(`${String(r.title).trim().toLowerCase()}|${String(r.company).trim().toLowerCase()}`);
    }
    if (r.description) {
      const fp = contentFingerprint(String(r.description));
      if (fp.length >= 25) existingFingerprints.add(fp);
    }
  }

  const items: { sourceRef: string | null; text: string }[] = [];
  let alreadySeenSkipped = 0;

  if (mode === "bulk_paste") {
    const raw = String(body?.raw_text || "").trim();
    const chunks = /^\s*[-=]{3,}\s*$/m.test(raw)
      ? raw.split(/^\s*[-=]{3,}\s*$/m)
      : raw.split(/\n{3,}/);
    for (const c of chunks.map((s) => s.trim()).filter((s) => s.length >= 25).slice(0, 500)) {
      items.push({ sourceRef: null, text: c });
    }
  } else {
    const rawList = String(body?.channel || "")
      .split(/[\n,;]+/)
      .map(extractChannelUsername)
      .filter((u): u is string => Boolean(u));
    const usernames = Array.from(new Set(rawList)).slice(0, 8);
    const limit = Math.min(500, Math.max(1, Number(body?.limit) || 50));
    if (usernames.length === 0) {
      return NextResponse.json({ error: "Enter at least one public Telegram jobs channel." }, { status: 400 });
    }

    const MAX_PAGES_PER_CHANNEL = 35;
    const deadlineMs = Date.now() + 45_000;

    await Promise.all(
      usernames.map(async (username) => {
        let beforeId: number | null = null;
        let collectedForChannel = 0;
        const visitedPostIds = new Set<string>();

        for (let page = 0; page < MAX_PAGES_PER_CHANNEL && collectedForChannel < limit; page++) {
          if (Date.now() > deadlineMs) break;
          try {
            const url = beforeId
              ? `https://t.me/s/${username}?before=${beforeId}`
              : `https://t.me/s/${username}`;
            const res = await fetch(url, {
              headers: { "User-Agent": "Mozilla/5.0 (compatible; PuneSettleJobs/1.0)" },
              cache: "no-store",
            });
            if (!res.ok) break;
            const html = await res.text();
            const rawBlocks = html.split('data-post="').slice(1);
            if (rawBlocks.length === 0) break;

            let minNumericId = Infinity;
            const pagePosts: { postId: string; text: string }[] = [];

            for (const block of rawBlocks) {
              const postId = block.split('"')[0];
              if (!postId || visitedPostIds.has(postId)) continue;
              visitedPostIds.add(postId);

              const numPart = Number(postId.split("/")[1]);
              if (Number.isFinite(numPart) && numPart > 0 && numPart < minNumericId) {
                minNumericId = numPart;
              }

              const textMatch = block.match(
                /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i
              );
              if (!textMatch) continue;
              const cleanText = decodeHtml(textMatch[1]);
              if (cleanText.length < 25) continue;
              pagePosts.push({ postId, text: cleanText });
            }

            // Process newest-first within each page
            for (const post of pagePosts.reverse()) {
              if (collectedForChannel >= limit) break;
              const ref = `tg-job:${post.postId}`;
              if (existingRefs.has(ref)) {
                alreadySeenSkipped++;
                continue;
              }
              items.push({ sourceRef: ref, text: post.text });
              collectedForChannel++;
            }

            // Stop if we can't paginate further back
            if (!Number.isFinite(minNumericId) || minNumericId <= 1 || minNumericId === beforeId) {
              break;
            }
            beforeId = minNumericId;
          } catch {
            break;
          }
        }
      })
    );
  }

  let inserted = 0;
  let skippedDuplicates = alreadySeenSkipped;
  let failed = 0;
  let firstError: string | null = null;

  const rowsToInsert: Record<string, unknown>[] = [];

  for (const item of items) {
    if (item.sourceRef && existingRefs.has(item.sourceRef)) {
      skippedDuplicates++;
      continue;
    }
    const p = parseJobText(item.text);
    const fp = contentFingerprint(p.description);
    const hasSpecificCompany = p.company.toLowerCase() !== "hiring in pune";
    const key = `${p.title.toLowerCase()}|${p.company.toLowerCase()}`;

    if ((fp.length >= 25 && existingFingerprints.has(fp)) || (hasSpecificCompany && existingKeys.has(key))) {
      skippedDuplicates++;
      continue;
    }

    if (item.sourceRef) existingRefs.add(item.sourceRef);
    if (fp.length >= 25) existingFingerprints.add(fp);
    if (hasSpecificCompany) existingKeys.add(key);

    rowsToInsert.push({
      owner_id: auth.adminUserId,
      title: p.title.length >= 4 ? p.title : `${p.title} Job`,
      company: p.company,
      category: p.category,
      area_name: p.area_name,
      work_mode: p.work_mode,
      job_type: p.job_type,
      experience_level: p.experience_level,
      salary_text: p.salary_text,
      skills: [],
      description: p.description.length >= 15 ? p.description : `${p.title} at ${p.company}`,
      apply_url: p.apply_url,
      contact_email: p.contact_email,
      contact_phone: p.contact_phone,
      status: "pending_review",
      is_verified: false,
      source_type: mode === "telegram" ? "telegram" : "admin_import",
      source_ref: item.sourceRef,
    });
  }

  // Batch insert in chunks of 50 for fast 500-row imports (with row-level fallback on error)
  const BATCH_SIZE = 50;
  for (let i = 0; i < rowsToInsert.length; i += BATCH_SIZE) {
    const chunk = rowsToInsert.slice(i, i + BATCH_SIZE);
    const { error } = await auth.supabase.from("jobs").insert(chunk);
    if (!error) {
      inserted += chunk.length;
    } else {
      for (const row of chunk) {
        const { error: rowErr } = await auth.supabase.from("jobs").insert(row);
        if (!rowErr) inserted++;
        else {
          failed++;
          if (!firstError) firstError = rowErr.message;
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    source: mode,
    fetched: items.length + alreadySeenSkipped,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
