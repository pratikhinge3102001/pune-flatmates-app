"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LocationMap } from "@/components/LocationMap";
import { PaginationBar } from "@/components/PaginationBar";
import { ShareButton } from "@/components/ShareButton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { CHANNELS, PG_SERVICES_LIST } from "@/lib/constants";
import { fmtINR, fmtListingRent, formatPublicAddress, furnishLabel, genderLabel, pgSharingLabel, roomLabel } from "@/lib/format";
import { INDIA_CITIES, matchCityName } from "@/lib/india-cities";
import { SEO_AREAS } from "@/lib/seo-areas";
import type { Listing } from "@/lib/types";

function RoomGraphicPlaceholder() {
  return (
    <div className="w-full h-44 rounded-xl bg-gradient-to-br from-teal-50 via-emerald-50 to-sky-50 dark:from-slate-800 dark:via-slate-800/80 dark:to-teal-950/60 flex items-center justify-center overflow-hidden border border-slate-100 dark:border-slate-800">
      <svg className="w-28 h-28 text-teal-600/35 dark:text-teal-400/25" viewBox="0 0 120 120" fill="none">
        <rect x="18" y="38" width="84" height="62" rx="8" stroke="currentColor" strokeWidth="3" />
        <path d="M12 44 60 16l48 28" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="32" y="54" width="22" height="20" rx="3" stroke="currentColor" strokeWidth="2.5" />
        <rect x="66" y="54" width="22" height="46" rx="3" stroke="currentColor" strokeWidth="2.5" />
        <circle cx="82" cy="77" r="2" fill="currentColor" />
      </svg>
    </div>
  );
}

export function HomeFeed({
  initialListings,
  supabaseConfigured,
}: {
  initialListings: Listing[];
  supabaseConfigured: boolean;
}) {
  const [category, setCategory] = useState<"all" | "flat" | "pg">("all");
  const [cityFilter, setCityFilter] = useState<string>("all");
  const [areaQuery, setAreaQuery] = useState("");
  const [gender, setGender] = useState("all");
  const [noBrokerOnly, setNoBrokerOnly] = useState(false);
  const [maxRent, setMaxRent] = useState(40000);
  const [sortBy, setSortBy] = useState<"newest" | "verified" | "rent_asc" | "rent_desc">("newest");
  const [page, setPage] = useState(1);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [mapListing, setMapListing] = useState<Listing | null>(null);
  const [aiQuery, setAiQuery] = useState("");
  const [aiSummary, setAiSummary] = useState("");
  const [aiMsg, setAiMsg] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  async function handleAiSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!aiQuery.trim()) return;
    setAiMsg("");
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/smart-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: aiQuery, scope: "stays" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiMsg(json.error || "AI search unavailable — use the normal filters below.");
      } else if (json.filters) {
        setAreaQuery(json.filters.area || "");
        setCategory(json.filters.category || "all");
        setGender(json.filters.gender || "all");
        setNoBrokerOnly(Boolean(json.filters.noBrokerOnly));
        setMaxRent(Number(json.filters.maxRent) || 40000);
        setAiSummary(json.summary || "");
      }
    } catch {
      setAiMsg("Could not reach AI search — use the normal filters below.");
    } finally {
      setAiBusy(false);
    }
  }

  const filtered = initialListings.filter((l) => {
    const cat = l.listing_category || "flat";
    if (category !== "all" && cat !== category) return false;
    if (cityFilter !== "all") {
      const cityHaystack = [l.city, l.area_name, l.channel_slug, l.address_line1].filter(Boolean).join(" ");
      if (!matchCityName(cityHaystack, cityFilter)) return false;
    }
    const q = areaQuery.trim().toLowerCase();
    if (q) {
      const chName = CHANNELS.find((c) => c.slug === l.channel_slug)?.name || "";
      const haystack = [l.area_name, l.channel_slug, chName, l.landmark, l.address_line1, l.city]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    if (gender !== "all" && l.gender_pref !== gender && l.gender_pref !== "any") return false;
    if (noBrokerOnly && l.is_broker) return false;
    if (l.rent > maxRent) return false;
    return true;
  });

  const flatCount = initialListings.filter((l) => (l.listing_category || "flat") === "flat").length;
  const pgCount = initialListings.filter((l) => l.listing_category === "pg").length;
  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === "verified") {
      const av = a.profiles?.verified ? 1 : 0;
      const bv = b.profiles?.verified ? 1 : 0;
      if (bv !== av) return bv - av;
    }
    if (sortBy === "rent_asc") {
      const ar = a.rent > 0 ? a.rent : Number.MAX_SAFE_INTEGER;
      const br = b.rent > 0 ? b.rent : Number.MAX_SAFE_INTEGER;
      if (ar !== br) return ar - br;
    }
    if (sortBy === "rent_desc") {
      if (b.rent !== a.rent) return b.rent - a.rent;
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const PAGE_SIZE = 24;
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [category, areaQuery, gender, noBrokerOnly, maxRent, sortBy]);

  const hasFilters = Boolean(areaQuery.trim() || gender !== "all" || noBrokerOnly || maxRent !== 40000);

  return (
    <div className="space-y-4">
      {/* Top Section Switcher: Stays vs Local Services */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-800/90 text-xs sm:text-sm font-bold">
          <Link
            href="/"
            className="px-3 sm:px-4 py-2 rounded-xl bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm flex items-center justify-center gap-1.5"
          >
            <span>🏠</span>
            <span>Flats &amp; PGs</span>
          </Link>
          <Link
            href="/services"
            className="px-3 sm:px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex items-center justify-center gap-1.5"
          >
            <span>🛠️</span>
            <span>Local Services</span>
          </Link>
        </div>
        <Link
          href="/publish"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-bold text-xs shadow-sm hover:brightness-110 transition"
        >
          <span>+ Post Flat / PG</span>
        </Link>
      </div>

      {/* Compact Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-900 text-white p-5 md:p-6 shadow-md">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="max-w-xl space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-sm border border-white/15 text-[11px] font-semibold tracking-wide">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>IndiaSettle Stays &bull; {initialListings.length} verified listings across India</span>
            </div>
            <h1 className="text-xl md:text-2xl font-extrabold tracking-tight leading-tight">
              Verified Flats, Rooms &amp; PGs Across India
            </h1>
            <p className="text-xs md:text-sm text-teal-100/85">
              Zero-brokerage stays with secure in-app chat, privacy-first contact sharing &amp; AI tools.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <Link
              href="/ai-planner"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs shadow transition"
            >
              <span>🤖 AI Settle Planner →</span>
            </Link>
            <Link
              href="/seekers"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold text-xs transition"
            >
              <span>Room Seekers →</span>
            </Link>
            <Link
              href="/telegram"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold text-xs transition"
            >
              <span>TG Feed →</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Dedicated Stays Sub-Tabs: All / Flats / PGs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {(
          [
            { id: "all", label: `All Stays (${initialListings.length})` },
            { id: "flat", label: `🏢 Flats & Rooms (${flatCount})` },
            { id: "pg", label: `🛏️ PGs & Hostels (${pgCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setCategory(tab.id)}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              category === tab.id
                ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1-Tap All-India City Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => {
            setCityFilter("all");
            setAreaQuery("");
          }}
          className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold border transition ${
            cityFilter === "all"
              ? "bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600"
              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-teal-500"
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
              onClick={() => {
                setCityFilter(active ? "all" : c.slug);
                setAreaQuery("");
              }}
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

      {/* Compact AI Smart Search Bar */}
      <form
        onSubmit={handleAiSearch}
        className="bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-teal-900/70 rounded-2xl p-2.5 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center shadow-sm"
      >
        <input
          type="text"
          value={aiQuery}
          onChange={(e) => setAiQuery(e.target.value)}
          placeholder='✨ AI Search: e.g. "female flatmate in Wakad under 12k no broker"'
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
                setGender("all");
                setMaxRent(40000);
                setNoBrokerOnly(false);
              }}
              className="font-bold text-teal-700 dark:text-teal-300 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* Clean Responsive Filter Bar (Collapsible secondary filters on mobile) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-2.5 sm:p-3 shadow-sm space-y-2">
        <div className="flex gap-2 items-center">
          <input
            type="text"
            value={areaQuery}
            onChange={(e) => setAreaQuery(e.target.value)}
            placeholder="Search city or area (Pune, Bengaluru, Mumbai, Hinjewadi, Koramangala)..."
            className="flex-1 min-w-0 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <button
            type="button"
            onClick={() => setShowMobileFilters((v) => !v)}
            className={`sm:hidden shrink-0 px-3 py-2 rounded-xl border text-xs font-bold transition ${
              showMobileFilters || gender !== "all" || maxRent < 40000 || noBrokerOnly
                ? "border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200"
                : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            }`}
          >
            ⚙️ Filters {showMobileFilters ? "▴" : "▾"}
          </button>
        </div>

        <div className={`${showMobileFilters ? "grid" : "hidden"} sm:flex sm:flex-wrap grid-cols-2 gap-2 items-center`}>
          <select
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="all">Any Gender</option>
            <option value="male">Male Only</option>
            <option value="female">Female Only</option>
          </select>
          <select
            value={maxRent}
            onChange={(e) => setMaxRent(Number(e.target.value))}
            className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value={40000}>Any Rent</option>
            <option value={12000}>Up to ₹12,000</option>
            <option value={15000}>Up to ₹15,000</option>
            <option value={20000}>Up to ₹20,000</option>
            <option value={30000}>Up to ₹30,000</option>
          </select>
          <label className="col-span-2 sm:col-span-1 flex items-center justify-center sm:justify-start gap-2 text-xs md:text-sm font-medium px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition">
            <input
              type="checkbox"
              checked={noBrokerOnly}
              onChange={(e) => setNoBrokerOnly(e.target.checked)}
              className="accent-teal-600"
            />
            <span>No Broker</span>
          </label>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setAreaQuery("");
                setGender("all");
                setMaxRent(40000);
                setNoBrokerOnly(false);
              }}
              className="col-span-2 sm:col-span-1 text-xs font-semibold px-3 py-2 rounded-xl text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Summary & Sort Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-600 dark:text-slate-400">
          {sorted.length === 0
            ? "0 matching listings"
            : `Showing ${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(sorted.length, safePage * PAGE_SIZE)} of ${sorted.length} listings`}
        </span>
        <div className="flex items-center gap-2">
          <label className="text-slate-500 dark:text-slate-400 font-medium">Sort:</label>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "newest" | "verified" | "rent_asc" | "rent_desc")}
            className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="newest">🆕 Newest First</option>
            <option value="verified">✅ Verified Owners First</option>
            <option value="rent_asc">💰 Rent: Low to High</option>
            <option value="rent_desc">💰 Rent: High to Low</option>
          </select>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {supabaseConfigured
            ? "No matching listings yet. Try clearing filters or post a room!"
            : "Connect Supabase in .env.local to load live listings."}
        </div>
      ) : (
        <>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {paginated.map((l) => {
            const cover = l.listing_photos?.[0]?.public_url;
            return (
              <article
                key={l.id}
                className="min-w-0 group bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-3.5 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-200 flex flex-col gap-3"
              >
                {mapListing?.id === l.id ? (
                  <LocationMap
                    title={l.title}
                    address={formatPublicAddress(l)}
                    channelSlug={l.channel_slug}
                    latitude={l.latitude}
                    longitude={l.longitude}
                    compact
                    onClose={() => setMapListing(null)}
                  />
                ) : (
                  <div className="relative overflow-hidden rounded-xl">
                    {cover ? (
                      <img
                        src={cover}
                        alt={l.title}
                        className="w-full h-44 object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <RoomGraphicPlaceholder />
                    )}
                    <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center h-6 px-2.5 rounded-full text-[11px] font-bold leading-none bg-slate-900/85 text-white backdrop-blur-sm truncate min-w-0">
                        #{l.area_name || l.channel_slug}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {l.profiles?.verified && <VerifiedBadge className="shadow-sm backdrop-blur-sm" />}
                        <span
                          className={`inline-flex items-center h-6 px-2.5 rounded-full text-[11px] font-bold leading-none backdrop-blur-sm whitespace-nowrap ${
                            l.is_broker
                              ? "bg-amber-100/95 text-amber-900"
                              : "bg-emerald-100/95 text-emerald-900"
                          }`}
                        >
                          {l.is_broker ? "Broker" : "No Broker"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="px-0.5 space-y-1.5 flex-1 flex flex-col">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="text-xl font-extrabold text-slate-900 dark:text-white">
                      {l.listing_category === "pg" && (!l.rent || l.rent <= 0) ? (
                        <span className="text-base text-teal-700 dark:text-teal-300">Rent Varies</span>
                      ) : (
                        <>
                          {l.listing_category === "pg" && (l.pg_room_options?.length || 0) > 1 && (
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">From</span>
                          )}
                          {fmtINR(l.rent)}
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400"> / mo</span>
                        </>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300">
                      {l.vacancies ?? 1} {(l.vacancies ?? 1) === 1 ? "Vacancy" : "Vacancies"}
                    </span>
                  </div>

                  <h2 className="font-bold text-sm leading-snug text-slate-900 dark:text-slate-100 line-clamp-2">
                    {l.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                    📍 {formatPublicAddress(l)}
                  </p>
                  {l.available_from && (
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
                      📅 Available from: {l.available_from}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5 text-[11px] pt-1">
                    {l.listing_category === "pg" ? (
                      <>
                        {l.pg_room_options && l.pg_room_options.length > 0 ? (
                          l.pg_room_options.map((opt, idx) => (
                            <span key={`${opt.sharing}-${idx}`} className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 font-semibold">
                              🛏️ {pgSharingLabel(opt.sharing)} &bull; {fmtINR(opt.rent)}
                            </span>
                          ))
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 font-semibold">
                            🛏️ PG &bull; {pgSharingLabel(l.pg_sharing)}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {genderLabel(l.gender_pref)}
                        </span>
                        {l.pg_food_included && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-semibold">
                            🍽️ Meals Included
                          </span>
                        )}
                        {(l.pg_services || []).slice(0, 3).map((sid) => {
                          const srv = PG_SERVICES_LIST.find((s) => s.id === sid);
                          return srv ? (
                            <span key={sid} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {srv.icon} {srv.label}
                            </span>
                          ) : null;
                        })}
                        {(l.pg_services?.length || 0) > 3 && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            +{(l.pg_services?.length || 0) - 3} more
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {roomLabel(l.room_type)}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {genderLabel(l.gender_pref)}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {furnishLabel(l.furnishing)}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex gap-2">
                      <Link
                        href={`/chat?listing=${l.id}`}
                        title="Chat securely inside IndiaSettle without sharing phone"
                        className="flex-1 text-center text-xs font-bold py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition"
                      >
                        💬 Chat
                      </Link>
                      <Link
                        href={`/listings/${l.id}`}
                        className="flex-[1.4] text-center text-xs font-bold py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:brightness-110 transition shadow-sm"
                      >
                        View Details →
                      </Link>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setMapListing(mapListing?.id === l.id ? null : l)}
                        className={`flex-1 text-xs font-semibold py-1.5 rounded-xl border transition ${
                          mapListing?.id === l.id
                            ? "border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200"
                            : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        }`}
                      >
                        {mapListing?.id === l.id ? "Hide Map" : "📍 Map"}
                      </button>
                      <ShareButton
                        compact
                        title={l.title}
                        text={`${l.listing_category === "pg" ? "PG" : "Flat/Room"} in ${l.area_name || l.channel_slug} — ${fmtListingRent(l.rent, l.listing_category)}: ${l.title}`}
                        path={`/listings/${l.id}`}
                      />
                    </div>
                  </div>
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
          label="listings"
        />
        </>
      )}

      {/* Seeker Conversion CTA */}
      <section className="rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold text-teal-900 dark:text-teal-200">
            🔍 Can&apos;t find the right room or PG yet?
          </h2>
          <p className="text-xs text-teal-800/85 dark:text-teal-300/80">
            Post your budget &amp; area on Room Seekers in 15 seconds and let verified flatmates &amp; owners reach out to you.
          </p>
        </div>
        <Link
          href="/seekers"
          className="shrink-0 text-center px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition"
        >
          Post Requirement (Free) →
        </Link>
      </section>

      {/* All-India Cities SEO Directory Links */}
      <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Explore Flats, PGs &amp; Services Across India
          </h2>
          <Link href="/cities" className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline">
            All {INDIA_CITIES.length} Cities →
          </Link>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {INDIA_CITIES.map((c) => (
            <Link
              key={c.slug}
              href={`/cities/${c.slug}`}
              className="px-2.5 py-1 rounded-full text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 transition"
            >
              🇮🇳 {c.shortLabel}
            </Link>
          ))}
        </div>
      </section>

      {/* Popular Pune & PCMC Area SEO Links */}
      <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Explore Popular Pune &amp; PCMC Areas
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
    </div>
  );
}
