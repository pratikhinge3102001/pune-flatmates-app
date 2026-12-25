import type { Metadata } from "next";
import { JobsFeed } from "@/components/JobsFeed";
import { createClient } from "@/lib/supabase/server";
import type { JobListing } from "@/lib/jobs";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pune & PCMC Jobs — IT, Freshers, Remote, Engineering & Local Openings",
  description:
    "Browse Pune & PCMC jobs across Hinjewadi, Kharadi, Magarpatta, Wakad, Baner, and Remote with free AI Resume-to-Jobs matching, AI cover notes & interview prep.",
  alternates: { canonical: "/jobs" },
};

export default async function JobsPage() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const supabaseConfigured = Boolean(supabaseUrl && supabaseKey);
  let initialJobs: JobListing[] = [];

  if (supabaseConfigured) {
    try {
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("jobs")
        .select("*")
        .eq("status", "live")
        .order("is_verified", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(500);
      if (!error && data) {
        initialJobs = data as JobListing[];
      } else {
        const { createClient: createAnonClient } = await import("@supabase/supabase-js");
        const anon = createAnonClient(supabaseUrl!, supabaseKey!);
        const { data: anonData } = await anon
          .from("jobs")
          .select("*")
          .eq("status", "live")
          .order("is_verified", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(500);
        if (anonData) initialJobs = anonData as JobListing[];
      }
    } catch {
      initialJobs = [];
    }
  }

  return <JobsFeed initialJobs={initialJobs} supabaseConfigured={supabaseConfigured} />;
}
