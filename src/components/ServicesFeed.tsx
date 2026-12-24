"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/components/AppShell";
import { LocationMap } from "@/components/LocationMap";
import { PaginationBar } from "@/components/PaginationBar";
import { ServiceDetailView } from "@/components/ServiceDetailView";
import { ShareButton } from "@/components/ShareButton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { SEO_AREAS } from "@/lib/seo-areas";
import {
  areaSlugToName,
  formatServicePrice,
  formatServicePublicAddress,
  getServiceCategory,
  SERVICE_CATEGORIES,
  serviceModeLabel,
  type ServiceProvider,
} from "@/lib/services";

export function ServicesFeed({
  initialServices,
  supabaseConfigured,
}: {
  initialServices: ServiceProvider[];
  supabaseConfigured: boolean;
}) {
  const { user, authReady } = useAuth();
  const [services, setServices] = useState<ServiceProvider[]>(initialServices);
  const [areaQuery, setAreaQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [mode, setMode] = useState("all");
  const [gender, setGender] = useState("all");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"top" | "contact" | "rating" | "newest" | "price_asc">("top");
  const [page, setPage] = useState(1);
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
    supabase
      .from("service_providers_public")
      .select("*")
      .eq("status", "live")
      .order("is_verified", { ascending: false })
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        setServices(data as ServiceProvider[]);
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
      }
    } catch {
      setAiMsg("Could not reach AI search — use the normal filters below.");
    } finally {
      setAiBusy(false);
    }
  }

  const filtered = services.filter((s) => {
    const aq = areaQuery.trim().toLowerCase();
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
    const q = query.trim().toLowerCase();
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

  const sorted = [...filtered].sort((a, b) => {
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

  const PAGE_SIZE = 24;
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [areaQuery, category, mode, gender, verifiedOnly, query, sortBy]);

  const hasFilters = Boolean(
    areaQuery.trim() || category !== "all" || mode !== "all" || gender !== "all" || verifiedOnly || query.trim()
  );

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

      {/* Compact Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-900 text-white p-5 md:p-6 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="max-w-xl space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-sm border border-white/15 text-[11px] font-semibold tracking-wide">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>PuneSettle Services &bull; {services.length} live providers</span>
            </div>
            <h1 className="text-xl md:text-2xl font-extrabold tracking-tight leading-tight">
              Trusted Day-to-Day Local Services
            </h1>
            <p className="text-xs md:text-sm text-teal-100/85">
              Maids, cooks, plumbers, electricians, RO repair, salons &amp; more across Pune &amp; PCMC.
            </p>
          </div>
        </div>
      </section>

      {/* Quick Category Pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
            category === "all"
              ? "bg-teal-600 text-white border-teal-600 shadow-sm"
              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          }`}
        >
          All Categories
        </button>
        {SERVICE_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition inline-flex items-center gap-1 ${
              category === c.id
                ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            <span>{c.icon}</span>
            <span>{c.label}</span>
          </button>
        ))}
      </div>

      {/* Compact AI Smart Search Bar */}
      <form
        onSubmit={handleAiSearch}
        className="bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-teal-900/70 rounded-2xl p-2.5 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center shadow-sm"
      >
        <input
          type="text"
          value={aiQuery}
          onChange={(e) => setAiQuery(e.target.value)}
          placeholder='✨ AI Search: e.g. "Marathi cook in Baner" or "verified plumber Wakad"'
          className="flex-1 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
        />
        <button
          type="submit"
          disabled={aiBusy}
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 hover:opacity-90 text-white font-semibold text-xs disabled:opacity-60 transition shrink-0"
        >
          {aiBusy ? "Searching..." : "✨ AI Search"}
        </button>
      </form>
      {(aiSummary || aiMsg) && (
        <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs">
          <span className="font-semibold text-teal-900 dark:text-teal-200">
            {aiSummary || aiMsg}
          </span>
          {aiSummary && (
            <button
              type="button"
              onClick={() => {
                setAiQuery("");
                setAiSummary("");
                setAiMsg("");
                setAreaQuery("");
                setCategory("all");
                setMode("all");
                setGender("all");
                setVerifiedOnly(false);
                setQuery("");
              }}
              className="font-bold text-teal-700 dark:text-teal-300 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* Clean Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 grid grid-cols-2 sm:flex sm:flex-wrap gap-2 items-center shadow-sm">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search plumber, maid, AC, salon..."
          className="col-span-2 sm:flex-1 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium min-w-0 sm:min-w-[180px] focus:outline-none focus:ring-2 focus:ring-teal-500"
        />

        <input
          type="text"
          value={areaQuery}
          onChange={(e) => setAreaQuery(e.target.value)}
          placeholder="Filter by area (Wakad, Baner, Koregaon Park)..."
          className="col-span-2 sm:col-span-1 w-full sm:w-52 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
        />

        <select
          value={mode}
          onChange={(e) => setMode(e.target.value)}
          className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <option value="all">All Modes</option>
          <option value="home_visit">Home Visit</option>
          <option value="shop">Shop</option>
        </select>

        <select
          value={gender}
          onChange={(e) => setGender(e.target.value)}
          className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <option value="all">Any Gender</option>
          <option value="female">Female</option>
          <option value="male">Male</option>
        </select>

        <label className="col-span-2 sm:col-span-1 flex items-center justify-center sm:justify-start gap-2 text-xs md:text-sm font-medium px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition">
          <input
            type="checkbox"
            checked={verifiedOnly}
            onChange={(e) => setVerifiedOnly(e.target.checked)}
            className="accent-teal-600"
          />
          <span>Verified Only</span>
        </label>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setAreaQuery("");
              setCategory("all");
              setMode("all");
              setGender("all");
              setVerifiedOnly(false);
              setQuery("");
            }}
            className="col-span-2 sm:col-span-1 text-xs font-semibold px-3 py-2 rounded-xl text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition"
          >
            Clear
          </button>
        )}
      </div>

      {/* Compact Summary + Sort Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-600 dark:text-slate-400">
          {sorted.length === 0
            ? "0 matching services"
            : `Showing ${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(sorted.length, safePage * PAGE_SIZE)} of ${sorted.length} services`}
        </span>
        <div className="flex items-center gap-2">
          <label className="text-slate-500 dark:text-slate-400 font-medium">Sort:</label>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "top" | "contact" | "rating" | "newest" | "price_asc")}
            className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="top">🔥 Top Verified &amp; Rated</option>
            <option value="contact">📞 With Phone / Email First</option>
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
          <Link
            href="/publish?type=service"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-semibold text-xs shadow hover:brightness-110 transition"
          >
            + List a Local Service
          </Link>
        </div>
      ) : (
        <>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {paginated.map((s) => {
            const cat = getServiceCategory(s.category);
            const hasShopMap = Boolean(s.lat && s.lng);
            const showMap = mapServiceId === s.id;
            const ratingNum = Number(s.avg_rating || 0);
            const revCount = s.review_count || 0;

            return (
              <article
                key={s.id}
                className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 flex flex-col gap-3"
              >
                {showMap && hasShopMap ? (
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
                      <span className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full text-[11px] font-bold leading-none bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/70">
                        <span>{cat.icon}</span>
                        <span>{cat.label}</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {s.is_verified && <VerifiedBadge />}
                        <span className="inline-flex items-center h-6 px-2 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {serviceModeLabel(s.service_mode)}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="font-bold text-base text-slate-900 dark:text-white line-clamp-1">
                          {s.business_name}
                        </h2>
                        <span className="text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0">
                          {ratingNum > 0 ? `★ ${ratingNum.toFixed(1)} (${revCount})` : "New"}
                        </span>
                      </div>
                      <div className="text-sm font-extrabold text-teal-700 dark:text-teal-300">
                        {formatServicePrice(s.starting_price, s.pricing_unit)}
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {s.description}
                    </p>

                    {s.areas_served && s.areas_served.length > 0 && (
                      <div className="flex flex-wrap gap-1 text-[11px]">
                        {s.areas_served.slice(0, 3).map((slug) => (
                          <span
                            key={slug}
                            className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium"
                          >
                            📍 {areaSlugToName(slug)}
                          </span>
                        ))}
                        {s.areas_served.length > 3 && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500">
                            +{s.areas_served.length - 3} more
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}

                <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex gap-2">
                  {hasShopMap && (
                    <button
                      type="button"
                      onClick={() => setMapServiceId(showMap ? null : s.id)}
                      className={`flex-1 text-xs font-semibold py-2 rounded-xl border transition ${
                        showMap
                          ? "border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200"
                          : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                      }`}
                    >
                      {showMap ? "Hide Map" : "📍 Map"}
                    </button>
                  )}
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
                initialService={activeService}
                isModal
                onClose={() => setActiveService(null)}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
