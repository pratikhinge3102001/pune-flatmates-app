"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/components/AppShell";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { fmtListingRent } from "@/lib/format";
import { areaSlugToName, formatServicePrice, getServiceCategory } from "@/lib/services";

interface PlannerResult {
  plan: {
    summary: string;
    recommended_areas: string[];
    estimated_monthly_cost?: {
      rent?: string;
      food_tiffin?: string;
      commute_misc?: string;
      total?: string;
    } | null;
    needed_service_categories: string[];
    tips: string[];
  };
  matchedListings: Array<{
    id: number;
    title: string;
    listing_category: string;
    area_name?: string | null;
    channel_slug: string;
    rent: number;
    landmark?: string | null;
  }>;
  matchedServices: Array<{
    id: string;
    business_name: string;
    category: string;
    areas_served?: string[];
    starting_price: number | null;
    pricing_unit: "per_visit" | "per_hour" | "monthly" | "varies";
    phone?: string | null;
    is_verified?: boolean;
    city?: string;
  }>;
}

const PRESETS = [
  "Joining Infosys Hinjewadi Pune next month, female, budget 12k, need PG + tiffin + laundry",
  "Moving to Bengaluru Whitefield for IT job, male, budget 16k for single room in shared flat + cook + maid",
  "Relocating to Hyderabad Gachibowli / HITEC City, budget 13k, looking for PG + tiffin + WiFi",
  "New job in Mumbai Powai / Andheri, budget 18k, need shared flat + maid + laundry",
];

export default function AiPlannerPage() {
  const { user, authReady } = useAuth();
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<PlannerResult | null>(null);

  async function runPlanner(e?: React.FormEvent, overridePrompt?: string) {
    if (e) e.preventDefault();
    const q = (overridePrompt ?? prompt).trim();
    if (q.length < 8) return;
    setErr("");
    setBusy(true);
    try {
      const res = await fetch("/api/ai/settle-planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: q }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || "Could not generate plan right now.");
      } else {
        setResult(json);
      }
    } catch {
      setErr("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-900 text-white p-5 sm:p-6 shadow-md space-y-2">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold">
          <span>✨ Members-Only Free AI Tool</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
          🤖 AI &ldquo;Help Me Settle in India&rdquo; Planner
        </h1>
        <p className="text-xs sm:text-sm text-teal-100/85 max-w-2xl">
          Tell us your city (Pune, Bengaluru, Mumbai, Hyderabad, Delhi NCR, Chennai or any Indian city), workplace/college, and budget — AI recommends top neighborhoods, estimates monthly costs, and pulls matching live stays &amp; local services.
        </p>
      </section>

      {!authReady ? (
        <div className="text-sm text-slate-500">Checking session...</div>
      ) : !user ? (
        <div className="bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-2xl p-6 text-center space-y-3 shadow-sm">
          <div className="text-3xl">🔒</div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Sign in to unlock all Free AI Tools
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Sign in free with Google or Email to use the AI Pune Relocation Planner, AI Fair-Rent Checker, AI Intro Writer, AI Post Polisher, and AI Room Matcher.
          </p>
          <Link
            href="/login?next=/ai-planner"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-bold text-sm hover:brightness-110 transition shadow"
          >
            Sign In / Sign Up Free →
          </Link>
        </div>
      ) : (
        <>
          <form
            onSubmit={runPlanner}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
          >
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Describe your move to Pune / PCMC:
            </label>
            <textarea
              rows={3}
              required
              minLength={8}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder='e.g., "Joining TCS Hinjewadi Ph 3 next month, female, budget 12k, need PG + tiffin + laundry"'
              className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setPrompt(p);
                    runPlanner(undefined, p);
                  }}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/60 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition text-left"
                >
                  ✨ {p.slice(0, 62)}...
                </button>
              ))}
            </div>
            {err && (
              <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 p-2.5 rounded-xl">
                {err}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || prompt.trim().length < 8}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-110 text-white font-bold text-sm disabled:opacity-50 transition"
            >
              {busy ? "Building your Pune plan..." : "✨ Generate My Pune Plan"}
            </button>
          </form>

          {result && (
            <div className="space-y-5">
              {/* Plan Summary & Cost Estimate */}
              <section className="bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-2xl p-5 shadow-sm space-y-4">
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {result.plan.summary}
                </p>

                <div className="flex flex-wrap gap-1.5 items-center">
                  <span className="text-xs font-bold text-slate-500">Recommended Areas:</span>
                  {result.plan.recommended_areas.map((a) => (
                    <span
                      key={a}
                      className="px-2.5 py-1 rounded-full text-xs font-bold bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300"
                    >
                      📍 {a}
                    </span>
                  ))}
                </div>

                {result.plan.estimated_monthly_cost && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                      <div className="text-slate-500">Est. Rent</div>
                      <div className="font-bold text-sm">{result.plan.estimated_monthly_cost.rent || "—"}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                      <div className="text-slate-500">Food / Tiffin</div>
                      <div className="font-bold text-sm">{result.plan.estimated_monthly_cost.food_tiffin || "—"}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                      <div className="text-slate-500">Commute &amp; Misc</div>
                      <div className="font-bold text-sm">{result.plan.estimated_monthly_cost.commute_misc || "—"}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800">
                      <div className="text-teal-700 dark:text-teal-300 font-semibold">Est. Total / mo</div>
                      <div className="font-extrabold text-sm text-teal-900 dark:text-teal-200">
                        {result.plan.estimated_monthly_cost.total || "—"}
                      </div>
                    </div>
                  </div>
                )}

                {result.plan.tips.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-slate-500 uppercase">Local Tips</div>
                    <ul className="list-disc pl-5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                      {result.plan.tips.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              {/* Matching Live PGs & Flats */}
              <section className="space-y-2.5">
                <h2 className="text-base font-bold">
                  🏠 Matching Live PGs &amp; Flats ({result.matchedListings.length})
                </h2>
                {result.matchedListings.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No exact live matches in those areas yet — try browsing <Link href="/" className="text-teal-600 underline">all stays</Link> or posting on <Link href="/seekers" className="text-teal-600 underline">Room Seekers</Link>.
                  </p>
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {result.matchedListings.map((l) => (
                      <Link
                        key={l.id}
                        href={`/listings/${l.id}`}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 hover:border-teal-500 transition space-y-1.5"
                      >
                        <div className="text-[11px] font-bold text-teal-700 dark:text-teal-300">
                          {l.listing_category === "pg" ? "🛏️ PG / Hostel" : "🏢 Flat / Room"} &bull; {l.area_name || l.channel_slug}
                        </div>
                        <div className="font-bold text-sm line-clamp-1">{l.title}</div>
                        <div className="text-xs font-extrabold">{fmtListingRent(l.rent, l.listing_category)}</div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              {/* Matching Live Local Services */}
              <section className="space-y-2.5">
                <h2 className="text-base font-bold">
                  🛠️ Matching Local Services ({result.matchedServices.length})
                </h2>
                {result.matchedServices.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Browse all 1,000+ services on <Link href="/services" className="text-teal-600 underline">/services</Link>.
                  </p>
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {result.matchedServices.map((s) => {
                      const cat = getServiceCategory(s.category);
                      return (
                        <div
                          key={s.id}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-1.5 flex flex-col"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300">
                              {cat.icon} {cat.label}
                            </span>
                            {s.is_verified && <VerifiedBadge />}
                          </div>
                          <div className="font-bold text-sm line-clamp-1">{s.business_name}</div>
                          <div className="text-[11px] text-slate-500 line-clamp-1">
                            📍 {(s.areas_served || []).slice(0, 2).map(areaSlugToName).join(", ") || s.city || "Pune"}
                          </div>
                          <div className="text-xs font-bold text-teal-700 dark:text-teal-300">
                            {formatServicePrice(s.starting_price, s.pricing_unit)}
                          </div>
                          <div className="mt-auto pt-2 flex gap-1.5">
                            {s.phone && (
                              <a
                                href={`tel:${s.phone}`}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-bold"
                              >
                                📞 Call
                              </a>
                            )}
                            <Link
                              href={`/services/${s.id}`}
                              className="flex-1 text-center py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold"
                            >
                              Details
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
