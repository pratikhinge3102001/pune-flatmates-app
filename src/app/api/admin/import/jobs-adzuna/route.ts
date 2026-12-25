import { NextResponse } from "next/server";
import { guessJobCategory } from "@/lib/jobs";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

export const maxDuration = 60;

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const appId = process.env.ADZUNA_APP_ID?.trim();
  const appKey = process.env.ADZUNA_APP_KEY?.trim();
  if (!appId || !appKey) {
    return NextResponse.json(
      {
        error:
          "ADZUNA_APP_ID and ADZUNA_APP_KEY are not configured. Get free India keys at https://developer.adzuna.com and add them to Vercel & .env.local.",
      },
      { status: 400 }
    );
  }

  const body = await req.json();
  const query = String(body?.query || "").trim();
  const where = String(body?.location || body?.where || "Pune").trim() || "Pune";
  const limit = Math.min(500, Math.max(1, Number(body?.limit) || 50));
  const maxPages = Math.min(10, Math.ceil(limit / 50));
  const deadlineMs = Date.now() + 45_000;

  const results: Array<{
    id?: string;
    title?: string;
    company?: { display_name?: string };
    location?: { display_name?: string; area?: string[] };
    category?: { label?: string };
    description?: string;
    redirect_url?: string;
    salary_min?: number;
    salary_max?: number;
    contract_time?: string;
  }> = [];

  try {
    for (let page = 1; page <= maxPages && results.length < limit; page++) {
      if (Date.now() > deadlineMs) break;
      const perPage = Math.min(50, limit - results.length);
      const url =
        `https://api.adzuna.com/v1/api/jobs/in/search/${page}` +
        `?app_id=${encodeURIComponent(appId)}` +
        `&app_key=${encodeURIComponent(appKey)}` +
        `&results_per_page=${perPage}` +
        `&where=${encodeURIComponent(where)}` +
        (query ? `&what=${encodeURIComponent(query)}` : "") +
        `&content-type=application/json`;

      const res = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!res.ok) {
        if (page === 1) {
          const txt = await res.text();
          return NextResponse.json(
            { error: `Adzuna India API returned HTTP ${res.status}: ${txt.slice(0, 160)}` },
            { status: 502 }
          );
        }
        break;
      }
      const json = (await res.json()) as { results?: typeof results };
      const batch = json.results || [];
      if (batch.length === 0) break;
      results.push(...batch);
      if (batch.length < perPage) break;
    }
  } catch {
    if (results.length === 0) {
      return NextResponse.json({ error: "Could not reach Adzuna India Jobs API." }, { status: 502 });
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

  for (const j of results.slice(0, limit)) {
    const title = String(j.title || "").replace(/<[^>]+>/g, "").trim().slice(0, 120);
    const company = String(j.company?.display_name || "Pune Employer").trim().slice(0, 80);
    if (title.length < 4) continue;
    const sourceRef = j.id ? `adzuna:${j.id}` : j.redirect_url || null;
    const key = `${title.toLowerCase()}|${company.toLowerCase()}`;

    if ((sourceRef && existingRefs.has(sourceRef)) || existingKeys.has(key)) {
      skippedDuplicates++;
      continue;
    }

    if (sourceRef) existingRefs.add(sourceRef);
    existingKeys.add(key);

    const cleanDesc = String(j.description || title).replace(/<[^>]+>/g, "").trim().slice(0, 1800);
    const areaName = j.location?.display_name?.trim() || where || "Pune";
    const lowerAll = `${title} ${cleanDesc}`.toLowerCase();

    rowsToInsert.push({
      owner_id: auth.adminUserId,
      title,
      company,
      category: guessJobCategory(`${title} ${j.category?.label || ""}`),
      area_name: areaName,
      work_mode: /\bremote\b/.test(lowerAll) ? "remote" : /\bhybrid\b/.test(lowerAll) ? "hybrid" : "onsite",
      job_type: j.contract_time === "part_time" ? "part_time" : /\bintern\b/.test(lowerAll) ? "internship" : "full_time",
      experience_level: /\b(fresher|intern|0-1|0 to 1|graduate)\b/.test(lowerAll) ? "fresher" : "any",
      salary_min: typeof j.salary_min === "number" && j.salary_min > 0 ? Math.round(j.salary_min) : null,
      salary_max: typeof j.salary_max === "number" && j.salary_max > 0 ? Math.round(j.salary_max) : null,
      skills: [],
      description: cleanDesc.length >= 15 ? cleanDesc : `${title} at ${company} in ${areaName}.`,
      apply_url: j.redirect_url || null,
      status: "pending_review",
      is_verified: false,
      source_type: "adzuna",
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
    source: "adzuna",
    fetched: results.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
