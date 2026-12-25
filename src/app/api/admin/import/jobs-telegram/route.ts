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

function parseJobText(raw: string) {
  const clean = raw
    .replace(/https?:\/\/(?:t\.me|telegram\.me)\/[^\s]+/gi, "")
    .replace(/(?:^|\s)@[a-zA-Z0-9_]{4,}/g, "")
    .trim();
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const firstLine = lines.find((l) => l.length >= 5) || "Pune Job Opening";
  const lower = clean.toLowerCase();

  const companyMatch = clean.match(/(?:company|organization|employer)\s*[:\-]\s*([^\n]{2,60})/i);
  const roleMatch = clean.match(/(?:role|position|profile|hiring for|job title)\s*[:\-]\s*([^\n]{3,80})/i);
  const salaryMatch = clean.match(/(?:salary|ctc|package|stipend)\s*[:\-]\s*([^\n]{2,50})/i);
  const urlMatch = clean.match(/https?:\/\/(?!(?:t\.me|telegram\.me))[^\s<>"]+/i);
  const emailMatch = clean.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = clean.match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/);

  let areaName = "Pune";
  for (const a of SEO_AREAS) {
    if (a.matchTerms.some((t) => lower.includes(t))) {
      areaName = a.name;
      break;
    }
  }

  return {
    title: (roleMatch?.[1] || firstLine).trim().slice(0, 120),
    company: (companyMatch?.[1] || "Hiring in Pune").trim().slice(0, 80),
    area_name: areaName,
    category: guessJobCategory(clean),
    work_mode: (/\bremote\b/.test(lower) ? "remote" : /\bhybrid\b/.test(lower) ? "hybrid" : "onsite") as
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
    experience_level: (/\bfresher\b|\b0[\s-]+1\b|\bgraduate\b/.test(lower)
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
  const items: { sourceRef: string | null; text: string }[] = [];

  if (mode === "bulk_paste") {
    const raw = String(body?.raw_text || "").trim();
    const chunks = /^\s*[-=]{3,}\s*$/m.test(raw)
      ? raw.split(/^\s*[-=]{3,}\s*$/m)
      : raw.split(/\n{3,}/);
    for (const c of chunks.map((s) => s.trim()).filter((s) => s.length >= 25).slice(0, 30)) {
      items.push({ sourceRef: null, text: c });
    }
  } else {
    const rawList = String(body?.channel || "")
      .split(/[\n,;]+/)
      .map(extractChannelUsername)
      .filter((u): u is string => Boolean(u));
    const usernames = Array.from(new Set(rawList)).slice(0, 8);
    const limit = Math.min(25, Math.max(1, Number(body?.limit) || 15));
    if (usernames.length === 0) {
      return NextResponse.json({ error: "Enter at least one public Telegram jobs channel." }, { status: 400 });
    }
    await Promise.all(
      usernames.map(async (username) => {
        try {
          const res = await fetch(`https://t.me/s/${username}`, {
            headers: { "User-Agent": "Mozilla/5.0 (compatible; PuneSettleJobs/1.0)" },
            cache: "no-store",
          });
          if (!res.ok) return;
          const html = await res.text();
          const blocks = html.split('data-post="').slice(1).reverse().slice(0, limit);
          for (const block of blocks) {
            const postId = block.split('"')[0];
            const textMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
            if (!textMatch) continue;
            const cleanText = decodeHtml(textMatch[1]);
            if (cleanText.length < 25) continue;
            items.push({ sourceRef: `tg-job:${postId}`, text: cleanText });
          }
        } catch {
          // ignore
        }
      })
    );
  }

  const { data: existingRows } = await auth.supabase.from("jobs").select("source_ref, title, company");
  const existingRefs = new Set<string>();
  const existingKeys = new Set<string>();
  for (const r of existingRows || []) {
    if (r.source_ref) existingRefs.add(String(r.source_ref));
    if (r.title && r.company) {
      existingKeys.add(`${String(r.title).trim().toLowerCase()}|${String(r.company).trim().toLowerCase()}`);
    }
  }

  let inserted = 0;
  let skippedDuplicates = 0;
  let failed = 0;
  let firstError: string | null = null;

  for (const item of items) {
    if (item.sourceRef && existingRefs.has(item.sourceRef)) {
      skippedDuplicates++;
      continue;
    }
    const p = parseJobText(item.text);
    const key = `${p.title.toLowerCase()}|${p.company.toLowerCase()}`;
    if (existingKeys.has(key)) {
      skippedDuplicates++;
      continue;
    }

    const { error } = await auth.supabase.from("jobs").insert({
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

    if (!error) {
      inserted++;
      if (item.sourceRef) existingRefs.add(item.sourceRef);
      existingKeys.add(key);
    } else {
      failed++;
      if (!firstError) firstError = error.message;
    }
  }

  return NextResponse.json({
    ok: true,
    source: mode,
    fetched: items.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
