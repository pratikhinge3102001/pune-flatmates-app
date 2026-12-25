import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { SEO_AREAS } from "@/lib/seo-areas";

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://punesettle.vercel.app"
  ).replace(/\/+$/, "");

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${siteUrl}/`, lastModified: new Date(), changeFrequency: "hourly", priority: 1.0 },
    { url: `${siteUrl}/areas`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: `${siteUrl}/services`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: `${siteUrl}/jobs`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: `${siteUrl}/ai-planner`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.85 },
    { url: `${siteUrl}/seekers`, lastModified: new Date(), changeFrequency: "daily", priority: 0.8 },
    { url: `${siteUrl}/telegram`, lastModified: new Date(), changeFrequency: "daily", priority: 0.7 },
    { url: `${siteUrl}/publish`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 },
    { url: `${siteUrl}/privacy`, lastModified: new Date(), changeFrequency: "yearly", priority: 0.3 },
    { url: `${siteUrl}/terms`, lastModified: new Date(), changeFrequency: "yearly", priority: 0.3 },
    ...SEO_AREAS.map((area) => ({
      url: `${siteUrl}/areas/${area.slug}`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.9,
    })),
  ];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return staticRoutes;
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const [{ data }, { data: serviceData }, { data: jobsData }] = await Promise.all([
      supabase
        .from("listings")
        .select("id, updated_at")
        .eq("status", "published")
        .order("approved_at", { ascending: false })
        .limit(2000),
      supabase
        .from("service_providers_public")
        .select("id, updated_at")
        .eq("status", "live")
        .order("created_at", { ascending: false })
        .limit(2000),
      supabase
        .from("jobs")
        .select("id, updated_at")
        .eq("status", "live")
        .order("created_at", { ascending: false })
        .limit(1000),
    ]);

    const listingRoutes: MetadataRoute.Sitemap = (data || []).map((row) => ({
      url: `${siteUrl}/listings/${row.id}`,
      lastModified: row.updated_at ? new Date(row.updated_at) : new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    }));

    const serviceRoutes: MetadataRoute.Sitemap = (serviceData || []).map((row) => ({
      url: `${siteUrl}/services/${row.id}`,
      lastModified: row.updated_at ? new Date(row.updated_at) : new Date(),
      changeFrequency: "daily",
      priority: 0.85,
    }));

    const jobRoutes: MetadataRoute.Sitemap = (jobsData || []).map((row) => ({
      url: `${siteUrl}/jobs/${row.id}`,
      lastModified: row.updated_at ? new Date(row.updated_at) : new Date(),
      changeFrequency: "daily",
      priority: 0.85,
    }));

    return [...staticRoutes, ...listingRoutes, ...serviceRoutes, ...jobRoutes];
  } catch {
    return staticRoutes;
  }
}
