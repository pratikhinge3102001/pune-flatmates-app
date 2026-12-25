"use client";

import { useEffect, useState } from "react";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import {
  experienceLabel,
  formatJobSalary,
  getJobCategory,
  workModeLabel,
  type JobListing,
} from "@/lib/jobs";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export function AdminJobsTab({ onMsg }: { onMsg: (m: string) => void }) {
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Importer state
  const [source, setSource] = useState<"jooble" | "adzuna" | "open" | "telegram" | "bulk_paste">("jooble");
  const [openProvider, setOpenProvider] = useState<"all_free" | "pune_companies" | "remotive" | "jobicy">("pune_companies");
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("Pune");
  const [customCompany, setCustomCompany] = useState("");
  const [tgChannel, setTgChannel] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [limit, setLimit] = useState(40);
  const [importBusy, setImportBusy] = useState(false);

  async function loadJobs() {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = createClient();
    const { data } = await supabase
      .from("jobs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300);
    setJobs((data || []) as JobListing[]);
    setLoading(false);
  }

  useEffect(() => {
    loadJobs();
  }, []);

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    setImportBusy(true);
    try {
      let endpoint = "/api/admin/import/jobs-jooble";
      let payload: Record<string, unknown> = { query, location, limit };
      if (source === "jooble") {
        onMsg(`Fetching ALL companies in ${location} via Jooble API...`);
      } else if (source === "adzuna") {
        onMsg(`Fetching up to ${limit} Pune/PCMC jobs from Adzuna India API...`);
        endpoint = "/api/admin/import/jobs-adzuna";
        payload = { query, location, limit: Math.min(50, limit) };
      } else if (source === "open") {
        onMsg(`Fetching 100% free jobs (${openProvider}, no API key needed)...`);
        endpoint = "/api/admin/import/jobs-open";
        payload = {
          provider: openProvider,
          query,
          custom_company: customCompany.trim() || undefined,
          limit,
        };
      } else if (source === "telegram") {
        onMsg("Fetching jobs from public Telegram channel(s)...");
        endpoint = "/api/admin/import/jobs-telegram";
        payload = { mode: "telegram", channel: tgChannel, limit };
      } else {
        onMsg("Parsing bulk pasted job openings...");
        endpoint = "/api/admin/import/jobs-telegram";
        payload = { mode: "bulk_paste", raw_text: bulkText };
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        onMsg(json.error || "Job import failed.");
      } else {
        onMsg(
          `Jobs import done (${json.source}): fetched ${json.fetched}, inserted ${json.inserted} pending draft(s), skipped ${json.skipped_duplicates} duplicate(s)${
            json.failed ? `, failed ${json.failed}` : ""
          }${json.first_error ? ` (${json.first_error})` : ""}.`
        );
        if (source === "bulk_paste") setBulkText("");
        loadJobs();
      }
    } catch {
      onMsg("Job import request failed.");
    } finally {
      setImportBusy(false);
    }
  }

  async function bulkApproveVerify(ids: string[], label: string) {
    if (ids.length === 0) return;
    if (!window.confirm(`Approve & Verify ${ids.length} ${label}?`)) return;
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("jobs")
      .update({ status: "live", is_verified: true })
      .in("id", ids);
    setBusy(false);
    if (error) onMsg(`Approve failed: ${error.message}`);
    else {
      onMsg(`Approved & verified ${ids.length} job(s)!`);
      setSelectedIds([]);
      loadJobs();
    }
  }

  async function bulkDelete(ids: string[], label: string) {
    if (ids.length === 0) return;
    if (!window.confirm(`Permanently DELETE ${ids.length} ${label}?`)) return;
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.from("jobs").delete().in("id", ids);
    setBusy(false);
    if (error) onMsg(`Delete failed: ${error.message}`);
    else {
      onMsg(`Deleted ${ids.length} job(s).`);
      setSelectedIds([]);
      loadJobs();
    }
  }

  const pendingJobs = jobs.filter((j) => j.status === "pending_review");

  return (
    <div className="space-y-6">
      {/* Admin Jobs Importer */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-sm space-y-3">
        <div>
          <h2 className="text-base font-bold">💼 Import Pune &amp; PCMC Jobs (Admin Only)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pulls jobs from official free APIs or public Telegram channels strictly into <strong>Pending Review</strong>.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold w-fit">
          <button
            type="button"
            onClick={() => setSource("jooble")}
            className={`px-3 py-1.5 rounded-lg transition ${source === "jooble" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500"}`}
          >
            🔎 Jooble (ALL Pune — 500/day)
          </button>
          <button
            type="button"
            onClick={() => setSource("adzuna")}
            className={`px-3 py-1.5 rounded-lg transition ${source === "adzuna" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500"}`}
          >
            🇮🇳 Adzuna India (50/hit Free)
          </button>
          <button
            type="button"
            onClick={() => setSource("open")}
            className={`px-3 py-1.5 rounded-lg transition ${source === "open" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500"}`}
          >
            🏢 Direct Pune &amp; Remote (No Key)
          </button>
          <button
            type="button"
            onClick={() => setSource("telegram")}
            className={`px-3 py-1.5 rounded-lg transition ${source === "telegram" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500"}`}
          >
            ✈️ Telegram Jobs Sync
          </button>
          <button
            type="button"
            onClick={() => setSource("bulk_paste")}
            className={`px-3 py-1.5 rounded-lg transition ${source === "bulk_paste" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500"}`}
          >
            📋 Bulk Paste Jobs
          </button>
        </div>

        <form onSubmit={handleImport} className="grid sm:grid-cols-4 gap-2.5 text-xs items-end">
          {(source === "jooble" || source === "adzuna") && (
            <>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Role / Skill Keyword (Optional)</label>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Blank = ALL Pune jobs, or e.g. software, fresher, bpo, sales, mechanical"
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Location</label>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Pune, Hinjewadi, PCMC, Kharadi"
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Max Results</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
            </>
          )}

          {source === "open" && (
            <>
              <div>
                <label className="block font-semibold mb-1">Free Source (No Key)</label>
                <select
                  value={openProvider}
                  onChange={(e) => setOpenProvider(e.target.value as "all_free" | "pune_companies" | "remotive" | "jobicy")}
                  className="w-full border rounded-lg px-2.5 py-2"
                >
                  <option value="pune_companies">🏢 All 11+ Direct Pune Companies (Bosch, NICE, PubMatic, Mindtickle, Druva...)</option>
                  <option value="all_free">✨ All Free Sources (Pune Companies + Remote)</option>
                  <option value="remotive">🌐 Remotive (Remote / India)</option>
                  <option value="jobicy">🌐 Jobicy (Remote / India)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Role / Skill (Optional)</label>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Blank = all, or react, java, qa..."
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Extra Company (Optional)</label>
                <input
                  value={customCompany}
                  onChange={(e) => setCustomCompany(e.target.value)}
                  placeholder="Any company slug (e.g. stripe)"
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Max Results</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
            </>
          )}

          {source === "telegram" && (
            <>
              <div className="sm:col-span-3">
                <label className="block font-semibold mb-1">Public Telegram Job Channels (comma/newline separated)</label>
                <textarea
                  required
                  rows={2}
                  value={tgChannel}
                  onChange={(e) => setTgChannel(e.target.value)}
                  placeholder="pune_it_jobs, freshers_jobs_pune"
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Max / Channel</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
            </>
          )}

          {source === "bulk_paste" && (
            <div className="sm:col-span-4">
              <label className="block font-semibold mb-1">Paste Multiple Job Posts (separated by --- on a new line)</label>
              <textarea
                required
                rows={5}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={"Role: React Developer\nCompany: TechNova\nLocation: Hinjewadi Ph 2\nSalary: 6-10 LPA\nApply: hr@technova.in\n---\n..."}
                className="w-full border rounded-lg px-2.5 py-2"
              />
            </div>
          )}

          <div className="sm:col-span-4 flex justify-end pt-1">
            <button
              type="submit"
              disabled={importBusy}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold disabled:opacity-50 transition"
            >
              {importBusy ? "Importing..." : "Fetch & Save Job Drafts"}
            </button>
          </div>
        </form>
      </section>

      {/* Jobs Moderation Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Jobs Queue &amp; Directory ({jobs.length})</h2>
          {jobs.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-xs">
              {pendingJobs.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => bulkApproveVerify(pendingJobs.map((j) => j.id), "pending job(s)")}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                >
                  ✅ Approve &amp; Verify All Pending ({pendingJobs.length})
                </button>
              )}
              {selectedIds.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => bulkApproveVerify(selectedIds, "selected job(s)")}
                    className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold disabled:opacity-50"
                  >
                    ✓ Approve Selected ({selectedIds.length})
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => bulkDelete(selectedIds, "selected job(s)")}
                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                  >
                    🗑️ Delete Selected ({selectedIds.length})
                  </button>
                </>
              )}
              {pendingJobs.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => bulkDelete(pendingJobs.map((j) => j.id), "pending job(s)")}
                  className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold"
                >
                  🗑️ Delete All Pending ({pendingJobs.length})
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => bulkDelete(jobs.map((j) => j.id), "job(s) (ALL)")}
                className="px-3 py-1.5 rounded-lg border border-red-400 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold"
              >
                🗑️ Delete All ({jobs.length})
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <p className="text-xs text-slate-500">Loading jobs...</p>
        ) : jobs.length === 0 ? (
          <p className="text-sm text-slate-500">No jobs yet — run an importer above or post one!</p>
        ) : (
          <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-3 w-8">
                    <input
                      type="checkbox"
                      checked={jobs.length > 0 && selectedIds.length === jobs.length}
                      onChange={(e) => setSelectedIds(e.target.checked ? jobs.map((j) => j.id) : [])}
                      className="accent-teal-600"
                    />
                  </th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Role &amp; Company</th>
                  <th className="py-3 px-3">Area &amp; Salary</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {jobs.map((j) => {
                  const cat = getJobCategory(j.category);
                  return (
                    <tr key={j.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top">
                      <td className="py-3 px-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(j.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, j.id] : prev.filter((id) => id !== j.id)
                            )
                          }
                          className="accent-teal-600 mt-0.5"
                        />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`uppercase font-bold px-2 py-0.5 rounded-full text-[10px] ${
                              j.status === "live"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                            }`}
                          >
                            {j.status}
                          </span>
                          {j.is_verified && <VerifiedBadge />}
                          <span className="text-[10px] text-slate-400">{j.source_type}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 min-w-[200px]">
                        <div className="font-bold text-slate-900 dark:text-white">{j.title}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          🏢 {j.company} &bull; {cat.icon} {cat.label}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-semibold text-teal-700 dark:text-teal-300">{formatJobSalary(j)}</div>
                        <div className="text-slate-500">
                          📍 {j.area_name} &bull; {workModeLabel(j.work_mode)} &bull; {experienceLabel(j.experience_level)}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1.5 justify-end">
                          {j.status !== "live" && (
                            <button
                              type="button"
                              onClick={() => bulkApproveVerify([j.id], "job")}
                              className="px-2.5 py-1 rounded-lg bg-green-600 text-white font-semibold hover:bg-green-700"
                            >
                              ✓ Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => bulkDelete([j.id], "job")}
                            className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 font-semibold hover:bg-red-50"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
