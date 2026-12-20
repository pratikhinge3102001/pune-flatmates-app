import { CHANNELS } from "./constants";
import type { FurnishingType, GenderPref, RoomType } from "./types";

export interface ParsedTelegramDraft {
  sourceId?: string;
  sourceUrl?: string;
  title: string;
  channel_slug: string;
  room_type: RoomType;
  gender_pref: GenderPref;
  furnishing: FurnishingType;
  rent: number;
  deposit: number;
  vacancies: number;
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

function detectChannelSlug(lower: string): string {
  // Check longer/more specific names first (e.g. hinjewadi ph 2 before hinjewadi)
  const ordered = [...CHANNELS].sort((a, b) => b.name.length - a.name.length);
  for (const c of ordered) {
    const slugWords = c.slug.replace(/-/g, " ");
    if (
      lower.includes(c.name.toLowerCase()) ||
      lower.includes(c.slug) ||
      lower.includes(slugWords)
    ) {
      return c.slug;
    }
  }
  if (lower.includes("hinjewadi") || lower.includes("hinjawadi")) return "hinjewadi-ph-1";
  if (lower.includes("magarpatta") || lower.includes("hadapsar")) return "magarpatta-city";
  if (lower.includes("viman")) return "viman-nagar";
  if (lower.includes("saudagar")) return "pimple-saudagar";
  if (lower.includes("nilakh")) return "pimple-nilakh";
  return "wakad";
}

export function parseTelegramPost(
  rawText: string,
  opts?: { sourceId?: string; sourceUrl?: string }
): ParsedTelegramDraft {
  const text = rawText.replace(/\r/g, "").trim();
  const lower = text.toLowerCase();

  const channel_slug = detectChannelSlug(lower);
  const channelObj = CHANNELS.find((c) => c.slug === channel_slug);
  const areaName = channelObj?.name || "Pune";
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

  // Room type
  let room_type: RoomType = "private";
  if (/master\s*bed/i.test(lower)) room_type = "master";
  else if (/\b(?:shared|sharing|twin|double\s*sharing|triple)\b/i.test(lower)) room_type = "shared";
  else if (/\b(?:full\s*flat|entire\s*flat)\b/i.test(lower)) room_type = "full_flat";

  // Gender preference
  let gender_pref: GenderPref = "any";
  if (/\b(?:female|girls?|ladies|women)\s*(?:only|flatmate|required|needed|preferred)?\b/i.test(lower) && !/\bmale\b/i.test(lower)) {
    gender_pref = "female";
  } else if (/\b(?:male|boys?|gents|men)\s*(?:only|flatmate|required|needed|preferred)?\b/i.test(lower)) {
    gender_pref = "male";
  }

  // Furnishing
  let furnishing: FurnishingType = "semi_furnished";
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

  // Landmark
  const landmarkMatch = text.match(/(?:near|opp\.?|opposite|landmark)\s+([^\n,.;]{3,50})/i);
  const landmark = landmarkMatch ? landmarkMatch[1].trim() : areaName;

  // Title: first non-empty line trimmed, or fallback
  const firstLine = text
    .split("\n")
    .map((l) => l.replace(/^[^a-zA-Z0-9#]+/, "").trim())
    .find((l) => l.length >= 5);
  const title = (firstLine || `${areaName} ${room_type.replace("_", " ")} room`).slice(0, 100);

  const description = opts?.sourceUrl
    ? `${text}\n\n[Imported from Telegram: ${opts.sourceUrl}]`
    : text;

  return {
    sourceId: opts?.sourceId,
    sourceUrl: opts?.sourceUrl,
    title: title.length >= 5 ? title : `Room in ${areaName}`,
    channel_slug,
    room_type,
    gender_pref,
    furnishing,
    rent,
    deposit,
    vacancies,
    is_broker,
    address_line1: `${areaName} (Imported from Telegram)`,
    landmark,
    pincode,
    city,
    phone,
    whatsapp: phone,
    description: description.length >= 10 ? description : `${description} — ${areaName}`,
  };
}
