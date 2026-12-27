import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { ShareButton } from "@/components/ShareButton";
import { fmtListingRent, genderLabel, pgSharingLabel, roomLabel } from "@/lib/format";
import { BRAND_SITE_URL, getIndiaCityBySlug, INDIA_CITIES, matchCityName } from "@/lib/india-cities";
import { formatServicePrice, getServiceCategory, type ServiceProvider } from "@/lib/services";
import type { Listing } from "@/lib/types";

export const revalidate = 300;

export function generateStaticParams() {
  return INDIA_CITIES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const city = getIndiaCityBySlug(slug);
  if (!city) return { title: "City Not Found" };

  return {
    title: `Flats, PGs, Flatmates & Local Services in ${city.shortLabel}`,
    description: `Find verified zero-brokerage flats, shared rooms, PGs, and trusted local services (cooks, maids, tiffins, plumbers, electricians, movers) in ${city.shortLabel} (${city.tagline}) on IndiaSettle.`,
    alternates: { canonical: `/cities/${city.slug}` },
  };
}

export default async function CityLandingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const city = getIndiaCityBySlug(slug);
  if (!city) notFound();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  let listings: Listing[] = [];
  let services: ServiceProvider[] = [];

  if (supabaseUrl && supabaseKey) {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const [{ data: rawListings }, { data: rawServices }] = await Promise.all([
      supabase
        .from("listings")
        .select("*")
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(400),
      supabase
        .from("service_providers_public")
        .select("*")
        .eq("status", "live")
        .order("is_verified", { ascending: false })
        .limit(400),
    ]);

    listings = ((rawListings || []) as Listing[])
      .filter((l) => matchCityName([l.city, l.area_name, l.channel_slug, l.address_line1].filter(Boolean).join(" "), city.slug))
      .slice(0, 18);

    services = ((rawServices || []) as ServiceProvider[])
      .filter((s) => matchCityName([s.city, ...(s.areas_served || []), s.address_line1, s.landmark].filter(Boolean).join(" "), city.slug))
      .slice(0, 18);
  }

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "IndiaSettle", item: BRAND_SITE_URL },
      { "@type": "ListItem", position: 2, name: "Cities", item: `${BRAND_SITE_URL}/cities` },
      { "@type": "ListItem", position: 3, name: city.shortLabel, item: `${BRAND_SITE_URL}/cities/${city.slug}` },
    ],
  };

  return (
    <div className="space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
      />

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <Link href="/cities" className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline">
          ← All Indian Cities
        </Link>
        <ShareButton
          title={`Flats, PGs & Local Services in ${city.shortLabel} | IndiaSettle`}
          text={`Find zero-brokerage Flats, PGs & trusted Local Services in ${city.shortLabel} on IndiaSettle`}
          path={`/cities/${city.slug}`}
        />
      </div>

      <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-900 text-white p-5 sm:p-6 shadow-md space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold">
          <span>🇮🇳 {city.state}</span>
          <span>&bull;</span>
          <span>{listings.length} Stays &bull; {services.length} Local Services</span>
        </div>
        <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight">
          Flats, PGs &amp; Local Services in {city.shortLabel}
        </h1>
        <p className="text-xs sm:text-sm text-teal-100/85 max-w-2xl">
          Popular localities: {city.tagline}. Zero brokerage, secure in-app chat, and direct PG &amp; local service contacts.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Link
            href="/publish"
            className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs transition"
          >
            + Post Flat / PG in {city.name}
          </Link>
          <Link
            href="/publish?type=service"
            className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white font-bold text-xs transition"
          >
            + List Service in {city.name}
          </Link>
          <Link
            href="/ai-planner"
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold text-xs transition"
          >
            🤖 AI Settle Planner
          </Link>
        </div>
      </section>

      {/* Stays in City */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-extrabold">
            🏠 Flats, Rooms &amp; PGs in {city.shortLabel}
          </h2>
          <Link href="/" className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline">
            Browse All Stays →
          </Link>
        </div>

        {listings.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Be the first to list a Flat or PG in {city.shortLabel}!
            </p>
            <p className="text-xs text-slate-500">
              Post for free with zero brokerage and connect via secure in-app chat.
            </p>
            <Link
              href="/publish"
              className="inline-block mt-1 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
            >
              + Post Listing Free
            </Link>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {listings.map((l) => (
              <Link
                key={l.id}
                href={`/listings/${l.id}`}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500 p-4 shadow-sm transition space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-extrabold text-teal-700 dark:text-teal-300">
                    {fmtListingRent(l.rent, l.listing_category)}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">
                    {l.listing_category === "pg" ? pgSharingLabel(l.pg_sharing) : roomLabel(l.room_type)}
                  </span>
                </div>
                <div className="font-bold text-sm line-clamp-1">{l.title}</div>
                <div className="text-xs text-slate-500 line-clamp-1">
                  📍 {l.area_name || l.landmark || l.city} &bull; {genderLabel(l.gender_pref)}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Services in City */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-extrabold">
            🛠️ Local Services in {city.shortLabel}
          </h2>
          <Link href="/services" className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline">
            Browse All Services →
          </Link>
        </div>

        {services.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Offer a cook, maid, tiffin, plumber, or moving service in {city.shortLabel}?
            </p>
            <Link
              href="/publish?type=service"
              className="inline-block mt-1 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
            >
              + List Your Service Free
            </Link>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {services.map((s) => {
              const cat = getServiceCategory(s.category);
              return (
                <Link
                  key={s.id}
                  href={`/services/${s.id}`}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500 p-4 shadow-sm transition space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300">
                      {cat.icon} {cat.label}
                    </span>
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {formatServicePrice(s.starting_price, s.pricing_unit)}
                    </span>
                  </div>
                  <div className="font-bold text-sm line-clamp-1">{s.business_name}</div>
                  <div className="text-xs text-slate-500 line-clamp-1">
                    📍 {s.landmark || s.city}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
