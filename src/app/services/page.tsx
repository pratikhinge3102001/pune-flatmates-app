import type { Metadata } from "next";
import { ServicesFeed } from "@/components/ServicesFeed";
import { createClient } from "@/lib/supabase/server";
import type { ServiceProvider } from "@/lib/services";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Local Services in Pune & PCMC — Maids, Cooks, Plumbers, Electricians & More",
  description:
    "Browse admin-moderated hyperlocal day-to-day services across Pune & PCMC: maids, cooks, laundry, plumbers, electricians, AC repair, RO service, salons & tailors.",
  openGraph: {
    title: "Pune & PCMC Local Services — Trusted Daily Help & Repairs",
    description:
      "Find verified maids, cooks, plumbers, electricians, AC repair, and local shops across Wakad, Baner, Hinjewadi, Kothrud, Viman Nagar, and Kharadi.",
    type: "website",
  },
};

export default async function ServicesPage() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const supabaseConfigured = Boolean(supabaseUrl && supabaseKey);
  let initialServices: ServiceProvider[] = [];

  if (supabaseConfigured) {
    try {
      const supabase = await createClient();
      const [p1, p2] = await Promise.all([
        supabase
          .from("service_providers_public")
          .select("*")
          .eq("status", "live")
          .order("is_verified", { ascending: false })
          .order("created_at", { ascending: false })
          .range(0, 999),
        supabase
          .from("service_providers_public")
          .select("*")
          .eq("status", "live")
          .order("is_verified", { ascending: false })
          .order("created_at", { ascending: false })
          .range(1000, 1999),
      ]);

      if (!p1.error && p1.data) {
        initialServices = [
          ...(p1.data as ServiceProvider[]),
          ...((p2.data || []) as ServiceProvider[]),
        ];
      } else {
        // Fallback if SSR auth cookie JWT is expired (Server Components cannot refresh cookies)
        const { createClient: createAnonClient } = await import("@supabase/supabase-js");
        const anon = createAnonClient(supabaseUrl!, supabaseKey!);
        const [a1, a2] = await Promise.all([
          anon
            .from("service_providers_public")
            .select("*")
            .eq("status", "live")
            .order("is_verified", { ascending: false })
            .order("created_at", { ascending: false })
            .range(0, 999),
          anon
            .from("service_providers_public")
            .select("*")
            .eq("status", "live")
            .order("is_verified", { ascending: false })
            .order("created_at", { ascending: false })
            .range(1000, 1999),
        ]);
        initialServices = [
          ...((a1.data || []) as ServiceProvider[]),
          ...((a2.data || []) as ServiceProvider[]),
        ];
      }
    } catch {
      initialServices = [];
    }
  }

  return (
    <ServicesFeed
      initialServices={initialServices}
      supabaseConfigured={supabaseConfigured}
    />
  );
}
