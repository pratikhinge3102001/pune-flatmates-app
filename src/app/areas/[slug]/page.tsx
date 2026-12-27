import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient as createAnonClient } from "@supabase/supabase-js";
import { ShareButton } from "@/components/ShareButton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { fmtListingDeposit, fmtListingRent, formatPublicAddress, genderLabel, roomLabel } from "@/lib/format";
import { getSeoArea, matchesSeoArea, SEO_AREAS } from "@/lib/seo-areas";
import {
  areaSlugToName,
  formatServicePrice,
  getServiceCategory,
  serviceModeLabel,
  type ServiceProvider,
} from "@/lib/services";
import type { Listing } from "@/lib/types";

export const revalidate = 300;

export function generateStaticParams() {
  return SEO_AREAS.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const area = getSeoArea(slug);
  if (!area) {
    return { title: "Area Not Found" };
  }

  const title = `PGs, Flats, Flatmates & Local Services in ${area.name}, ${area.city}`;
  const description = `Find verified PGs, no-broker rooms, flatmates, hospitals, pharmacies, banks, salons & daily local services in ${area.name} (${area.highlight}) on IndiaSettle.`;

  return {
    title,
    description,
    keywords: [
      `PG in ${area.name}`,
      `flatmate in ${area.name}`,
      `rooms for rent in ${area.name}`,
      `no broker flat in ${area.name}`,
      `local services in ${area.name}`,
      `${area.name} ${area.city} PG`,
      "IndiaSettle",
    ],
    alternates: { canonical: `/areas/${area.slug}` },
    openGraph: {
      title: `${title} | IndiaSettle`,
      description,
      type: "website",
      url: `/areas/${area.slug}`,
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | IndiaSettle`,
      description,
    },
  };
}

export default async function AreaLandingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const area = getSeoArea(slug);
  if (!area) notFound();

  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://indiasettle.vercel.app"
  ).replace(/\/+$/, "");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  let areaListings: Listing[] = [];
  let areaServices: ServiceProvider[] = [];

  if (supabaseUrl && supabaseKey) {
    try {
      const supabase = createAnonClient(supabaseUrl, supabaseKey);
      const [{ data: lData }, { data: sData }] = await Promise.all([
        supabase
          .from("listings")
          .select("*, profiles!owner_id(full_name, verified)")
          .eq("status", "published")
          .order("approved_at", { ascending: false })
          .limit(300),
        supabase
          .from("service_providers_public")
          .select("*")
          .eq("status", "live")
          .order("is_verified", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(400),
      ]);

      areaListings = ((lData || []) as Listing[]).filter((l) =>
        matchesSeoArea([l.area_name, l.channel_slug, l.landmark, l.address_line1, l.title], area)
      );
      areaServices = ((sData || []) as ServiceProvider[]).filter((s) =>
        matchesSeoArea(
          [...(s.areas_served || []), s.landmark, s.address_line1, s.business_name, s.description],
          area
        )
      );
    } catch {
      // Keep empty arrays on transient error
    }
  }

  const pgCount = areaListings.filter((l) => l.listing_category === "pg").length;
  const flatCount = areaListings.length - pgCount;
  const nearbyAreas = SEO_AREAS.filter((a) => a.slug !== area.slug).slice(0, 12);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
          { "@type": "ListItem", position: 2, name: "Areas", item: `${siteUrl}/areas` },
          { "@type": "ListItem", position: 3, name: area.name, item: `${siteUrl}/areas/${area.slug}` },
        ],
      },
      {
        "@type": "ItemList",
        name: `PGs, Flats & Local Services in ${area.name}, ${area.city}`,
        numberOfItems: areaListings.length + areaServices.length,
        itemListElement: [
          ...areaListings.slice(0, 15).map((l, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            name: l.title,
            url: `${siteUrl}/listings/${l.id}`,
          })),
          ...areaServices.slice(0, 15).map((s, idx) => ({
            "@type": "ListItem",
            position: Math.min(15, areaListings.length) + idx + 1,
            name: s.business_name,
            url: `${siteUrl}/services/${s.id}`,
          })),
        ],
      },
    ],
  };

  return (
    <div className="space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Breadcrumb */}
      <nav className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
        <Link href="/" className="hover:text-teal-700 dark:hover:text-teal-300">Home</Link>
        <span>/</span>
        <Link href="/areas" className="hover:text-teal-700 dark:hover:text-teal-300">Areas</Link>
        <span>/</span>
        <span className="font-semibold text-slate-800 dark:text-slate-200">{area.name}</span>
      </nav>

      {/* Area SEO Hero */}
      <section className="rounded-2xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-900 text-white p-5 md:p-6 shadow-md space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold">
              <span>📍 {area.name}, {area.city}</span>
              <span>&bull;</span>
              <span>{pgCount} PGs &middot; {flatCount} Flats &middot; {areaServices.length} Services</span>
            </div>
            <h1 className="text-xl md:text-2xl font-extrabold tracking-tight">
              PGs, Flats, Flatmates &amp; Local Services in {area.name}
            </h1>
            <p className="text-xs md:text-sm text-teal-100/85">
              Covering {area.highlight}. Verified stays, zero-brokerage options, and trusted day-to-day local services on IndiaSettle.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ShareButton
              title={`PGs, Flats & Services in ${area.name} — IndiaSettle`}
              text={`Explore ${pgCount} PGs, ${flatCount} Flats & ${areaServices.length} Local Services in ${area.name}, ${area.city} on IndiaSettle:`}
              path={`/areas/${area.slug}`}
            />
            <Link
              href="/publish"
              className="px-3.5 py-2 rounded-xl bg-white text-slate-900 font-bold text-xs hover:bg-teal-50 transition"
            >
              + Post in {area.name}
            </Link>
          </div>
        </div>
      </section>

      {/* Local PGs & Flats Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-lg font-bold">
            🏠 PGs &amp; Flats in {area.name} ({areaListings.length})
          </h2>
          <Link href="/" className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline">
            Browse all Pune &amp; PCMC stays →
          </Link>
        </div>

        {areaListings.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6 text-center space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No live PGs or flats listed in {area.name} yet.
            </p>
            <Link
              href="/publish"
              className="inline-block px-3.5 py-2 rounded-xl bg-teal-600 text-white text-xs font-semibold"
            >
              + Post a Flat or PG in {area.name}
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {areaListings.slice(0, 18).map((l) => (
              <article
                key={l.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300">
                    {l.listing_category === "pg" ? "🛏️ PG / Hostel" : `🏢 ${roomLabel(l.room_type)}`}
                  </span>
                  {l.profiles?.verified && <VerifiedBadge />}
                </div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-2">
                  {l.title}
                </h3>
                <div className="text-sm font-extrabold text-teal-700 dark:text-teal-300">
                  {fmtListingRent(l.rent, l.listing_category)}{" "}
                  <span className="text-xs font-normal text-slate-500">
                    &bull; Dep: {fmtListingDeposit(l.deposit, l.listing_category)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                  📍 {formatPublicAddress(l)} &bull; {genderLabel(l.gender_pref)}
                </p>
                <Link
                  href={`/listings/${l.id}`}
                  className="mt-auto text-center text-xs font-semibold py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:brightness-110 transition"
                >
                  View Details
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Local Services Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-lg font-bold">
            🛠️ Local Services &amp; Shops in {area.name} ({areaServices.length})
          </h2>
          <Link href="/services" className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline">
            Browse all local services →
          </Link>
        </div>

        {areaServices.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6 text-center space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No local services listed in {area.name} yet.
            </p>
            <Link
              href="/publish?type=service"
              className="inline-block px-3.5 py-2 rounded-xl bg-teal-600 text-white text-xs font-semibold"
            >
              + List a Service in {area.name}
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {areaServices.slice(0, 24).map((s) => {
              const cat = getServiceCategory(s.category);
              return (
                <article
                  key={s.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300">
                      {cat.icon} {cat.label}
                    </span>
                    {s.is_verified && <VerifiedBadge />}
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">
                    {s.business_name}
                  </h3>
                  <div className="text-xs font-bold text-teal-700 dark:text-teal-300">
                    {formatServicePrice(s.starting_price, s.pricing_unit)} &bull; {serviceModeLabel(s.service_mode)}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {s.description}
                  </p>
                  {s.areas_served?.length > 0 && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                      📍 {s.areas_served.slice(0, 2).map(areaSlugToName).join(", ")}
                    </div>
                  )}
                  <Link
                    href={`/services/${s.id}`}
                    className="mt-auto text-center text-xs font-semibold py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:brightness-110 transition"
                  >
                    View Details
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Seeker Conversion CTA */}
      <section className="rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold text-teal-900 dark:text-teal-200">
            🔍 Still looking for a room or flatmate in {area.name}?
          </h2>
          <p className="text-xs text-teal-800/85 dark:text-teal-300/80">
            Post your budget &amp; preferred move-in date once — let verified flatmates &amp; owners contact you directly.
          </p>
        </div>
        <Link
          href="/seekers"
          className="shrink-0 text-center px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition"
        >
          Post Requirement (Free) →
        </Link>
      </section>

      {/* Nearby Areas Internal SEO Links */}
      <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200">
          Explore Nearby Pune &amp; PCMC Areas
        </h2>
        <div className="flex flex-wrap gap-1.5">
          {nearbyAreas.map((a) => (
            <Link
              key={a.slug}
              href={`/areas/${a.slug}`}
              className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 transition"
            >
              📍 {a.name}
            </Link>
          ))}
          <Link
            href="/areas"
            className="px-3 py-1.5 rounded-full text-xs font-bold bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:underline"
          >
            All {SEO_AREAS.length} Areas →
          </Link>
        </div>
      </section>
    </div>
  );
}
