import { NextResponse } from "next/server";
import {
  callFreeAI,
  checkAndRecordAiQuota,
  parseJsonSafely,
  truncateForAi,
} from "@/lib/ai";
import { SERVICE_CATEGORIES } from "@/lib/services";
import { createClient } from "@/lib/supabase/server";
import type { Listing } from "@/lib/types";
import type { ServiceProvider } from "@/lib/services";

export const maxDuration = 30;

interface SettlePlanJson {
  summary?: string;
  recommended_areas?: string[];
  stay_type?: "pg" | "flat" | "all";
  gender?: "male" | "female" | "any";
  max_budget?: number | null;
  estimated_monthly_cost?: {
    rent?: string;
    food_tiffin?: string;
    commute_misc?: string;
    total?: string;
  };
  needed_service_categories?: string[];
  tips?: string[];
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Please sign in to use the AI Pune Relocation Planner." },
      { status: 401 }
    );
  }

  const quota = await checkAndRecordAiQuota(supabase, user.id, "smart_search");
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.error }, { status: 429 });
  }

  const body = await req.json();
  const prompt = truncateForAi(String(body?.prompt || ""));
  if (prompt.length < 8) {
    return NextResponse.json(
      { error: "Tell us a bit more (e.g., workplace/college, budget, gender, PG or flat, needed services)." },
      { status: 400 }
    );
  }

  const validCats = SERVICE_CATEGORIES.map((c) => c.id).join(", ");
  const aiRes = await callFreeAI({
    jsonMode: true,
    system:
      `You are IndiaSettle's Pune & PCMC relocation advisor. Given a user's situation, return STRICT JSON:\n` +
      `{\n` +
      `  "summary": "2-sentence friendly plan tailored to Pune/PCMC",\n` +
      `  "recommended_areas": ["2 to 4 best Pune/PCMC localities near their office/college"],\n` +
      `  "stay_type": "pg" | "flat" | "all",\n` +
      `  "gender": "male" | "female" | "any",\n` +
      `  "max_budget": number | null,\n` +
      `  "estimated_monthly_cost": { "rent": "₹...", "food_tiffin": "₹...", "commute_misc": "₹...", "total": "₹..." },\n` +
      `  "needed_service_categories": [up to 4 IDs from: ${validCats}],\n` +
      `  "tips": ["3 practical Pune/PCMC settling tips (commute, deposit, no-broker safety)"]\n` +
      `}`,
    prompt,
  });

  if (!aiRes.ok || !aiRes.text) {
    return NextResponse.json(
      { error: aiRes.error || "AI planner is temporarily busy. Please try again in a moment." },
      { status: 503 }
    );
  }

  const plan = parseJsonSafely<SettlePlanJson>(aiRes.text);
  if (!plan) {
    return NextResponse.json(
      { error: "AI returned an unexpected format. Please try again." },
      { status: 502 }
    );
  }

  const areas = Array.isArray(plan.recommended_areas)
    ? plan.recommended_areas.map((a) => String(a).trim()).filter(Boolean).slice(0, 4)
    : ["Wakad", "Hinjewadi"];
  const areaLower = areas.map((a) => a.toLowerCase());
  const neededCats = Array.isArray(plan.needed_service_categories)
    ? plan.needed_service_categories.filter((c) => SERVICE_CATEGORIES.some((sc) => sc.id === c))
    : ["maid_housekeeping", "cook_home_chef", "tiffin_mess", "laundry_ironing"];

  const [{ data: listingsData }, { data: servicesData }] = await Promise.all([
    supabase
      .from("listings")
      .select("id, title, listing_category, area_name, channel_slug, rent, deposit, room_type, gender_pref, landmark, city")
      .eq("status", "published")
      .order("approved_at", { ascending: false })
      .limit(200),
    supabase
      .from("service_providers_public")
      .select("id, business_name, category, areas_served, starting_price, pricing_unit, phone, is_verified, city, landmark")
      .eq("status", "live")
      .order("is_verified", { ascending: false })
      .limit(300),
  ]);

  const maxBudget = typeof plan.max_budget === "number" && plan.max_budget > 0 ? plan.max_budget : null;
  const matchedListings = ((listingsData || []) as Partial<Listing>[])
    .filter((l) => {
      if (plan.stay_type === "pg" && l.listing_category !== "pg") return false;
      if (plan.stay_type === "flat" && l.listing_category === "pg") return false;
      if (plan.gender && plan.gender !== "any" && l.gender_pref && l.gender_pref !== "any" && l.gender_pref !== plan.gender) {
        return false;
      }
      if (maxBudget && l.rent && l.rent > 0 && l.rent > maxBudget * 1.25) return false;
      const hay = `${l.area_name || ""} ${l.channel_slug || ""} ${l.landmark || ""} ${l.title || ""}`.toLowerCase();
      return areaLower.some((a) => hay.includes(a));
    })
    .slice(0, 6);

  const matchedServices = ((servicesData || []) as Partial<ServiceProvider>[])
    .filter((s) => {
      const catMatch = neededCats.length === 0 || (s.category && neededCats.includes(s.category));
      if (!catMatch) return false;
      const hay = `${(s.areas_served || []).join(" ")} ${s.landmark || ""} ${s.city || ""}`.toLowerCase();
      return areaLower.some((a) => hay.includes(a)) || hay.includes("pune");
    })
    .sort((a, b) => {
      const aArea = areaLower.some((x) => `${(a.areas_served || []).join(" ")} ${a.landmark || ""}`.toLowerCase().includes(x)) ? 1 : 0;
      const bArea = areaLower.some((x) => `${(b.areas_served || []).join(" ")} ${b.landmark || ""}`.toLowerCase().includes(x)) ? 1 : 0;
      if (bArea !== aArea) return bArea - aArea;
      return (b.phone ? 1 : 0) - (a.phone ? 1 : 0);
    })
    .slice(0, 6);

  return NextResponse.json({
    ok: true,
    remaining: quota.remaining,
    plan: {
      summary: plan.summary || `Here is your personalized Pune settling plan around ${areas.join(", ")}.`,
      recommended_areas: areas,
      estimated_monthly_cost: plan.estimated_monthly_cost || null,
      needed_service_categories: neededCats,
      tips: Array.isArray(plan.tips) ? plan.tips.slice(0, 4) : [],
    },
    matchedListings,
    matchedServices,
  });
}
