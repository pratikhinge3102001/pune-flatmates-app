import { createClient } from "@supabase/supabase-js";
import { HomeFeed } from "@/components/HomeFeed";
import type { Listing } from "@/lib/types";

export const revalidate = 60;

export default async function HomePage() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const supabaseConfigured = Boolean(supabaseUrl && supabaseKey);
  let initialListings: Listing[] = [];

  if (supabaseUrl && supabaseKey) {
    try {
      const supabase = createClient(supabaseUrl, supabaseKey);
      const { data } = await supabase
        .from("listings")
        .select("*, listing_photos(*)")
        .eq("status", "published")
        .order("approved_at", { ascending: false });
      if (data) {
        initialListings = data as Listing[];
      }
    } catch {
      initialListings = [];
    }
  }

  return (
    <HomeFeed
      initialListings={initialListings}
      supabaseConfigured={supabaseConfigured}
    />
  );
}
