import { NextResponse } from "next/server";
import {
  callFreeAI,
  parseJsonSafely,
  runPreModeration,
  stripPrivateContacts,
  truncateForAi,
} from "@/lib/ai";
import { resolveChannelSlug } from "@/lib/format";
import { SERVICE_CATEGORIES } from "@/lib/services";
import { authorizeAdminRequest } from "@/lib/supabase/admin";
import { parseTelegramPost } from "@/lib/telegram-parser";

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const rawText = truncateForAi(String(body?.raw_text || ""));
  const type = body?.type === "service" ? "service" : "room";
  const sourceRef = body?.source_ref ? String(body.source_ref).trim().slice(0, 300) : null;

  if (rawText.length < 10) {
    return NextResponse.json({ error: "raw_text must be at least 10 characters." }, { status: 400 });
  }

  if (type === "service") {
    const catList = SERVICE_CATEGORIES.map((c) => `${c.id} (${c.label})`).join(", ");
    const aiRes = await callFreeAI({
      jsonMode: true,
      system:
        `Extract a Pune/PCMC local service draft into strict JSON. Valid categories: ${catList}. ` +
        `Keys: category, business_name, description (no phone/email), service_mode ("home_visit"|"shop"|"both"), ` +
        `areas_served (string[]), starting_price (number|null), pricing_unit ("per_visit"|"per_hour"|"monthly"|"varies"), ` +
        `timings (string), address_line1 (string), landmark (string), phone (string), whatsapp (string).`,
      prompt: rawText,
    });

    const parsed = aiRes.ok && aiRes.text ? parseJsonSafely<Record<string, unknown>>(aiRes.text) : null;
    const businessName = String(parsed?.business_name || rawText.split("\n")[0] || "Local Service")
      .trim()
      .slice(0, 100);
    const cleanDescription = stripPrivateContacts(String(parsed?.description || rawText));
    const areas = Array.isArray(parsed?.areas_served)
      ? parsed.areas_served.map((a) => String(a).trim()).filter(Boolean)
      : ["Pune"];
    const validCat = SERVICE_CATEGORIES.some((c) => c.id === parsed?.category)
      ? String(parsed?.category)
      : "other_service";

    // Duplicate check by business_name + first area
    const { data: dup } = await auth.supabase
      .from("service_providers")
      .select("id")
      .ilike("business_name", businessName)
      .limit(1)
      .maybeSingle();
    if (dup) {
      return NextResponse.json({ ok: true, duplicate: true, existingId: dup.id });
    }

    const mod = await runPreModeration({
      type: "service",
      title: businessName,
      description: cleanDescription,
      rent: typeof parsed?.starting_price === "number" ? parsed.starting_price : null,
    });

    const phone = String(parsed?.phone || "").trim() || null;
    const whatsapp = String(parsed?.whatsapp || parsed?.phone || "").trim() || null;

    const { data: inserted, error } = await auth.supabase
      .from("service_providers")
      .insert({
        owner_id: auth.adminUserId,
        category: validCat,
        business_name: businessName.length >= 3 ? businessName : "Local Service",
        description: cleanDescription.length >= 10 ? cleanDescription : `${cleanDescription} — Pune`,
        service_mode:
          parsed?.service_mode === "shop" || parsed?.service_mode === "both"
            ? parsed.service_mode
            : "home_visit",
        areas_served: areas.length ? areas : ["Pune"],
        starting_price:
          typeof parsed?.starting_price === "number" && parsed.starting_price >= 0
            ? Math.round(parsed.starting_price)
            : null,
        pricing_unit:
          parsed?.pricing_unit === "per_hour" ||
          parsed?.pricing_unit === "monthly" ||
          parsed?.pricing_unit === "varies"
            ? parsed.pricing_unit
            : "per_visit",
        timings: String(parsed?.timings || "").slice(0, 80) || null,
        address_line1: String(parsed?.address_line1 || "").slice(0, 120) || null,
        landmark: String(parsed?.landmark || areas[0] || "Pune").slice(0, 80),
        phone: phone || "+910000000000",
        whatsapp,
        hide_contact: true,
        status: "pending_review",
        ai_risk_level: mod.riskLevel,
        ai_risk_reasons: mod.reasons,
        ai_checked_at: new Date().toISOString(),
        source_type: "admin_import",
        source_ref: sourceRef,
        is_unclaimed: false,
      })
      .select("*")
      .single();

    if (error || !inserted) {
      return NextResponse.json({ error: error?.message || "Failed to insert draft." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, type: "service", draft: inserted });
  }

  // Room / PG draft
  const parsed = parseTelegramPost(rawText, { sourceUrl: sourceRef || undefined });
  const cleanDescription = stripPrivateContacts(parsed.description);

  // Duplicate check by title + rent + area
  const { data: dup } = await auth.supabase
    .from("listings")
    .select("id")
    .ilike("title", parsed.title)
    .eq("rent", parsed.rent)
    .limit(1)
    .maybeSingle();
  if (dup) {
    return NextResponse.json({ ok: true, duplicate: true, existingId: dup.id });
  }

  const mod = await runPreModeration({
    type: "room",
    title: parsed.title,
    description: rawText,
    rent: parsed.rent,
    isBroker: parsed.is_broker,
  });

  const phone = parsed.phone || null;
  const whatsapp = parsed.whatsapp || null;

  const { data: inserted, error } = await auth.supabase
    .from("listings")
    .insert({
      owner_id: auth.adminUserId,
      channel_slug: resolveChannelSlug(parsed.area_name || parsed.channel_slug),
      area_name: parsed.area_name,
      listing_category: parsed.listing_category,
      title: parsed.title,
      description: cleanDescription.length >= 10 ? cleanDescription : `${cleanDescription} — Pune`,
      room_type: parsed.room_type,
      gender_pref: parsed.gender_pref,
      furnishing: parsed.furnishing,
      rent: Math.max(1000, parsed.rent),
      deposit: Math.max(0, parsed.deposit),
      vacancies: Math.max(1, parsed.vacancies),
      pg_sharing: parsed.pg_sharing,
      pg_occupant: parsed.pg_occupant,
      pg_food_included: parsed.pg_food_included,
      pg_meals: parsed.pg_meals,
      pg_services: parsed.pg_services,
      pg_rules: parsed.pg_rules,
      pg_gate_closing: parsed.pg_gate_closing,
      pg_room_options: parsed.pg_room_options || [],
      is_broker: parsed.is_broker,
      hide_contact: true,
      address_line1: parsed.address_line1 || parsed.area_name || "Pune",
      landmark: parsed.landmark || parsed.area_name || "Pune",
      pincode: /^[0-9]{6}$/.test(parsed.pincode) ? parsed.pincode : "411057",
      city: parsed.city || "Pune",
      state: "Maharashtra",
      country: "India",
      phone,
      whatsapp,
      email: !phone && !whatsapp ? "admin@indiasettle.local" : null,
      status: "pending_review",
      ai_risk_level: mod.riskLevel,
      ai_risk_reasons: mod.reasons,
      ai_checked_at: new Date().toISOString(),
      source_type: "admin_import",
      source_ref: sourceRef,
      is_unclaimed: false,
    })
    .select("*")
    .single();

  if (error || !inserted) {
    return NextResponse.json({ error: error?.message || "Failed to insert room draft." }, { status: 400 });
  }

  return NextResponse.json({ ok: true, type: "room", draft: inserted });
}
