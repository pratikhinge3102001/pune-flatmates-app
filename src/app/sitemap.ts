import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://pune-flatmates-app.vercel.app"
  ).replace(/\/+$/, "");

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${siteUrl}/`, lastModified: new Date(), changeFrequency: "hourly", priority: 1.0 },
    { url: `${siteUrl}/seekers`, lastModified: new Date(), changeFrequency: "daily", priority: 0.8 },
    { url: `${siteUrl}/services`, lastModified: new Date(), changeFrequency: "daily", priority: 0.85 },
    { url: `${siteUrl}/telegram`, lastModified: new Date(), changeFrequency: "daily", priority: 0.7 },
    { url: `${siteUrl}/publish`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 },
    { url: `${siteUrl}/privacy`, lastModified: new Date(), changeFrequency: "yearly", priority: 0.3 },
    { url: `${siteUrl}/terms`, lastModified: new Date(), changeFrequency: "yearly", priority: 0.3 },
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
    const [{ data }, { data: serviceData }] = await Promise.all([
      supabase
        .from("listings")
        .select("id, updated_at")
        .eq("status", "published")
        .order("approved_at", { ascending: false })
        .limit(500),
      supabase
        .from("service_providers_public")
        .select("id, updated_at")
        .eq("status", "live")
        .order("created_at", { ascending: false })
        .limit(500),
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

    return [...staticRoutes, ...listingRoutes, ...serviceRoutes];
  } catch {
    return staticRoutes;
  }
}
