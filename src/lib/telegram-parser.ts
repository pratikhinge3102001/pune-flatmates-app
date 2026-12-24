import { CHANNELS } from "./constants";
import { resolveChannelSlug } from "./format";
import type { FurnishingType, GenderPref, ListingCategory, PgRoomOption, RoomType } from "./types";

export interface ParsedTelegramDraft {
  sourceId?: string;
  sourceUrl?: string;
  title: string;
  listing_category: ListingCategory;
  channel_slug: string;
  area_name: string;
  room_type: RoomType;
  gender_pref: GenderPref;
  furnishing: FurnishingType;
  rent: number;
  deposit: number;
  vacancies: number;
  pg_sharing: string | null;
  pg_occupant: string | null;
  pg_food_included: boolean;
  pg_meals: string[];
  pg_services: string[];
  pg_rules: string[];
  pg_gate_closing: string | null;
  pg_room_options?: PgRoomOption[];
  is_broker: boolean;
  address_line1: string;
  landmark: string;
  pincode: string;
  city: string;
  phone: string;
  whatsapp: string;
  description: string;
}

function parseAmount(raw: string, hasK: boolean): number {
  const num = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(num) || num <= 0) return 0;
  return hasK && num < 500 ? Math.round(num * 1000) : Math.round(num);
}

export function parseTelegramPost(
  rawText: string,
  opts?: { sourceId?: string; sourceUrl?: string }
): ParsedTelegramDraft {
  const text = rawText.replace(/\r/g, "").trim();
  const lower = text.toLowerCase();

  const channel_slug = resolveChannelSlug(lower);
  const channelObj = CHANNELS.find((c) => c.slug === channel_slug);
  const explicitAreaMatch = text.match(/(?:area|locality|location)\s*[:\-–]\s*([^\n,]{3,45})/i);
  const areaName = explicitAreaMatch?.[1]?.trim() || channelObj?.name || "Pune";
  const city = channelObj?.city === "pcmc" ? "PCMC" : "Pune";

  // Rent extraction
  let rent = 12000;
  const rentMatch =
    text.match(/(?:rent|price|budget|tariff)\s*[:\-–]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d+)?)\s*(k)?/i) ||
    text.match(/₹\s*([\d,]+(?:\.\d+)?)\s*(k)?/i) ||
    text.match(/(?:rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(k)?/i);
  if (rentMatch) {
    const parsed = parseAmount(rentMatch[1], Boolean(rentMatch[2]));
    if (parsed >= 1000 && parsed <= 200000) rent = parsed;
  }

  // Deposit extraction
  let deposit = 0;
  const depMatch = text.match(
    /(?:deposit|security)\s*[:\-–]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d+)?)\s*(k)?/i
  );
  if (depMatch) {
    const parsed = parseAmount(depMatch[1], Boolean(depMatch[2]));
    if (parsed >= 0 && parsed <= 500000) deposit = parsed;
  }

  // Vacancies
  let vacancies = 1;
  const vacMatch = text.match(/(\d+)\s*(?:vacanc(?:y|ies)|spot|slot|flatmate|opening)/i);
  if (vacMatch) {
    const v = Number(vacMatch[1]);
    if (v >= 1 && v <= 20) vacancies = v;
  }

  // Detect PG / Hostel vs Flat / Room
  const isPg = /\b(?:pg|p\.g\.|paying\s*guest|hostel|co-?living|coliving|dormitory|dorm|bunk\s*bed)\b/i.test(
    lower
  );
  const listing_category: ListingCategory = isPg ? "pg" : "flat";

  // Room type
  let room_type: RoomType = "private";
  if (/master\s*bed/i.test(lower)) room_type = "master";
  else if (/\b(?:shared|sharing|twin|double\s*sharing|triple)\b/i.test(lower)) room_type = "shared";
  else if (/\b(?:full\s*flat|entire\s*flat)\b/i.test(lower)) room_type = "full_flat";

  // PG-specific fields
  let pg_sharing: string | null = null;
  let pg_occupant: string | null = null;
  let pg_food_included = false;
  const pg_meals: string[] = [];
  const pg_services: string[] = [];
  const pg_rules: string[] = [];
  let pg_gate_closing: string | null = null;

  if (isPg) {
    if (/\b(?:4\s*\+|four\s*sharing|4\s*sharing|dormitory|dorm)\b/i.test(lower)) pg_sharing = "four_plus";
    else if (/\b(?:triple|3\s*sharing)\b/i.test(lower)) pg_sharing = "triple";
    else if (/\b(?:double|twin|2\s*sharing)\b/i.test(lower)) pg_sharing = "double";
    else if (/\b(?:single|private|1\s*sharing)\b/i.test(lower)) pg_sharing = "single";
    else pg_sharing = "double";

    room_type = pg_sharing === "single" ? "private" : "shared";

    if (/\b(?:student|students|college)\b/i.test(lower) && !/\bworking\b/i.test(lower)) pg_occupant = "student";
    else if (/\b(?:working|professional|corporate|it\s*prof)\b/i.test(lower) && !/\bstudent\b/i.test(lower)) pg_occupant = "working";
    else pg_occupant = "any";

    if (
      /\b(?:food|meals?|mess|tiffin|breakfast|lunch|dinner)\b/i.test(lower) &&
      !/\bno\s*food|without\s*food\b/i.test(lower)
    ) {
      pg_food_included = true;
      if (/\bbreakfast\b/i.test(lower)) pg_meals.push("breakfast");
      if (/\blunch\b/i.test(lower)) pg_meals.push("lunch");
      if (/\bdinner\b/i.test(lower)) pg_meals.push("dinner");
      if (pg_meals.length === 0) pg_meals.push("breakfast", "dinner");
    }

    if (/wi-?fi|internet|broadband/i.test(lower)) pg_services.push("wifi");
    if (/\bac\b|air\s*condition/i.test(lower) && !/non[\s-]*ac/i.test(lower)) pg_services.push("ac");
    if (/housekeeping|cleaning|maid/i.test(lower)) pg_services.push("housekeeping");
    if (/laundry/i.test(lower)) pg_services.push("laundry");
    if (/washing\s*machine/i.test(lower)) pg_services.push("washing_machine");
    if (/fridge|refrigerator/i.test(lower)) pg_services.push("fridge");
    if (/geyser|hot\s*water/i.test(lower)) pg_services.push("geyser");
    if (/attached\s*(?:bath|washroom|toilet)/i.test(lower)) pg_services.push("attached_bath");
    if (/power\s*backup|inverter|\bdg\b/i.test(lower)) pg_services.push("power_backup");
    if (/cctv|security|guard|biometric/i.test(lower)) pg_services.push("cctv");
    if (/parking|two[\s-]*wheeler|four[\s-]*wheeler/i.test(lower)) pg_services.push("parking");
    if (/study\s*table|desk/i.test(lower)) pg_services.push("study_table");

    if (/no\s*curfew|no\s*restriction|24x7|24\s*hours/i.test(lower)) {
      pg_rules.push("no_curfew");
      pg_gate_closing = "No Curfew";
    }
    if (/visitors?\s*allowed|guests?\s*allowed/i.test(lower)) pg_rules.push("visitors_allowed");
    if (/no\s*smoking|non[\s-]*smoker/i.test(lower)) pg_rules.push("no_smoking");
    if (/no\s*(?:alcohol|drinking|drinks)/i.test(lower)) pg_rules.push("no_alcohol");
    if (/veg\s*only|pure\s*veg|vegetarian\s*only/i.test(lower)) pg_rules.push("veg_only");
  }

  // Gender preference
  let gender_pref: GenderPref = "any";
  if (/\b(?:female|girls?|ladies|women)\s*(?:only|flatmate|required|needed|preferred)?\b/i.test(lower) && !/\bmale\b/i.test(lower)) {
    gender_pref = "female";
  } else if (/\b(?:male|boys?|gents|men)\s*(?:only|flatmate|required|needed|preferred)?\b/i.test(lower)) {
    gender_pref = "male";
  }

  // Furnishing
  let furnishing: FurnishingType = isPg ? "fully_furnished" : "semi_furnished";
  if (/fully\s*furnished|full\s*furnished/i.test(lower)) furnishing = "fully_furnished";
  else if (/unfurnished|un-furnished/i.test(lower)) furnishing = "unfurnished";

  // Broker flag
  const is_broker =
    /\bbrokerage\b|\bbroker\b/i.test(lower) &&
    !/no\s*broker|no\s*brokerage|zero\s*brokerage|without\s*broker/i.test(lower);

  // Phone / WhatsApp
  const phoneMatch = text.match(/(?:\+91[\s-]?)?([6-9]\d{9})\b/);
  const phone = phoneMatch ? `+91${phoneMatch[1]}` : "";

  // Pincode
  const pinMatch = text.match(/\b(41[12]\d{3})\b/);
  const pincode = pinMatch ? pinMatch[1] : "411057";

  // Landmark (only if explicitly mentioned, never default to an unrelated area)
  const landmarkMatch =
    text.match(/(?:near|opp\.?|opposite|landmark)\s*[:\-–]?\s*([^\n,.;()]{3,60})/i) ||
    text.match(/\bin\s+([A-Z][a-zA-Z0-9\s]{2,35})/);
  const landmark = landmarkMatch ? landmarkMatch[1].trim() : "";

  // Address extraction from explicit Address/Location/Society lines or address-like lines
  const lines = text
    .split("\n")
    .map((l) => l.replace(/^[^a-zA-Z0-9#]+/, "").trim())
    .filter(Boolean);

  const explicitAddrMatch = text.match(
    /(?:address|location|society|building|complex|place|locality)\s*[:\-–]\s*([^\n]{4,120})/i
  );
  const addressKeywordLine = lines.find((l) =>
    /\b(?:society|apartment|apts|residency|heights|towers|enclave|nagar|colony|road|marg|lane|chowk|phase|sector)\b/i.test(
      l
    ) && !/^(?:rent|deposit|contact|call|whatsapp|broker)/i.test(l)
  );
  const address_line1 = (
    explicitAddrMatch?.[1]?.trim() ||
    addressKeywordLine ||
    landmark ||
    areaName
  ).slice(0, 120);

  // Strip Telegram channel links / handles from public title & description
  const cleanText = text
    .replace(/\[Imported from Telegram:[^\]]*\]/gi, "")
    .replace(/https?:\/\/(?:t\.me|telegram\.me)\/[^\s]+/gi, "")
    .replace(/\b(?:t\.me|telegram\.me)\/[^\s]+/gi, "")
    .replace(/(?:^|\s)@[a-zA-Z0-9_]{4,}/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Title: first non-empty line trimmed, or fallback
  const cleanLines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const firstLine = cleanLines.find((l) => l.length >= 5);
  const title = (firstLine || `${areaName} ${room_type.replace("_", " ")} room`).slice(0, 100);

  const description = cleanText;

  return {
    sourceId: opts?.sourceId,
    sourceUrl: opts?.sourceUrl,
    title: title.length >= 5 ? title : `${isPg ? "PG" : "Room"} in ${areaName}`,
    listing_category,
    channel_slug,
    area_name: areaName,
    room_type,
    gender_pref,
    furnishing,
    rent,
    deposit,
    vacancies,
    pg_sharing,
    pg_occupant,
    pg_food_included,
    pg_meals,
    pg_services,
    pg_rules,
    pg_gate_closing,
    pg_room_options: isPg ? [{ sharing: pg_sharing || "double", rent, deposit }] : [],
    is_broker,
    address_line1,
    landmark,
    pincode,
    city,
    phone,
    whatsapp: phone,
    description: description.length >= 10 ? description : `${description} — ${areaName}`,
  };
}
