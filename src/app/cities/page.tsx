import type { Metadata } from "next";
import Link from "next/link";
import { INDIA_CITIES } from "@/lib/india-cities";

export const metadata: Metadata = {
  title: "All-India Cities — Flats, PGs & Local Services",
  description:
    "Browse verified zero-brokerage flats, shared rooms, PGs, and trusted local services (cooks, maids, tiffins, plumbers, movers) across Pune, Bengaluru, Mumbai, Hyderabad, Delhi NCR, Chennai, Kolkata, Ahmedabad, Jaipur & All India.",
  alternates: { canonical: "/cities" },
};

export default function CitiesDirectoryPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-900 text-white p-5 sm:p-6 shadow-md space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
          🇮🇳 All-India Directory
        </div>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
          Flats, PGs &amp; Local Services Across India
        </h1>
        <p className="text-xs sm:text-sm text-teal-100/85 max-w-2xl">
          Pick any Indian city to browse zero-brokerage rooms, PGs, flatmates, and essential local services — or post a listing from any city or town in India for free.
        </p>
      </section>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {INDIA_CITIES.map((city) => (
          <Link
            key={city.slug}
            href={`/cities/${city.slug}`}
            className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500 p-4 shadow-sm transition space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-extrabold text-base text-slate-900 dark:text-white group-hover:text-teal-700 dark:group-hover:text-teal-300 transition">
                📍 {city.shortLabel}
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {city.state}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{city.tagline}</p>
            <div className="flex flex-wrap gap-1 pt-1">
              {city.popularAreas.slice(0, 4).map((a) => (
                <span
                  key={a}
                  className="text-[10.5px] px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-medium"
                >
                  {a}
                </span>
              ))}
            </div>
          </Link>
        ))}
      </div>

      <section className="rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-teal-900 dark:text-teal-200">
            Living in another Indian city?
          </h2>
          <p className="text-xs text-teal-800/85 dark:text-teal-300/80">
            IndiaSettle supports every city &amp; town in India — list your flat, PG, or local service in 30 seconds!
          </p>
        </div>
        <Link
          href="/publish"
          className="shrink-0 text-center px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition"
        >
          + Post Free Listing →
        </Link>
      </section>
    </div>
  );
}
