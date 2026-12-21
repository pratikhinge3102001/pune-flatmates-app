import { HomeFeed } from "@/components/HomeFeed";
import { createClient } from "@/lib/supabase/server";
import type { Listing } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const supabaseConfigured = Boolean(supabaseUrl && supabaseKey);
  let initialListings: Listing[] = [];

  if (supabaseConfigured) {
    try {
      const supabase = await createClient();
      const { data } = await supabase
        .from("listings")
        .select("*, listing_photos(*), profiles!owner_id(full_name, verified)")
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
