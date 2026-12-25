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
  const startPage = Math.max(1, Number(body?.page) || 1);
  const limit = Math.min(500, Math.max(1, Number(body?.limit) || 50));

  const rawJobs: Array<{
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

  const maxPages = Math.min(25, Math.ceil(limit / 20));
  const deadlineMs = Date.now() + 45_000;

  try {
    for (let p = 0; p < maxPages && rawJobs.length < limit; p++) {
      if (Date.now() > deadlineMs) break;
      const res = await fetch(`https://jooble.org/api/${encodeURIComponent(apiKey)}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          keywords,
          location,
          page: String(startPage + p),
          resultonpage: String(Math.min(50, limit - rawJobs.length)),
        }),
        cache: "no-store",
      });

      if (!res.ok) {
        if (p === 0) {
          const txt = await res.text();
          return NextResponse.json(
            { error: `Jooble API returned HTTP ${res.status}: ${txt.slice(0, 160)}` },
            { status: 502 }
          );
        }
        break;
      }

      const json = (await res.json()) as { jobs?: typeof rawJobs };
      const batch = json.jobs || [];
      if (batch.length === 0) break;
      rawJobs.push(...batch);
      if (batch.length < 15) break;
    }
  } catch {
    if (rawJobs.length === 0) {
      return NextResponse.json({ error: "Could not reach Jooble Jobs API." }, { status: 502 });
    }
  }

  const { data: existingRows } = await auth.supabase
    .from("jobs")
    .select("source_ref, title, company")
    .order("created_at", { ascending: false })
    .limit(2000);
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
  const rowsToInsert: Record<string, unknown>[] = [];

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

    if (sourceRef) existingRefs.add(sourceRef);
    existingKeys.add(key);

    const cleanDesc = stripHtml(String(j.snippet || title)).slice(0, 1800);
    const areaName = String(j.location || location || "Pune").trim();
    const lowerAll = `${title} ${cleanDesc} ${j.type || ""}`.toLowerCase();

    rowsToInsert.push({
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
  }

  for (let i = 0; i < rowsToInsert.length; i += 50) {
    const chunk = rowsToInsert.slice(i, i + 50);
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
    source: "jooble",
    fetched: rawJobs.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
