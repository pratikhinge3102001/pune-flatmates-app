import type { Metadata } from "next";
import Link from "next/link";
import { SEO_AREAS } from "@/lib/seo-areas";

export const metadata: Metadata = {
  title: "Pune & PCMC Areas — Flats, PGs, Flatmates & Local Services by Locality",
  description:
    "Explore verified PGs, flats, flatmates, hospitals, banks, salons, and daily local services across 22 top Pune & PCMC areas including Hinjewadi, Kharadi, Wakad, Baner, and Viman Nagar.",
  alternates: { canonical: "/areas" },
};

export default function AreasIndexPage() {
  const puneAreas = SEO_AREAS.filter((a) => a.city === "Pune");
  const pcmcAreas = SEO_AREAS.filter((a) => a.city === "PCMC");

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-900 text-white p-5 md:p-6 shadow-md space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-teal-300">
          Pune &amp; PCMC Locality Directory
        </div>
        <h1 className="text-xl md:text-2xl font-extrabold">
          Explore Flats, PGs &amp; Local Services by Area
        </h1>
        <p className="text-xs md:text-sm text-teal-100/85 max-w-2xl">
          Pick a Pune or PCMC locality to browse verified PGs, no-broker rooms, flatmates, and essential local services (hospitals, pharmacies, banks, salons, plumbers &amp; more).
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">Pune Localities ({puneAreas.length})</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {puneAreas.map((area) => (
            <Link
              key={area.slug}
              href={`/areas/${area.slug}`}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 hover:border-teal-500 hover:shadow-md transition space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  📍 {area.name}
                </h3>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
                  Pune
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                {area.highlight}
              </p>
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">PCMC Localities ({pcmcAreas.length})</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {pcmcAreas.map((area) => (
            <Link
              key={area.slug}
              href={`/areas/${area.slug}`}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 hover:border-teal-500 hover:shadow-md transition space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  📍 {area.name}
                </h3>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
                  PCMC
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                {area.highlight}
              </p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
