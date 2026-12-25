"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AppShell";
import { PaginationBar } from "@/components/PaginationBar";
import { ShareButton } from "@/components/ShareButton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import {
  experienceLabel,
  formatJobSalary,
  getJobCategory,
  JOB_CATEGORIES,
  jobTypeLabel,
  workModeLabel,
  type JobListing,
} from "@/lib/jobs";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export function JobsFeed({
  initialJobs,
  supabaseConfigured,
}: {
  initialJobs: JobListing[];
  supabaseConfigured: boolean;
}) {
  const { user, authReady } = useAuth();
  const [jobs, setJobs] = useState<JobListing[]>(initialJobs);
  const [category, setCategory] = useState("all");
  const [areaQuery, setAreaQuery] = useState("");
  const [workMode, setWorkMode] = useState("all");
  const [expLevel, setExpLevel] = useState("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  // Logged-in-only AI Smart Job Search
  const [aiSearchQuery, setAiSearchQuery] = useState("");
  const [aiSearchSummary, setAiSearchSummary] = useState("");
  const [aiSearchMsg, setAiSearchMsg] = useState("");
  const [aiSearchBusy, setAiSearchBusy] = useState(false);

  async function handleAiJobSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!aiSearchQuery.trim() || !user) return;
    setAiSearchMsg("");
    setAiSearchBusy(true);
    try {
      const res = await fetch("/api/ai/smart-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: aiSearchQuery, scope: "jobs" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiSearchMsg(json.error || "AI Job Search unavailable — use the normal filters below.");
      } else if (json.filters) {
        setAreaQuery(json.filters.area || "");
        setCategory(json.filters.category || "all");
        setWorkMode(json.filters.workMode || "all");
        setExpLevel(json.filters.expLevel || "all");
        setQuery(json.filters.keyword || "");
        setAiSearchSummary(json.summary || "");
      }
    } catch {
      setAiSearchMsg("Could not reach AI Job Search.");
    } finally {
      setAiSearchBusy(false);
    }
  }

  // Logged-in-only AI Resume/Skills Matcher
  const [showAiMatcher, setShowAiMatcher] = useState(false);
  const [resumeSummary, setResumeSummary] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState("");
  const [aiMatches, setAiMatches] = useState<
    Array<{ job: JobListing; score: number; reason: string; tip?: string }>
  >([]);

  useEffect(() => {
    setJobs(initialJobs);
  }, [initialJobs]);

  useEffect(() => {
    if (!authReady || !supabaseConfigured || !isSupabaseConfigured()) return;
    let active = true;
    const supabase = createClient();
    supabase
      .from("jobs")
      .select("*")
      .eq("status", "live")
      .order("is_verified", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500)
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        setJobs(data as JobListing[]);
      });
    return () => {
      active = false;
    };
  }, [authReady, user?.id, supabaseConfigured]);

  async function runAiJobMatch(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setAiErr("");
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/job-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeSummary,
          preferredArea: areaQuery || "Pune",
          experience: expLevel,
        }),
      });
      const json = await res.json();
      if (!res.ok) setAiErr(json.error || "Could not match jobs.");
      else {
        setAiMatches(json.matches || []);
        if ((json.matches || []).length === 0) setAiErr(json.note || "No matching live jobs found yet.");
      }
    } catch {
      setAiErr("Could not reach AI Job Matcher.");
    } finally {
      setAiBusy(false);
    }
  }

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const j of jobs) map[j.category] = (map[j.category] || 0) + 1;
    return map;
  }, [jobs]);

  const filtered = useMemo(() => {
    const aq = areaQuery.trim().toLowerCase();
    const q = query.trim().toLowerCase();
    return jobs.filter((j) => {
      if (category !== "all" && j.category !== category) return false;
      if (workMode !== "all" && j.work_mode !== workMode) return false;
      if (expLevel !== "all" && j.experience_level !== expLevel && j.experience_level !== "any") return false;
      if (aq && !j.area_name.toLowerCase().includes(aq)) return false;
      if (q) {
        const hay = `${j.title} ${j.company} ${j.area_name} ${j.description} ${(j.skills || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [jobs, category, areaQuery, workMode, expLevel, query]);

  const PAGE_SIZE = 24;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [category, areaQuery, workMode, expLevel, query]);

  const hasFilters = Boolean(category !== "all" || areaQuery.trim() || workMode !== "all" || expLevel !== "all" || query.trim());

  return (
    <div className="space-y-4">
      {/* Top Hero */}
      <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-900 text-white p-4 sm:p-5 shadow-md space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl min-w-0">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>PuneSettle Jobs &bull; {jobs.length} live openings</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight">
              💼 Pune &amp; PCMC Jobs Portal (AI-Powered)
            </h1>
            <p className="text-xs sm:text-sm text-teal-100/85">
              IT, Freshers, Internships, BPO, Engineering &amp; Remote openings across Hinjewadi, Kharadi, Magarpatta, Wakad &amp; Baner.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => setShowAiMatcher((p) => !p)}
              className="px-3 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs shadow transition text-center"
            >
              🎯 AI Matcher {showAiMatcher ? "▴" : "▾"}
            </button>
            <Link
              href="/publish?type=job"
              className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white font-bold text-xs transition text-center"
            >
              + Post a Job
            </Link>
          </div>
        </div>

        {/* AI Smart Job Search Bar (Logged-in users only) */}
        {!user ? (
          <div className="rounded-xl bg-white/10 border border-white/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-teal-50">
              🔒 <strong>Sign in free</strong> to unlock <strong>AI Smart Job Search</strong>, <strong>AI Resume-to-Jobs Matcher</strong>, <strong>AI Cover Notes</strong> &amp; <strong>Interview Prep</strong>.
            </span>
            <Link
              href="/login?next=/jobs"
              className="px-3 py-1.5 rounded-lg bg-white text-slate-900 font-bold text-xs hover:bg-teal-50 transition shrink-0"
            >
              Sign In Free →
            </Link>
          </div>
        ) : (
          <form onSubmit={handleAiJobSearch} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={aiSearchQuery}
              onChange={(e) => setAiSearchQuery(e.target.value)}
              placeholder='✨ AI Job Search: e.g. "fresher react remote job" or "python developer in Pune"'
              className="flex-1 bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white border-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
            />
            <button
              type="submit"
              disabled={aiSearchBusy}
              className="px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs disabled:opacity-60 transition shrink-0"
            >
              {aiSearchBusy ? "Searching..." : "✨ AI Job Search"}
            </button>
          </form>
        )}
      </section>

      {(aiSearchSummary || aiSearchMsg) && (
        <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs">
          <span className="font-semibold text-teal-900 dark:text-teal-200">{aiSearchSummary || aiSearchMsg}</span>
          {aiSearchSummary && (
            <button
              type="button"
              onClick={() => {
                setAiSearchQuery("");
                setAiSearchSummary("");
                setAiSearchMsg("");
                setCategory("all");
                setAreaQuery("");
                setWorkMode("all");
                setExpLevel("all");
                setQuery("");
              }}
              className="font-bold text-teal-700 dark:text-teal-300 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* AI Resume/Skills-to-Jobs Matcher (Logged-in users only) */}
      {showAiMatcher && (
        <section className="bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-sm font-bold text-teal-900 dark:text-teal-200">
                🎯 AI Resume / Skills-to-Jobs Matcher
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste your skills or short resume summary — AI ranks the top matching Pune &amp; PCMC jobs with match scores &amp; tips.
              </p>
            </div>
          </div>

          {!user ? (
            <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 flex items-center justify-between gap-3 flex-wrap">
              <span className="text-xs font-medium text-teal-900 dark:text-teal-200">
                🔒 Sign in free to unlock AI Job Matching, AI Cover Notes &amp; AI Interview Prep.
              </span>
              <Link
                href="/login?next=/jobs"
                className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
              >
                Sign In Free →
              </Link>
            </div>
          ) : (
            <form onSubmit={runAiJobMatch} className="space-y-2.5">
              <textarea
                rows={3}
                required
                minLength={8}
                value={resumeSummary}
                onChange={(e) => setResumeSummary(e.target.value)}
                placeholder='e.g., "B.Tech CS 2025 fresher, React, Node.js, Python, SQL, looking for software developer / internship in Hinjewadi or Kharadi"'
                className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm"
              />
              {aiErr && <p className="text-xs text-amber-700 dark:text-amber-300">{aiErr}</p>}
              <button
                type="submit"
                disabled={aiBusy || resumeSummary.trim().length < 8}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-110 text-white font-bold text-xs disabled:opacity-50 transition"
              >
                {aiBusy ? "Matching with AI..." : "✨ Find My Best Matching Jobs"}
              </button>
            </form>
          )}

          {aiMatches.length > 0 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              {aiMatches.map((m) => (
                <Link
                  key={m.job.id}
                  href={`/jobs/${m.job.id}`}
                  className="p-3 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/40 dark:bg-teal-950/30 hover:border-teal-500 transition space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-teal-800 dark:text-teal-300 truncate">
                      {m.job.company}
                    </span>
                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-600 text-white shrink-0">
                      {m.score}% Match
                    </span>
                  </div>
                  <div className="font-bold text-xs line-clamp-1">{m.job.title}</div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">✨ {m.reason}</div>
                  {m.tip && <div className="text-[10px] text-slate-500">💡 {m.tip}</div>}
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Category Pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-1.5 -mx-1 px-1 snap-x">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
            category === "all"
              ? "bg-teal-600 text-white border-teal-600 shadow-sm"
              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
          }`}
        >
          All Jobs ({jobs.length})
        </button>
        {JOB_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition inline-flex items-center gap-1 ${
              category === c.id
                ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
            }`}
          >
            <span>{c.icon}</span>
            <span>{c.label}</span>
            <span className="opacity-70">({categoryCounts[c.id] || 0})</span>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shadow-sm grid grid-cols-2 sm:flex sm:flex-wrap gap-2 items-center">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search role, company, skill (React, Java, BPO...)"
          className="col-span-2 sm:flex-1 sm:min-w-[200px] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm"
        />
        <input
          type="text"
          value={areaQuery}
          onChange={(e) => setAreaQuery(e.target.value)}
          placeholder="Area (Hinjewadi, Kharadi...)"
          className="w-full sm:w-44 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm"
        />
        <select
          value={workMode}
          onChange={(e) => setWorkMode(e.target.value)}
          className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium"
        >
          <option value="all">All Modes</option>
          <option value="onsite">On-site</option>
          <option value="hybrid">Hybrid</option>
          <option value="remote">Remote</option>
        </select>
        <select
          value={expLevel}
          onChange={(e) => setExpLevel(e.target.value)}
          className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium"
        >
          <option value="all">Any Experience</option>
          <option value="fresher">Fresher (0–1 yr)</option>
          <option value="1_3_yrs">1–3 Years</option>
          <option value="3_5_yrs">3–5 Years</option>
          <option value="5_plus_yrs">5+ Years</option>
        </select>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setAreaQuery("");
              setWorkMode("all");
              setExpLevel("all");
              setQuery("");
            }}
            className="col-span-2 sm:col-span-1 text-xs font-bold text-teal-700 dark:text-teal-300 px-2.5 py-2 hover:underline"
          >
            Clear
          </button>
        )}
      </div>

      {/* Results Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {supabaseConfigured
              ? "No matching Pune & PCMC jobs found yet. Hiring in Pune?"
              : "Connect Supabase in .env.local to load live jobs."}
          </p>
          <Link
            href="/publish?type=job"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 text-white font-semibold text-xs"
          >
            + Post a Job Free
          </Link>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paginated.map((j) => {
              const cat = getJobCategory(j.category);
              return (
                <article
                  key={j.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm hover:shadow-lg hover:border-teal-500/60 transition flex flex-col gap-2.5 min-w-0 overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 max-w-full truncate">
                      <span>{cat.icon}</span>
                      <span className="truncate">{cat.label}</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {j.is_verified && <VerifiedBadge />}
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {workModeLabel(j.work_mode)}
                      </span>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white line-clamp-2 break-words">
                      {j.title}
                    </h2>
                    <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                      🏢 {j.company}
                    </div>
                  </div>

                  <div className="text-xs font-extrabold text-teal-700 dark:text-teal-300 break-words">
                    💰 {formatJobSalary(j)}
                  </div>

                  <div className="flex flex-wrap gap-1 text-[11px] text-slate-600 dark:text-slate-400">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 max-w-full truncate">
                      📍 {j.area_name}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
                      {experienceLabel(j.experience_level)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
                      {jobTypeLabel(j.job_type)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 break-words">
                    {j.description}
                  </p>

                  <div className="mt-auto pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5">
                    <ShareButton
                      compact
                      title={`${j.title} at ${j.company}`}
                      text={`Job Opening in ${j.area_name}: ${j.title} at ${j.company} (${formatJobSalary(j)})`}
                      path={`/jobs/${j.id}`}
                    />
                    <Link
                      href={`/jobs/${j.id}`}
                      className="flex-1 text-center text-xs font-semibold py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:brightness-110 transition shadow-sm"
                    >
                      View &amp; AI Apply →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            label="jobs"
          />
        </>
      )}
    </div>
  );
}
