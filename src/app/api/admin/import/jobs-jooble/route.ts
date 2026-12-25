import { NextResponse } from "next/server";
import { guessJobCategory } from "@/lib/jobs";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

export const maxDuration = 60;

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const apiKey = process.env.JOOBLE_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "JOOBLE_API_KEY is not configured. Get a free API key (500 req/day, ALL Pune & PCMC companies, no credit card) at https://jooble.org/api/about and add JOOBLE_API_KEY to Vercel & .env.local.",
      },
      { status: 400 }
    );
  }

  const body = await req.json();
  const keywords = String(body?.query || "").trim();
  const rawLocation = String(body?.location || "Pune").trim() || "Pune";
  // Jooble global API requires ", India" to resolve Indian cities reliably
  const location = /india/i.test(rawLocation) ? rawLocation : `${rawLocation}, India`;
  const page = Math.max(1, Number(body?.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(body?.limit) || 30));

  let rawJobs: Array<{
    id?: number | string;
    title?: string;
    location?: string;
    snippet?: string;
    salary?: string;
    source?: string;
    type?: string;
    link?: string;
    company?: string;
    updated?: string;
  }> = [];

  try {
    const res = await fetch(`https://jooble.org/api/${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        keywords,
        location,
        page: String(page),
        resultonpage: String(limit),
      }),
      cache: "no-store",
    });

    if (!res.ok) {
      const txt = await res.text();
      return NextResponse.json(
        { error: `Jooble API returned HTTP ${res.status}: ${txt.slice(0, 160)}` },
        { status: 502 }
      );
    }

    const json = (await res.json()) as { jobs?: typeof rawJobs };
    rawJobs = json.jobs || [];
  } catch {
    return NextResponse.json({ error: "Could not reach Jooble Jobs API." }, { status: 502 });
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

  for (const j of rawJobs.slice(0, limit)) {
    const title = stripHtml(String(j.title || "")).slice(0, 120);
    const company = stripHtml(String(j.company || "Pune Employer")).slice(0, 80) || "Pune Employer";
    if (title.length < 4) continue;

    const sourceRef = j.id ? `jooble:${j.id}` : j.link || null;
    const key = `${title.toLowerCase()}|${company.toLowerCase()}`;
    if ((sourceRef && existingRefs.has(sourceRef)) || existingKeys.has(key)) {
      skippedDuplicates++;
      continue;
    }

    const cleanDesc = stripHtml(String(j.snippet || title)).slice(0, 1800);
    const areaName = String(j.location || location || "Pune").trim();
    const lowerAll = `${title} ${cleanDesc} ${j.type || ""}`.toLowerCase();

    const { error } = await auth.supabase.from("jobs").insert({
      owner_id: auth.adminUserId,
      title,
      company,
      category: guessJobCategory(`${title} ${cleanDesc}`),
      area_name: areaName,
      work_mode: /\bremote\b/.test(lowerAll) ? "remote" : /\bhybrid\b/.test(lowerAll) ? "hybrid" : "onsite",
      job_type: /\bintern\b|\binternship\b/.test(lowerAll)
        ? "internship"
        : /\bpart[\s-]?time\b/.test(lowerAll)
          ? "part_time"
          : /\bcontract\b/.test(lowerAll)
            ? "contract"
            : "full_time",
      experience_level: /\b(fresher|intern|0-1|0 to 1|graduate)\b/.test(lowerAll) ? "fresher" : "any",
      salary_text: j.salary?.trim() || null,
      skills: [],
      description: cleanDesc.length >= 15 ? cleanDesc : `${title} at ${company} in ${areaName}.`,
      apply_url: j.link || null,
      status: "pending_review",
      is_verified: false,
      source_type: "admin_import",
      source_ref: sourceRef,
    });

    if (!error) {
      inserted++;
      if (sourceRef) existingRefs.add(sourceRef);
      existingKeys.add(key);
    } else {
      failed++;
      if (!firstError) firstError = error.message;
    }
  }

  return NextResponse.json({
    ok: true,
    source: "jooble",
    fetched: rawJobs.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
