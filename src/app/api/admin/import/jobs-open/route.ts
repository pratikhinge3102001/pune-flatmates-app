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

interface NormalizedJob {
  title: string;
  company: string;
  category: string;
  area_name: string;
  work_mode: "onsite" | "hybrid" | "remote";
  job_type: "full_time" | "internship" | "part_time" | "contract";
  experience_level: "fresher" | "1_3_yrs" | "3_5_yrs" | "5_plus_yrs" | "any";
  salary_text: string | null;
  skills: string[];
  description: string;
  apply_url: string | null;
  source_ref: string;
}

async function fetchPuneCompanies(query: string, limit: number, customCompany?: string): Promise<NormalizedJob[]> {
  const qLower = query.toLowerCase();
  const out: NormalizedJob[] = [];

  // 1. SmartRecruiters official public career boards (verified Pune employers)
  const srBoards = [
    { slug: "BoschGroup", label: "Bosch" },
    { slug: "Experian", label: "Experian" },
    { slug: "Sutherland", label: "Sutherland" },
  ];
  // 2. Greenhouse official public career boards (verified Pune employers)
  const ghBoards = [
    { slug: "nice", label: "NICE" },
    { slug: "pubmatic", label: "PubMatic" },
    { slug: "druva", label: "Druva" },
    { slug: "zscaler", label: "Zscaler" },
    { slug: "commvault", label: "Commvault" },
    { slug: "rubrik", label: "Rubrik" },
  ];
  // 3. Lever official public career boards (verified Pune employers)
  const lvBoards = [
    { slug: "mindtickle", label: "Mindtickle" },
    { slug: "paytm", label: "Paytm" },
  ];

  // If admin enters a custom company slug/name, probe all 3 ATS platforms for it too
  const customClean = (customCompany || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (customClean) {
    const lowerSlug = customClean.toLowerCase();
    if (!srBoards.some((b) => b.slug.toLowerCase() === lowerSlug)) {
      srBoards.push({ slug: customClean, label: customClean });
    }
    if (!ghBoards.some((b) => b.slug.toLowerCase() === lowerSlug)) {
      ghBoards.push({ slug: lowerSlug, label: customClean });
    }
    if (!lvBoards.some((b) => b.slug.toLowerCase() === lowerSlug)) {
      lvBoards.push({ slug: lowerSlug, label: customClean });
    }
  }

  await Promise.all([
    ...srBoards.map(async (b) => {
      try {
        const res = await fetch(
          `https://api.smartrecruiters.com/v1/companies/${b.slug}/postings?q=Pune&limit=${Math.min(100, limit)}`,
          { headers: { Accept: "application/json" }, cache: "no-store" }
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          content?: Array<{
            id?: string;
            name?: string;
            company?: { name?: string };
            location?: { city?: string; region?: string; remote?: boolean };
            department?: { label?: string };
            experienceLevel?: { label?: string };
            ref?: string;
          }>;
        };
        for (const item of json.content || []) {
          const title = String(item.name || "").trim();
          if (title.length < 4) continue;
          if (qLower && !`${title} ${item.department?.label || ""}`.toLowerCase().includes(qLower)) continue;
          const company = item.company?.name || b.label;
          const city = item.location?.city || "Pune";
          out.push({
            title: title.slice(0, 120),
            company: company.slice(0, 80),
            category: guessJobCategory(`${title} ${item.department?.label || ""}`),
            area_name: city.toLowerCase().includes("pune") ? city : `${city}, Pune`,
            work_mode: item.location?.remote ? "remote" : "hybrid",
            job_type: /\bintern\b/i.test(title) ? "internship" : "full_time",
            experience_level: /\b(intern|fresher|entry|junior|graduate)\b/i.test(
              `${title} ${item.experienceLevel?.label || ""}`
            )
              ? "fresher"
              : "any",
            salary_text: null,
            skills: item.department?.label ? [item.department.label] : [],
            description: `${title} at ${company} (${city}). Official direct career opening — click Apply Now to view full JD and apply directly on ${company}'s career portal.`,
            apply_url: `https://jobs.smartrecruiters.com/${b.slug}/${item.id}`,
            source_ref: `sr:${b.slug}:${item.id}`,
          });
        }
      } catch {
        // ignore
      }
    }),
    ...ghBoards.map(async (b) => {
      try {
        const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs`, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          jobs?: Array<{
            id?: number;
            title?: string;
            absolute_url?: string;
            location?: { name?: string };
          }>;
        };
        for (const item of json.jobs || []) {
          const loc = item.location?.name || "";
          if (!/pune/i.test(loc)) continue;
          const title = String(item.title || "").trim();
          if (title.length < 4) continue;
          if (qLower && !title.toLowerCase().includes(qLower)) continue;
          out.push({
            title: title.slice(0, 120),
            company: b.label,
            category: guessJobCategory(title),
            area_name: loc || "Pune",
            work_mode: /remote/i.test(loc) ? "remote" : "hybrid",
            job_type: /\bintern\b/i.test(title) ? "internship" : "full_time",
            experience_level: /\b(intern|fresher|entry|junior|graduate)\b/i.test(title) ? "fresher" : "any",
            salary_text: null,
            skills: [],
            description: `${title} at ${b.label} (${loc}). Direct career opening in Pune — click Apply Now to view full details and apply directly on ${b.label}'s official careers page.`,
            apply_url: item.absolute_url || null,
            source_ref: `gh:${b.slug}:${item.id}`,
          });
        }
      } catch {
        // ignore
      }
    }),
    ...lvBoards.map(async (b) => {
      try {
        const res = await fetch(`https://api.lever.co/v0/postings/${b.slug}?mode=json`, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!res.ok) return;
        const arr = (await res.json()) as Array<{
          id?: string;
          text?: string;
          hostedUrl?: string;
          categories?: { location?: string; team?: string; commitment?: string };
          descriptionPlain?: string;
        }>;
        if (!Array.isArray(arr)) return;
        for (const item of arr) {
          const loc = item.categories?.location || "";
          if (!/pune/i.test(loc)) continue;
          const title = String(item.text || "").trim();
          if (title.length < 4) continue;
          if (qLower && !`${title} ${item.categories?.team || ""}`.toLowerCase().includes(qLower)) continue;
          const desc = (item.descriptionPlain || `${title} at ${b.label} (${loc})`).slice(0, 1500);
          out.push({
            title: title.slice(0, 120),
            company: b.label,
            category: guessJobCategory(`${title} ${item.categories?.team || ""}`),
            area_name: loc || "Pune",
            work_mode: /remote/i.test(loc) ? "remote" : "hybrid",
            job_type: /\bintern\b/i.test(`${title} ${item.categories?.commitment || ""}`) ? "internship" : "full_time",
            experience_level: /\b(intern|fresher|entry|junior|graduate)\b/i.test(title) ? "fresher" : "any",
            salary_text: null,
            skills: item.categories?.team ? [item.categories.team] : [],
            description: desc.length >= 15 ? desc : `${title} at ${b.label} in ${loc}.`,
            apply_url: item.hostedUrl || null,
            source_ref: `lv:${b.slug}:${item.id}`,
          });
        }
      } catch {
        // ignore
      }
    }),
  ]);

  return out.slice(0, limit);
}

async function fetchRemotive(query: string, limit: number): Promise<NormalizedJob[]> {
  try {
    const url = `https://remotive.com/api/remote-jobs?limit=${limit}${
      query ? `&search=${encodeURIComponent(query)}` : ""
    }`;
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "PuneSettleJobs/1.0" },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      jobs?: Array<{
        id?: number;
        url?: string;
        title?: string;
        company_name?: string;
        category?: string;
        tags?: string[];
        job_type?: string;
        candidate_required_location?: string;
        salary?: string;
        description?: string;
      }>;
    };
    return (json.jobs || [])
      .filter((j) => {
        const loc = (j.candidate_required_location || "").toLowerCase();
        return !loc || /(worldwide|anywhere|india|apac|asia|pune)/.test(loc);
      })
      .slice(0, limit)
      .map((j) => {
        const title = String(j.title || "").trim().slice(0, 120);
        const company = String(j.company_name || "Remote Company").trim().slice(0, 80);
        const desc = stripHtml(String(j.description || title)).slice(0, 1500);
        return {
          title,
          company,
          category: guessJobCategory(`${title} ${j.category || ""}`),
          area_name: "Remote (Open to Pune / India)",
          work_mode: "remote" as const,
          job_type: (j.job_type === "internship"
            ? "internship"
            : j.job_type === "part_time"
              ? "part_time"
              : j.job_type === "contract" || j.job_type === "freelance"
                ? "contract"
                : "full_time") as NormalizedJob["job_type"],
          experience_level: (/\b(intern|fresher|junior|entry)\b/i.test(title) ? "fresher" : "any") as NormalizedJob["experience_level"],
          salary_text: j.salary?.trim() || null,
          skills: (j.tags || []).slice(0, 8),
          description: desc.length >= 15 ? desc : `${title} at ${company} — Remote role open to India.`,
          apply_url: j.url || null,
          source_ref: `remotive:${j.id || j.url}`,
        };
      })
      .filter((j) => j.title.length >= 4);
  } catch {
    return [];
  }
}

async function fetchJobicy(query: string, limit: number): Promise<NormalizedJob[]> {
  try {
    const url = `https://jobicy.com/api/v2/remote-jobs?count=${Math.min(50, limit)}${
      query ? `&tag=${encodeURIComponent(query)}` : ""
    }`;
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "PuneSettleJobs/1.0" },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      jobs?: Array<{
        id?: number;
        url?: string;
        jobTitle?: string;
        companyName?: string;
        jobIndustry?: string[];
        jobType?: string[];
        jobGeo?: string;
        jobLevel?: string;
        jobExcerpt?: string;
        annualSalaryMin?: string;
        annualSalaryMax?: string;
        salaryCurrency?: string;
      }>;
    };
    return (json.jobs || [])
      .filter((j) => {
        const geo = (j.jobGeo || "").toLowerCase();
        return !geo || /(anywhere|worldwide|india|apac|asia)/.test(geo);
      })
      .slice(0, limit)
      .map((j) => {
        const title = stripHtml(String(j.jobTitle || "")).slice(0, 120);
        const company = stripHtml(String(j.companyName || "Remote Employer")).slice(0, 80);
        const minUsd = Number(j.annualSalaryMin);
        const maxUsd = Number(j.annualSalaryMax);
        const isUsd = !j.salaryCurrency || j.salaryCurrency.toUpperCase() === "USD";
        const sal =
          Number.isFinite(minUsd) && minUsd > 0 && Number.isFinite(maxUsd) && maxUsd > 0
            ? isUsd
              ? `₹${((minUsd * 85) / 100_000).toFixed(1)} LPA – ₹${((maxUsd * 85) / 100_000).toFixed(1)} LPA`
              : `₹${Math.round(minUsd).toLocaleString("en-IN")} – ₹${Math.round(maxUsd).toLocaleString("en-IN")}/yr`
            : null;
        return {
          title,
          company,
          category: guessJobCategory(`${title} ${(j.jobIndustry || []).join(" ")}`),
          area_name: "Remote (Open to Pune / India)",
          work_mode: "remote" as const,
          job_type: "full_time" as const,
          experience_level: (/\b(intern|fresher|junior|entry)\b/i.test(`${title} ${j.jobLevel || ""}`)
            ? "fresher"
            : "any") as NormalizedJob["experience_level"],
          salary_text: sal,
          skills: (j.jobIndustry || []).slice(0, 5),
          description: stripHtml(j.jobExcerpt || `${title} at ${company}`).slice(0, 1500),
          apply_url: j.url || null,
          source_ref: `jobicy:${j.id || j.url}`,
        };
      })
      .filter((j) => j.title.length >= 4);
  } catch {
    return [];
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const provider = String(body?.provider || "pune_companies").trim();
  const query = String(body?.query || "").trim();
  const customCompany = String(body?.custom_company || "").trim();
  const limit = Math.min(500, Math.max(1, Number(body?.limit) || 100));

  let collected: NormalizedJob[] = [];
  if (provider === "pune_companies") {
    collected = await fetchPuneCompanies(query, limit, customCompany);
  } else if (provider === "remotive") {
    collected = await fetchRemotive(query, limit);
  } else if (provider === "jobicy") {
    collected = await fetchJobicy(query, limit);
  } else {
    // "all_free" — combine Direct Pune Companies + Remotive + Jobicy
    const [pune, rem, job] = await Promise.all([
      fetchPuneCompanies(query, Math.ceil(limit * 0.65), customCompany),
      fetchRemotive(query, Math.ceil(limit * 0.2)),
      fetchJobicy(query, Math.ceil(limit * 0.2)),
    ]);
    collected = [...pune, ...rem, ...job].slice(0, limit);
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

  for (const j of collected) {
    const key = `${j.title.toLowerCase()}|${j.company.toLowerCase()}`;
    if (existingRefs.has(j.source_ref) || existingKeys.has(key)) {
      skippedDuplicates++;
      continue;
    }

    existingRefs.add(j.source_ref);
    existingKeys.add(key);

    rowsToInsert.push({
      owner_id: auth.adminUserId,
      title: j.title,
      company: j.company,
      category: j.category,
      area_name: j.area_name,
      work_mode: j.work_mode,
      job_type: j.job_type,
      experience_level: j.experience_level,
      salary_text: j.salary_text,
      skills: j.skills,
      description: j.description.length >= 15 ? j.description : `${j.title} at ${j.company}`,
      apply_url: j.apply_url,
      status: "pending_review",
      is_verified: false,
      source_type: "remotive",
      source_ref: j.source_ref,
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
    source: provider,
    fetched: collected.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
