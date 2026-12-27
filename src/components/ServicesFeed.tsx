"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/components/AppShell";
import { LocationMap } from "@/components/LocationMap";
import { PaginationBar } from "@/components/PaginationBar";
import { ServiceDetailView } from "@/components/ServiceDetailView";
import { ShareButton } from "@/components/ShareButton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { INDIA_CITIES, matchCityName } from "@/lib/india-cities";
import { SEO_AREAS } from "@/lib/seo-areas";
import {
  areaSlugToName,
  formatServicePrice,
  formatServicePublicAddress,
  getServiceCategory,
  SERVICE_CATEGORIES,
  SERVICE_CATEGORY_GROUPS,
  serviceModeLabel,
  type ServiceProvider,
} from "@/lib/services";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export function ServicesFeed({
  initialServices,
  supabaseConfigured,
}: {
  initialServices: ServiceProvider[];
  supabaseConfigured: boolean;
}) {
  const { user, authReady } = useAuth();
  const [services, setServices] = useState<ServiceProvider[]>(initialServices);
  const [cityFilter, setCityFilter] = useState<string>("all");
  const [areaQuery, setAreaQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [mode, setMode] = useState("all");
  const [gender, setGender] = useState("all");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [withPhoneOnly, setWithPhoneOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"top" | "contact" | "rating" | "newest" | "price_asc">("contact");
  const [page, setPage] = useState(1);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [showCategoryHub, setShowCategoryHub] = useState(false);
  const [mapServiceId, setMapServiceId] = useState<string | null>(null);
  const [activeService, setActiveService] = useState<ServiceProvider | null>(null);
  const [aiQuery, setAiQuery] = useState("");
  const [aiSummary, setAiSummary] = useState("");
  const [aiMsg, setAiMsg] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    setServices(initialServices);
  }, [initialServices]);

  useEffect(() => {
    if (!authReady || !supabaseConfigured || !isSupabaseConfigured()) return;
    let active = true;
    const supabase = createClient();
    Promise.all([
      supabase
        .from("service_providers_public")
        .select("*")
        .eq("status", "live")
        .order("is_verified", { ascending: false })
        .order("created_at", { ascending: false })
        .range(0, 999),
      supabase
        .from("service_providers_public")
        .select("*")
        .eq("status", "live")
        .order("is_verified", { ascending: false })
        .order("created_at", { ascending: false })
        .range(1000, 1999),
    ]).then(([p1, p2]) => {
      if (!active || p1.error || !p1.data) return;
      setServices([
        ...(p1.data as ServiceProvider[]),
        ...((p2.data || []) as ServiceProvider[]),
      ]);
    });
    return () => {
      active = false;
    };
  }, [authReady, user?.id, supabaseConfigured]);

  async function handleAiSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!aiQuery.trim()) return;
    setAiMsg("");
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/smart-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: aiQuery, scope: "services" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiMsg(json.error || "AI search unavailable — use the normal filters below.");
      } else if (json.filters) {
        setAreaQuery(json.filters.area || "");
        setCategory(json.filters.category || "all");
        setMode(json.filters.mode || "all");
        setGender(json.filters.gender || "all");
        setVerifiedOnly(Boolean(json.filters.verifiedOnly));
        setQuery(json.filters.keyword || "");
        setAiSummary(json.summary || "");
        setShowCategoryHub(false);
      }
    } catch {
      setAiMsg("Could not reach AI search — use the normal filters below.");
    } finally {
      setAiBusy(false);
    }
  }

  // Live counts per category (for the Category Hub tiles)
  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of services) {
      map[s.category] = (map[s.category] || 0) + 1;
    }
    return map;
  }, [services]);

  // Top popular areas present in live services
  const popularAreas = useMemo(() => {
    const counts: Record<string, { label: string; count: number }> = {};
    for (const s of services) {
      const hay = [
        ...(s.areas_served || []),
        s.landmark,
        s.address_line1,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      for (const area of SEO_AREAS.slice(0, 12)) {
        if (area.matchTerms.some((t) => hay.includes(t))) {
          if (!counts[area.slug]) counts[area.slug] = { label: area.name, count: 0 };
          counts[area.slug].count += 1;
        }
      }
    }
    return Object.values(counts)
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [services]);

  const filtered = useMemo(() => {
    const aq = areaQuery.trim().toLowerCase();
    const q = query.trim().toLowerCase();
    return services.filter((s) => {
      if (cityFilter !== "all") {
        const cityHay = [s.city, ...(s.areas_served || []), s.address_line1, s.landmark].filter(Boolean).join(" ");
        if (!matchCityName(cityHay, cityFilter)) return false;
      }
      if (aq) {
        const areaHaystack = [
          ...(s.areas_served || []),
          ...(s.areas_served || []).map(areaSlugToName),
          s.landmark,
          s.address_line1,
          s.city,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!areaHaystack.includes(aq)) return false;
      }
      if (category !== "all" && s.category !== category) return false;
      if (mode !== "all" && s.service_mode !== mode && s.service_mode !== "both") return false;
      if (gender !== "all" && s.gender_tag !== gender && s.gender_tag !== "any") return false;
      if (verifiedOnly && !s.is_verified) return false;
      if (withPhoneOnly && !s.phone && !s.whatsapp && !s.email) return false;
      if (q) {
        const cat = getServiceCategory(s.category);
        const haystack = [
          s.business_name,
          s.description,
          cat.label,
          ...(s.areas_served || []).map(areaSlugToName),
          s.landmark,
          s.city,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [services, cityFilter, areaQuery, category, mode, gender, verifiedOnly, withPhoneOnly, query]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (sortBy === "contact") {
        const aHas = a.phone || a.whatsapp || a.email ? 1 : 0;
        const bHas = b.phone || b.whatsapp || b.email ? 1 : 0;
        if (bHas !== aHas) return bHas - aHas;
      }
      if (sortBy === "rating" || sortBy === "top") {
        if (sortBy === "top" && b.is_verified !== a.is_verified) {
          return b.is_verified ? 1 : -1;
        }
        const aScore = Number(a.avg_rating || 0) * 10 + Number(a.review_count || 0);
        const bScore = Number(b.avg_rating || 0) * 10 + Number(b.review_count || 0);
        if (bScore !== aScore) return bScore - aScore;
      }
      if (sortBy === "price_asc") {
        const ap = a.starting_price ?? Number.MAX_SAFE_INTEGER;
        const bp = b.starting_price ?? Number.MAX_SAFE_INTEGER;
        if (ap !== bp) return ap - bp;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [filtered, sortBy]);

  const PAGE_SIZE = 24;
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [areaQuery, category, mode, gender, verifiedOnly, withPhoneOnly, query, sortBy]);

  const hasFilters = Boolean(
    areaQuery.trim() ||
      category !== "all" ||
      mode !== "all" ||
      gender !== "all" ||
      verifiedOnly ||
      withPhoneOnly ||
      query.trim()
  );

  function clearAllFilters() {
    setAiQuery("");
    setAiSummary("");
    setAiMsg("");
    setAreaQuery("");
    setCategory("all");
    setMode("all");
    setGender("all");
    setVerifiedOnly(false);
    setWithPhoneOnly(false);
    setQuery("");
  }

  function selectCategory(catId: string) {
    setCategory(catId);
    setShowCategoryHub(false);
    const el = document.getElementById("services-results");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const activeCategoryObj = category !== "all" ? getServiceCategory(category) : null;

  return (
    <div className="space-y-4">
      {/* Top Section Switcher: Stays vs Local Services */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-800/90 text-xs sm:text-sm font-bold">
          <Link
            href="/"
            className="px-3 sm:px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex items-center justify-center gap-1.5"
          >
            <span>🏠</span>
            <span>Flats &amp; PGs</span>
          </Link>
          <Link
            href="/services"
            className="px-3 sm:px-4 py-2 rounded-xl bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm flex items-center justify-center gap-1.5"
          >
            <span>🛠️</span>
            <span>Local Services</span>
          </Link>
        </div>
        <Link
          href="/publish?type=service"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-bold text-xs shadow-sm hover:brightness-110 transition"
        >
          <span>+ List a Service</span>
        </Link>
      </div>

      {/* Compact Hero + Instant AI Search */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-900 text-white p-4 sm:p-5 shadow-md space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>{services.length.toLocaleString("en-IN")} live providers across India</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight mt-1">
              Trusted Day-to-Day Local Services Across India
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setShowCategoryHub((prev) => !prev)}
            className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold transition"
          >
            {showCategoryHub ? "Hide Categories ▴" : "Browse Categories ▾"}
          </button>
        </div>

        <form onSubmit={handleAiSearch} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={aiQuery}
            onChange={(e) => setAiQuery(e.target.value)}
            placeholder='✨ Ask AI: e.g. "cook in Kharadi", "maid in Hinjewadi", "plumber Wakad"'
            className="flex-1 bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white border-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
          <button
            type="submit"
            disabled={aiBusy}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs disabled:opacity-60 transition shrink-0"
          >
            {aiBusy ? "Searching..." : "✨ AI Search"}
          </button>
        </form>
      </section>

      {(aiSummary || aiMsg) && (
        <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs">
          <span className="font-semibold text-teal-900 dark:text-teal-200">{aiSummary || aiMsg}</span>
          {aiSummary && (
            <button type="button" onClick={clearAllFilters} className="font-bold text-teal-700 dark:text-teal-300 hover:underline">
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* 1-Tap All-India City Filter Rail */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setCityFilter("all")}
          className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold border transition ${
            cityFilter === "all"
              ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600"
              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
          }`}
        >
          🇮🇳 All India
        </button>
        {INDIA_CITIES.map((c) => {
          const active = cityFilter === c.slug;
          return (
            <button
              key={c.slug}
              type="button"
              onClick={() => setCityFilter(active ? "all" : c.slug)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition ${
                active
                  ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600"
                  : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-teal-500"
              }`}
            >
              📍 {c.shortLabel}
            </button>
          );
        })}
      </div>

      {/* 1-Tap Quick Category Pill Rail (mobile-friendly horizontal scroll) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition ${
            category === "all"
              ? "bg-teal-600 text-white border-teal-600 shadow-sm"
              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
          }`}
        >
          All ({services.length})
        </button>
        {[...SERVICE_CATEGORIES]
          .filter((c) => (categoryCounts[c.id] || 0) > 0)
          .sort((a, b) => (categoryCounts[b.id] || 0) - (categoryCounts[a.id] || 0))
          .slice(0, 12)
          .map((c) => {
            const active = category === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(active ? "all" : c.id)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                  active
                    ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-teal-500"
                }`}
              >
                {c.icon} {c.label} ({categoryCounts[c.id] || 0})
              </button>
            );
          })}
      </div>

      {/* Visual Category Explorer Hub (makes 1,000+ services effortless to browse) */}
      {showCategoryHub && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              What service are you looking for?
            </h2>
            {category !== "all" && (
              <button
                type="button"
                onClick={() => setCategory("all")}
                className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
              >
                Show All ({services.length})
              </button>
            )}
          </div>

          <div className="space-y-3.5">
            {SERVICE_CATEGORY_GROUPS.map((grp) => {
              const cats = SERVICE_CATEGORIES.filter((c) => c.group === grp).sort(
                (a, b) => (categoryCounts[b.id] || 0) - (categoryCounts[a.id] || 0)
              );
              return (
                <div key={grp} className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {grp}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                    {cats.map((c) => {
                      const count = categoryCounts[c.id] || 0;
                      const active = category === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => selectCategory(c.id)}
                          className={`flex items-center gap-2 p-2.5 rounded-xl border text-left transition ${
                            active
                              ? "bg-teal-50 dark:bg-teal-950/60 border-teal-600 text-teal-900 dark:text-teal-200 shadow-sm"
                              : "bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-800 hover:border-teal-400 hover:bg-white dark:hover:bg-slate-800"
                          }`}
                        >
                          <span className="text-lg shrink-0">{c.icon}</span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold leading-tight truncate">{c.label}</div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {count} {count === 1 ? "provider" : "providers"}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Quick Area Filter Chips */}
      {popularAreas.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setAreaQuery("")}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
              !areaQuery.trim()
                ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-teal-500"
            }`}
          >
            All Areas
          </button>
          {popularAreas.map((a) => {
            const active = areaQuery.trim().toLowerCase() === a.label.toLowerCase();
            return (
              <button
                key={a.label}
                type="button"
                onClick={() => setAreaQuery(active ? "" : a.label)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                  active
                    ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                    : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-teal-500"
                }`}
              >
                📍 {a.label} <span className="opacity-70">({a.count})</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Compact Sticky-Feel Search & Filter Bar */}
      <div
        id="services-results"
        className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-3 shadow-sm space-y-2.5"
      >
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 items-center">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, cook, maid, plumber..."
            className="col-span-2 sm:flex-1 sm:min-w-[180px] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
          />

          <input
            type="text"
            value={areaQuery}
            onChange={(e) => setAreaQuery(e.target.value)}
            placeholder="Area (Wakad, Kharadi...)"
            className="w-full sm:w-44 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
          />

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full sm:w-48 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="all">All Categories ({services.length})</option>
            {SERVICE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.label} ({categoryCounts[c.id] || 0})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowMoreFilters((prev) => !prev)}
            className={`col-span-2 sm:col-span-1 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
              showMoreFilters || mode !== "all" || gender !== "all" || verifiedOnly || withPhoneOnly
                ? "border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200"
                : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            ⚙️ Filters {showMoreFilters ? "▴" : "▾"}
          </button>
        </div>

        {showMoreFilters && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2 items-center text-xs">
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 font-medium"
            >
              <option value="all">All Modes</option>
              <option value="home_visit">Home Visit</option>
              <option value="shop">Shop / Studio</option>
            </select>

            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 font-medium"
            >
              <option value="all">Any Gender</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>

            <label className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={withPhoneOnly}
                onChange={(e) => setWithPhoneOnly(e.target.checked)}
                className="accent-teal-600"
              />
              <span>📞 With Phone Only</span>
            </label>

            <label className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => setVerifiedOnly(e.target.checked)}
                className="accent-teal-600"
              />
              <span>Verified Only</span>
            </label>
          </div>
        )}
      </div>

      {/* Compact Active Filter Summary + Sort Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-slate-600 dark:text-slate-400">
            {sorted.length === 0
              ? "0 matching services"
              : `Showing ${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(sorted.length, safePage * PAGE_SIZE)} of ${sorted.length.toLocaleString("en-IN")}${
                  activeCategoryObj ? ` ${activeCategoryObj.label}` : " services"
                }`}
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="font-bold text-teal-700 dark:text-teal-300 hover:underline"
            >
              Reset all
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <label className="text-slate-500 dark:text-slate-400 font-medium">Sort:</label>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "top" | "contact" | "rating" | "newest" | "price_asc")}
            className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="contact">📞 With Phone / Email First</option>
            <option value="top">🔥 Top Verified &amp; Rated</option>
            <option value="rating">⭐ Highest Rated</option>
            <option value="newest">🆕 Newest First</option>
            <option value="price_asc">💰 Price: Low to High</option>
          </select>
        </div>
      </div>

      {/* Results Grid or Empty State */}
      {sorted.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {supabaseConfigured
              ? "No local services match these filters yet. Know a reliable provider or run a local service?"
              : "Connect Supabase in .env.local to load live local services."}
          </p>
          <div className="flex justify-center gap-2 flex-wrap">
            {hasFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Clear Filters
              </button>
            )}
            <Link
              href="/publish?type=service"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-semibold text-xs shadow hover:brightness-110 transition"
            >
              + List a Local Service
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {paginated.map((s) => {
              const cat = getServiceCategory(s.category);
              const showMap = mapServiceId === s.id;
              const hasShopMap = Boolean(s.lat && s.lng) || s.service_mode !== "home_visit";
              const ratingNum = Number(s.avg_rating || 0);
              const revCount = Number(s.review_count || 0);

              return (
                <article
                  key={s.id}
                  className="min-w-0 group bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 shadow-sm hover:shadow-lg hover:border-teal-500/50 transition-all duration-200 flex flex-col gap-2.5"
                >
                  {showMap ? (
                    <LocationMap
                      title={s.business_name}
                      address={formatServicePublicAddress(s)}
                      channelSlug={s.areas_served?.[0] || "baner"}
                      latitude={s.lat}
                      longitude={s.lng}
                      compact
                      onClose={() => setMapServiceId(null)}
                    />
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300">
                          <span>{cat.icon}</span>
                          <span>{cat.label}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          {s.is_verified && <VerifiedBadge />}
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {serviceModeLabel(s.service_mode)}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white line-clamp-1">
                            {s.business_name}
                          </h2>
                          {ratingNum > 0 && (
                            <span className="text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0">
                              ★ {ratingNum.toFixed(1)} ({revCount})
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-extrabold text-teal-700 dark:text-teal-300">
                          {formatServicePrice(s.starting_price, s.pricing_unit)}
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {s.description}
                      </p>

                      {s.areas_served && s.areas_served.length > 0 && (
                        <div className="flex flex-wrap gap-1 text-[11px]">
                          {s.areas_served.slice(0, 2).map((slug) => (
                            <span
                              key={slug}
                              className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium"
                            >
                              📍 {areaSlugToName(slug)}
                            </span>
                          ))}
                          {s.areas_served.length > 2 && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500">
                              +{s.areas_served.length - 2}
                            </span>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  <div className="mt-auto pt-2.5 border-t border-slate-100 dark:border-slate-800 flex gap-1.5 items-center">
                    {s.phone ? (
                      <a
                        href={`tel:${s.phone}`}
                        className="px-2.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950 transition shrink-0"
                        title={`Call ${s.phone}`}
                      >
                        📞 Call
                      </a>
                    ) : hasShopMap ? (
                      <button
                        type="button"
                        onClick={() => setMapServiceId(showMap ? null : s.id)}
                        className={`px-2.5 py-2 rounded-xl text-xs font-semibold border transition shrink-0 ${
                          showMap
                            ? "border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200"
                            : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        }`}
                      >
                        {showMap ? "Hide" : "📍 Map"}
                      </button>
                    ) : null}
                    <ShareButton
                      compact
                      title={s.business_name}
                      text={`${cat.label} in ${(s.areas_served || []).slice(0, 2).map(areaSlugToName).join(", ") || s.city}: ${s.business_name}`}
                      path={`/services/${s.id}`}
                    />
                    <button
                      type="button"
                      onClick={() => setActiveService(s)}
                      className="flex-1 text-center text-xs font-semibold py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:brightness-110 transition shadow-sm"
                    >
                      View Details
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            totalItems={sorted.length}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            label="services"
          />
        </>
      )}

      {/* Popular Pune & PCMC Area SEO Links */}
      <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Browse Local Services by Pune &amp; PCMC Area
          </h2>
          <Link href="/areas" className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline">
            All {SEO_AREAS.length} Areas →
          </Link>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SEO_AREAS.slice(0, 12).map((a) => (
            <Link
              key={a.slug}
              href={`/areas/${a.slug}`}
              className="px-2.5 py-1 rounded-full text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 transition"
            >
              📍 {a.name}
            </Link>
          ))}
        </div>
      </section>

      {/* Detail Modal (portaled to document.body so it always centers in the viewport) */}
      {activeService &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
            onClick={(e) => {
              if (e.target === e.currentTarget) setActiveService(null);
            }}
          >
            <div className="w-full max-w-2xl max-h-[85dvh] overflow-y-auto rounded-2xl shadow-2xl">
              <ServiceDetailView
                key={activeService.id}
                initialService={activeService}
                isModal
                onClose={() => setActiveService(null)}
                onSelectService={(svc) => setActiveService(svc)}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
