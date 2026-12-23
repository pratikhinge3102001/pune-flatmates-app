import { NextResponse } from "next/server";
import {
  callFreeAI,
  checkAndLogAiQuota,
  parseJsonSafely,
  stripPrivateContacts,
  truncateForAi,
} from "@/lib/ai";
import { CHANNELS } from "@/lib/constants";
import { SERVICE_CATEGORIES } from "@/lib/services";
import { createClient } from "@/lib/supabase/server";
import { parseTelegramPost } from "@/lib/telegram-parser";

export async function POST(req: Request) {
  const body = await req.json();
  const rawText = truncateForAi(String(body?.rawText || ""));
  const targetType = String(body?.targetType || "flat") as "flat" | "pg" | "service" | "seeker";

  if (rawText.length < 10) {
    return NextResponse.json(
      { error: "Paste at least 10 characters of WhatsApp/Telegram text to auto-fill." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to use AI auto-fill." }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_banned")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.is_banned) {
    return NextResponse.json({ error: "Your account is disabled." }, { status: 403 });
  }

  const quota = await checkAndLogAiQuota(
    supabase,
    user.id,
    profile?.role || "member",
    "paste_to_post"
  );
  if (!quota.allowed) {
    return NextResponse.json(
      { error: `Daily AI auto-fill limit reached (${quota.limit}/day). You can still fill the form manually.` },
      { status: 429 }
    );
  }

  const areaList = CHANNELS.map((c) => c.name).join(", ");
  const catList = SERVICE_CATEGORIES.map((c) => `${c.id} (${c.label})`).join(", ");

  if (targetType === "service") {
    const aiRes = await callFreeAI({
      jsonMode: true,
      system:
        `Extract a Pune/PCMC local service listing from WhatsApp/Telegram text into strict JSON. ` +
        `Valid category ids: ${catList}. Known Pune/PCMC areas: ${areaList}. ` +
        `Return JSON with keys: category, business_name, description (NO phone numbers/wa.me/emails), ` +
        `service_mode ("home_visit"|"shop"|"both"), areas_served (array of area names), ` +
        `starting_price (number or null), pricing_unit ("per_visit"|"per_hour"|"monthly"|"varies"), ` +
        `timings (string or ""), experience_years (number or null), languages (array of strings), ` +
        `gender_tag ("any"|"female"|"male"), address_line1 (string or ""), landmark (string or ""), ` +
        `pincode (6 digits or ""), phone (string or ""), whatsapp (string or "").`,
      prompt: rawText,
    });

    if (!aiRes.ok || !aiRes.text) {
      return NextResponse.json(
        { error: aiRes.error || "AI auto-fill unavailable. Please fill the form manually." },
        { status: 503 }
      );
    }

    const parsed = parseJsonSafely<Record<string, unknown>>(aiRes.text);
    if (!parsed) {
      return NextResponse.json(
        { error: "Could not parse structured fields from text. Please fill manually." },
        { status: 422 }
      );
    }

    const validCat = SERVICE_CATEGORIES.some((c) => c.id === parsed.category)
      ? String(parsed.category)
      : "other_service";
    const safeDesc = stripPrivateContacts(String(parsed.description || rawText));

    return NextResponse.json({
      ok: true,
      provider: aiRes.provider,
      quota: { used: quota.used, limit: quota.limit },
      data: {
        category: validCat,
        business_name: String(parsed.business_name || "").slice(0, 100),
        description: safeDesc.slice(0, 1000),
        service_mode:
          parsed.service_mode === "shop" || parsed.service_mode === "both"
            ? parsed.service_mode
            : "home_visit",
        areas_served: Array.isArray(parsed.areas_served)
          ? parsed.areas_served.map((a) => String(a).trim()).filter(Boolean)
          : [],
        starting_price:
          typeof parsed.starting_price === "number" && parsed.starting_price >= 0
            ? Math.round(parsed.starting_price)
            : null,
        pricing_unit:
          parsed.pricing_unit === "per_hour" ||
          parsed.pricing_unit === "monthly" ||
          parsed.pricing_unit === "varies"
            ? parsed.pricing_unit
            : "per_visit",
        timings: String(parsed.timings || "").slice(0, 80),
        experience_years:
          typeof parsed.experience_years === "number" && parsed.experience_years >= 0
            ? Math.round(parsed.experience_years)
            : null,
        languages: Array.isArray(parsed.languages)
          ? parsed.languages.map((l) => String(l).trim()).filter(Boolean)
          : [],
        gender_tag:
          parsed.gender_tag === "female" || parsed.gender_tag === "male"
            ? parsed.gender_tag
            : "any",
        address_line1: String(parsed.address_line1 || "").slice(0, 120),
        landmark: String(parsed.landmark || "").slice(0, 80),
        pincode: /^[0-9]{6}$/.test(String(parsed.pincode || "")) ? String(parsed.pincode) : "",
        phone: String(parsed.phone || "").slice(0, 20),
        whatsapp: String(parsed.whatsapp || parsed.phone || "").slice(0, 20),
      },
    });
  }

  // Room / PG / Seeker parsing (AI primary + deterministic fallback)
  const fallback = parseTelegramPost(rawText);
  const aiRes = await callFreeAI({
    jsonMode: true,
    system:
      `Extract a Pune/PCMC room, PG, or flatmate post from WhatsApp/Telegram text into strict JSON. ` +
      `Known Pune/PCMC areas: ${areaList}. ` +
      `Return JSON with keys: listing_category ("flat"|"pg"), title, area_name, ` +
      `room_type ("private"|"shared"|"master"|"full_flat"), gender_pref ("any"|"male"|"female"), ` +
      `furnishing ("unfurnished"|"semi_furnished"|"fully_furnished"), rent (number), deposit (number), ` +
      `vacancies (number), is_broker (boolean), pg_sharing ("single"|"double"|"triple"|"four_plus"|null), ` +
      `pg_food_included (boolean), address_line1, landmark, pincode, city ("Pune"|"PCMC"), ` +
      `phone, whatsapp, description (clean summary with NO phone numbers, wa.me links, or emails).`,
    prompt: rawText,
  });

  const parsed = aiRes.ok && aiRes.text ? parseJsonSafely<Record<string, unknown>>(aiRes.text) : null;

  const data = {
    listing_category:
      parsed?.listing_category === "pg" || parsed?.listing_category === "flat"
        ? parsed.listing_category
        : fallback.listing_category,
    title: String(parsed?.title || fallback.title).slice(0, 100),
    area_name: String(parsed?.area_name || fallback.area_name).slice(0, 60),
    room_type:
      parsed?.room_type === "private" ||
      parsed?.room_type === "shared" ||
      parsed?.room_type === "master" ||
      parsed?.room_type === "full_flat"
        ? parsed.room_type
        : fallback.room_type,
    gender_pref:
      parsed?.gender_pref === "male" || parsed?.gender_pref === "female" || parsed?.gender_pref === "any"
        ? parsed.gender_pref
        : fallback.gender_pref,
    furnishing:
      parsed?.furnishing === "unfurnished" ||
      parsed?.furnishing === "semi_furnished" ||
      parsed?.furnishing === "fully_furnished"
        ? parsed.furnishing
        : fallback.furnishing,
    rent:
      typeof parsed?.rent === "number" && parsed.rent >= 1000
        ? Math.round(parsed.rent)
        : fallback.rent,
    deposit:
      typeof parsed?.deposit === "number" && parsed.deposit >= 0
        ? Math.round(parsed.deposit)
        : fallback.deposit,
    vacancies:
      typeof parsed?.vacancies === "number" && parsed.vacancies >= 1
        ? Math.min(20, Math.round(parsed.vacancies))
        : fallback.vacancies,
    is_broker: typeof parsed?.is_broker === "boolean" ? parsed.is_broker : fallback.is_broker,
    pg_sharing:
      parsed?.pg_sharing === "single" ||
      parsed?.pg_sharing === "double" ||
      parsed?.pg_sharing === "triple" ||
      parsed?.pg_sharing === "four_plus"
        ? parsed.pg_sharing
        : fallback.pg_sharing,
    pg_food_included:
      typeof parsed?.pg_food_included === "boolean"
        ? parsed.pg_food_included
        : fallback.pg_food_included,
    address_line1: String(parsed?.address_line1 || fallback.address_line1).slice(0, 120),
    landmark: String(parsed?.landmark || fallback.landmark).slice(0, 80),
    pincode: /^[0-9]{6}$/.test(String(parsed?.pincode || ""))
      ? String(parsed?.pincode)
      : fallback.pincode,
    city: String(parsed?.city || fallback.city).slice(0, 30),
    phone: String(parsed?.phone || fallback.phone).slice(0, 20),
    whatsapp: String(parsed?.whatsapp || fallback.whatsapp).slice(0, 20),
    description: stripPrivateContacts(String(parsed?.description || fallback.description)).slice(0, 1200),
  };

  return NextResponse.json({
    ok: true,
    provider: parsed ? aiRes.provider : "regex_fallback",
    quota: { used: quota.used, limit: quota.limit },
    data,
  });
}
