import { SCAM_WARNING } from "./constants";
import { fmtListingDeposit, fmtListingRent, formatPublicAddress, furnishLabel, genderLabel, roomLabel } from "./format";
import {
  areaSlugToName,
  formatServicePrice,
  getServiceCategory,
  SERVICE_SAFETY_WARNING,
  serviceModeLabel,
  type ServiceProvider,
} from "./services";
import type { Listing } from "./types";

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Privacy-first Telegram broadcast: NEVER includes phone, WhatsApp, email, or exact address_line1.
 */
export async function broadcastListingToTelegram(
  listing: Listing
): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHANNEL_ID;
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");

  if (!token || !chatId) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHANNEL_ID not configured in .env.local" };
  }

  const vacancyCount = listing.vacancies ?? 1;
  const localityTag = `#${listing.channel_slug.replace(/-/g, "_")}`;
  const text = [
    `${localityTag} ${listing.is_broker ? "#BrokerListed" : "#NoBroker"}`,
    `🏠 <b>${escapeHtml(listing.title)}</b>`,
    `💰 Rent: ${fmtListingRent(listing.rent, listing.listing_category)} | Deposit: ${fmtListingDeposit(listing.deposit, listing.listing_category)} | Vacancies: ${vacancyCount}`,
    `🛏 ${roomLabel(listing.room_type)} | ${genderLabel(listing.gender_pref)} | ${furnishLabel(listing.furnishing)} | From: ${listing.available_from}`,
    `📍 ${escapeHtml(formatPublicAddress(listing))}`,
    `🔒 Contact &amp; exact flat address protected — request inside web app.`,
    `⚠️ ${SCAM_WARNING}`,
  ].join("\n");

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "View Photos & Request Contact",
              url: `${siteUrl}/listings/${listing.id}`,
            },
          ],
        ],
      },
    }),
  });

  const json = await res.json();
  if (!json.ok) {
    return { ok: false, error: json.description || "Telegram API error" };
  }
  return { ok: true, messageId: json.result.message_id };
}

/**
 * Privacy-first Telegram broadcast for Local Services (separate optional channel).
 * NEVER includes phone, WhatsApp, email, or exact street address.
 * Gracefully skips if TELEGRAM_SERVICES_CHAT_ID is empty.
 */
export async function broadcastServiceToTelegram(
  service: ServiceProvider
): Promise<{ ok: boolean; skipped?: boolean; messageId?: string; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_SERVICES_CHAT_ID;
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");

  if (!chatId) {
    return { ok: true, skipped: true };
  }
  if (!token) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN not configured" };
  }

  const cat = getServiceCategory(service.category);
  const areasText =
    service.areas_served && service.areas_served.length > 0
      ? service.areas_served.map(areaSlugToName).join(", ")
      : service.city || "Pune & PCMC";
  const priceText = formatServicePrice(service.starting_price, service.pricing_unit);

  const text = [
    `${cat.icon} <b>${escapeHtml(cat.label)}</b>${service.is_verified ? " • ✅ Verified" : ""}`,
    `🏷 <b>${escapeHtml(service.business_name)}</b>`,
    `📍 Areas: ${escapeHtml(areasText)}`,
    `💰 Starting: ${escapeHtml(priceText)} | ${escapeHtml(serviceModeLabel(service.service_mode))}`,
    `🔒 Contact &amp; exact address protected — view details inside web app.`,
    `⚠️ ${SERVICE_SAFETY_WARNING}`,
  ].join("\n");

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "View Service & Request Contact",
              url: `${siteUrl}/services/${service.id}`,
            },
          ],
        ],
      },
    }),
  });

  const json = await res.json();
  if (!json.ok) {
    return { ok: false, error: json.description || "Telegram API error" };
  }
  return { ok: true, messageId: String(json.result.message_id) };
}
