import { NextResponse } from "next/server";
import { runPreModeration, stripPrivateContacts } from "@/lib/ai";
import { resolveChannelSlug } from "@/lib/format";
import { authorizeAdminRequest } from "@/lib/supabase/admin";
import { parseTelegramPost } from "@/lib/telegram-parser";

export const maxDuration = 60;

function splitBulkPosts(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  // 1. Explicit separator (`---` or `===` on its own line)
  if (/^\s*[-=]{3,}\s*$/m.test(normalized)) {
    return normalized
      .split(/^\s*[-=]{3,}\s*$/m)
      .map((s) => s.trim())
      .filter((s) => s.length >= 25);
  }

  // 2. WhatsApp chat export lines: `[12/24/26, 10:30 AM] Name:` or `24/12/2026, 10:30 am - Name:`
  const waPattern = /(?=(?:^|\n)(?:\[\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}[^\]]*\]|\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?:\s?[ap]m)?\s*-\s*)[^:\n]{1,60}:)/i;
  if (waPattern.test(normalized)) {
    return normalized
      .split(waPattern)
      .map((chunk) =>
        chunk
          .replace(/^(?:\[[^\]]+\]|\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?:\s?[ap]m)?\s*-\s*)[^:\n]{1,60}:\s*/i, "")
          .trim()
      )
      .filter((s) => s.length >= 25);
  }

  // 3. Fallback: split by 2+ consecutive blank lines
  const byBlanks = normalized
    .split(/\n{3,}/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);

  return byBlanks.length > 0 ? byBlanks : normalized.length >= 25 ? [normalized] : [];
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const rawText = String(body?.raw_text || "").trim();
  if (rawText.length < 25) {
    return NextResponse.json(
      { error: "Paste at least one flat/PG post (separate multiple posts with --- on a new line)." },
      { status: 400 }
    );
  }

  const chunks = splitBulkPosts(rawText).slice(0, 30);
  if (chunks.length === 0) {
    return NextResponse.json(
      { error: "Could not find any valid posts (each post must be at least 25 characters)." },
      { status: 400 }
    );
  }

  const { data: existingRows } = await auth.supabase
    .from("listings")
    .select("title, rent");

  const existingTitleRent = new Set<string>();
  for (const row of existingRows || []) {
    if (row.title && row.rent != null) {
      existingTitleRent.add(`${String(row.title).trim().toLowerCase()}|${row.rent}`);
    }
  }

  let inserted = 0;
  let skippedDuplicates = 0;
  let failed = 0;
  let firstError: string | null = null;

  for (const chunk of chunks) {
    const parsed = parseTelegramPost(chunk);
    const safeTitle = (parsed.title.trim().length < 5 ? `${parsed.title.trim()} Room` : parsed.title.trim()).slice(0, 120);
    const rentVal = Math.max(0, parsed.rent || 0);
    const titleRentKey = `${safeTitle.toLowerCase()}|${rentVal}`;

    if (existingTitleRent.has(titleRentKey)) {
      skippedDuplicates++;
      continue;
    }

    const cleanDescription = stripPrivateContacts(parsed.description);
    const mod = await runPreModeration({
      type: "room",
      title: safeTitle,
      description: chunk,
      rent: rentVal,
      isBroker: parsed.is_broker,
    });

    const phone = parsed.phone || null;
    const whatsapp = parsed.whatsapp || null;

    const { error } = await auth.supabase.from("listings").insert({
      owner_id: auth.adminUserId,
      channel_slug: resolveChannelSlug(parsed.area_name || parsed.channel_slug),
      area_name: parsed.area_name || "Pune",
      listing_category: parsed.listing_category,
      title: safeTitle,
      description: cleanDescription.length >= 10 ? cleanDescription : `${cleanDescription} — Pune`,
      room_type: parsed.room_type,
      gender_pref: parsed.gender_pref,
      furnishing: parsed.furnishing,
      rent: rentVal,
      deposit: Math.max(0, parsed.deposit || 0),
      vacancies: Math.max(1, parsed.vacancies || 1),
      pg_sharing: parsed.pg_sharing,
      pg_occupant: parsed.pg_occupant,
      pg_food_included: parsed.pg_food_included,
      pg_meals: parsed.pg_meals,
      pg_services: parsed.pg_services,
      pg_rules: parsed.pg_rules,
      pg_gate_closing: parsed.pg_gate_closing,
      pg_room_options: parsed.pg_room_options || [],
      is_broker: parsed.is_broker,
      hide_contact: parsed.listing_category !== "pg",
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
      source_ref: null,
      is_unclaimed: false,
    });

    if (!error) {
      inserted++;
      existingTitleRent.add(titleRentKey);
    } else {
      failed++;
      if (!firstError) firstError = error.message;
    }
  }

  return NextResponse.json({
    ok: true,
    source: "bulk_paste",
    fetched: chunks.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
