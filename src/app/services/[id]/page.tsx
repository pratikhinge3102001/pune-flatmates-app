import type { Metadata } from "next";
import Link from "next/link";
import { ServiceDetailView } from "@/components/ServiceDetailView";
import {
  areaSlugToName,
  formatServicePrice,
  getServiceCategory,
  type ServiceProvider,
} from "@/lib/services";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

async function fetchService(id: string): Promise<ServiceProvider | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) return null;

  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("service_providers_public")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    return (data as ServiceProvider | null) || null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const service = await fetchService(id);
  if (!service) {
    return {
      title: "Service Not Found",
      description: "Browse trusted local services across Pune & PCMC.",
    };
  }

  const cat = getServiceCategory(service.category);
  const areas = (service.areas_served || []).slice(0, 3).map(areaSlugToName).join(", ");
  const price = formatServicePrice(service.starting_price, service.pricing_unit);
  const title = `${service.business_name} — ${cat.label} in ${areas || service.city}`;
  const description = `${cat.label} (${price}) serving ${areas || service.city}. ${service.description.slice(0, 140)}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "article",
    },
  };
}

export default async function ServiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const service = await fetchService(id);

  if (!service) {
    return (
      <div className="max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h1 className="text-lg font-bold">Service not found</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          This service may be pending review, hidden, or removed.
        </p>
        <Link
          href="/services"
          className="inline-block text-xs font-semibold px-4 py-2 rounded-xl bg-teal-600 text-white"
        >
          ← Browse Local Services
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl">
      <ServiceDetailView initialService={service} />
    </div>
  );
}
