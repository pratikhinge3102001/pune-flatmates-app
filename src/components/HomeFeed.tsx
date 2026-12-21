"use client";

import Link from "next/link";
import { useState } from "react";
import { LocationMap } from "@/components/LocationMap";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { CHANNELS, PG_SERVICES_LIST } from "@/lib/constants";
import { fmtINR, formatPublicAddress, furnishLabel, genderLabel, pgSharingLabel, roomLabel } from "@/lib/format";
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
  const [areaQuery, setAreaQuery] = useState("");
  const [gender, setGender] = useState("all");
  const [noBrokerOnly, setNoBrokerOnly] = useState(false);
  const [maxRent, setMaxRent] = useState(40000);
  const [mapListing, setMapListing] = useState<Listing | null>(null);

  const filtered = initialListings.filter((l) => {
    const cat = l.listing_category || "flat";
    if (category !== "all" && cat !== category) return false;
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

  return (
    <div className="space-y-5">
      {/* Modern Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-900 text-white p-6 md:p-8 shadow-lg">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-sm border border-white/15 text-[11px] font-semibold tracking-wide">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>#pune-pcmc-flatmates &bull; {initialListings.length} verified listings</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight leading-tight">
              Find verified rooms &amp; flatmates across Pune &amp; PCMC
            </h1>
            <p className="text-xs md:text-sm text-teal-100/85">
              Admin-moderated posts with privacy-first contact sharing and real-time Telegram alerts.
            </p>
            <div className="pt-1 flex flex-wrap gap-2.5">
              <Link
                href="/publish"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-slate-900 font-bold text-xs shadow hover:bg-teal-50 transition"
              >
                <span>+ Post a Room</span>
              </Link>
              <Link
                href="/telegram"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold text-xs transition"
              >
                <span>Telegram Mirror →</span>
              </Link>
            </div>
          </div>

          {/* Floating Hero SVG Illustration */}
          <div className="hidden md:block shrink-0 animate-float-slow">
            <svg className="w-44 h-36 text-teal-300/80" viewBox="0 0 200 160" fill="none">
              <rect x="20" y="50" width="52" height="90" rx="6" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="2" />
              <rect x="80" y="26" width="60" height="114" rx="6" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="2" />
              <rect x="148" y="64" width="36" height="76" rx="6" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="2" />
              <rect x="32" y="66" width="10" height="12" rx="2" fill="currentColor" fillOpacity="0.6" />
              <rect x="50" y="66" width="10" height="12" rx="2" fill="currentColor" fillOpacity="0.6" />
              <rect x="32" y="88" width="10" height="12" rx="2" fill="currentColor" fillOpacity="0.6" />
              <rect x="50" y="88" width="10" height="12" rx="2" fill="currentColor" fillOpacity="0.6" />
              <rect x="94" y="44" width="12" height="14" rx="2" fill="#34d399" />
              <rect x="114" y="44" width="12" height="14" rx="2" fill="currentColor" fillOpacity="0.6" />
              <rect x="94" y="68" width="12" height="14" rx="2" fill="currentColor" fillOpacity="0.6" />
              <rect x="114" y="68" width="12" height="14" rx="2" fill="#34d399" />
              <rect x="94" y="92" width="12" height="14" rx="2" fill="currentColor" fillOpacity="0.6" />
              <rect x="114" y="92" width="12" height="14" rx="2" fill="currentColor" fillOpacity="0.6" />
              <circle cx="166" cy="34" r="14" fill="#fbbf24" fillOpacity="0.85" />
            </svg>
          </div>
        </div>
      </section>

      {/* Category Tabs + Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 flex flex-wrap gap-2.5 items-center shadow-sm">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold">
          {(
            [
              { id: "all", label: "All" },
              { id: "flat", label: "🏢 Flats" },
              { id: "pg", label: "🛏️ PGs" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-3 py-1.5 rounded-lg transition ${
                category === tab.id
                  ? "bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-sm"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={areaQuery}
          onChange={(e) => setAreaQuery(e.target.value)}
          placeholder="Search area (e.g. Wakad, Koregaon Park)..."
          className="border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium min-w-[190px] flex-1 sm:flex-initial focus:outline-none focus:ring-2 focus:ring-teal-500"
        />
        <select
          value={gender}
          onChange={(e) => setGender(e.target.value)}
          className="border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <option value="all">Any Gender</option>
          <option value="male">Male Only</option>
          <option value="female">Female Only</option>
        </select>
        <select
          value={maxRent}
          onChange={(e) => setMaxRent(Number(e.target.value))}
          className="border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <option value={40000}>Any Rent</option>
          <option value={12000}>Up to ₹12,000</option>
          <option value={15000}>Up to ₹15,000</option>
          <option value={20000}>Up to ₹20,000</option>
          <option value={30000}>Up to ₹30,000</option>
        </select>
        <label className="flex items-center gap-2 text-xs md:text-sm font-medium px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition">
          <input
            type="checkbox"
            checked={noBrokerOnly}
            onChange={(e) => setNoBrokerOnly(e.target.checked)}
            className="accent-teal-600"
          />
          <span>No Broker</span>
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {supabaseConfigured
            ? "No matching listings yet. Try clearing filters or post a room!"
            : "Connect Supabase in .env.local to load live listings."}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((l) => {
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
                      {l.listing_category === "pg" && (l.pg_room_options?.length || 0) > 1 && (
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">From</span>
                      )}
                      {fmtINR(l.rent)}
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400"> / mo</span>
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

                  <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setMapListing(mapListing?.id === l.id ? null : l)}
                      className={`flex-1 text-xs font-semibold py-2 rounded-xl border transition ${
                        mapListing?.id === l.id
                          ? "border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200"
                          : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                      }`}
                    >
                      {mapListing?.id === l.id ? "Hide Map" : "📍 Map"}
                    </button>
                    <Link
                      href={`/listings/${l.id}`}
                      className="flex-1 text-center text-xs font-semibold py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:brightness-110 transition shadow-sm"
                    >
                      View Details
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
