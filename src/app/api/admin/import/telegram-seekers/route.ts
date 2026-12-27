import { NextResponse } from "next/server";
import { SEO_AREAS } from "@/lib/seo-areas";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

export const maxDuration = 60;

export interface TelegramSeekerLead {
  postId: string;
  channel: string;
  sourceUrl: string;
  areaName: string;
  areaSlug: string | null;
  budget: string | null;
  gender: string | null;
  snippet: string;
  suggestedReply: string;
}

const SEEKER_INTENT_RE =
  /\b(looking\s+for|searching\s+for|need\s+(?:a\s+)?(?:room|pg|flat|flatmate|hostel|1bhk|2bhk|1rk)|want\s+(?:a\s+)?(?:room|pg|flat|1bhk|2bhk)|required\s+(?:room|pg|flat|flatmate)|any\s+(?:vacancy|lead|pg|room)|shifting\s+to\s+pune|moving\s+to\s+pune|my\s+budget)\b/i;

function decodeHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function extractChannelUsername(input: string): string | null {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/t\.me\/(?:s\/)?([a-zA-Z0-9_]{3,64})/i);
  if (urlMatch) return urlMatch[1];
  const handle = trimmed.replace(/^@/, "");
  if (/^[a-zA-Z0-9_]{3,64}$/.test(handle)) return handle;
  return null;
}

function detectArea(text: string): { name: string; slug: string | null } {
  const lower = text.toLowerCase();
  for (const area of SEO_AREAS) {
    if (area.matchTerms.some((t) => lower.includes(t))) {
      return { name: area.name, slug: area.slug };
    }
  }
  return { name: "Pune / PCMC", slug: null };
}

function detectBudget(text: string): string | null {
  const m = text.match(/(?:budget|rent|under|upto|up to|max)\s*[:\-₹rs.\s]*([0-9]{1,2}(?:\.[0-9])?\s*k|[0-9]{4,5})/i);
  if (m) return `₹${m[1].toUpperCase()}`;
  const k = text.match(/\b([5-9]|1[0-9]|2[0-5])\s*k\b/i);
  return k ? `₹${k[1]}K` : null;
}

function detectGender(text: string): string | null {
  const lower = text.toLowerCase();
  if (/\b(female|girl|girls|woman|women|ladies)\b/.test(lower)) return "Female";
  if (/\b(male|boy|boys|guy|man|gents)\b/.test(lower)) return "Male";
  return null;
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const rawInputList: string[] = Array.isArray(body?.channels)
    ? body.channels.map(String)
    : String(body?.channel || "")
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const usernames = Array.from(
    new Set(rawInputList.map(extractChannelUsername).filter((u): u is string => Boolean(u)))
  ).slice(0, 10);

  const perChannelLimit = Math.min(40, Math.max(5, Number(body?.limit) || 25));

  if (usernames.length === 0) {
    return NextResponse.json(
      { error: "Enter at least one public Telegram channel username or URL." },
      { status: 400 }
    );
  }

  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://indiasettle.vercel.app"
  ).replace(/\/+$/, "");

  const leads: TelegramSeekerLead[] = [];
  const errors: string[] = [];

  await Promise.all(
    usernames.map(async (username) => {
      try {
        const res = await fetch(`https://t.me/s/${username}`, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; IndiaSettleImporter/1.0)" },
          cache: "no-store",
        });
        if (!res.ok) {
          errors.push(`@${username}: HTTP ${res.status}`);
          return;
        }
        const html = await res.text();
        const blocks = html.split('data-post="').slice(1).reverse().slice(0, perChannelLimit);

        for (const block of blocks) {
          const postId = block.split('"')[0];
          const textMatch = block.match(
            /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i
          );
          if (!textMatch) continue;
          const cleanText = decodeHtml(textMatch[1]);
          if (cleanText.length < 20 || !SEEKER_INTENT_RE.test(cleanText)) continue;

          const area = detectArea(cleanText);
          const budget = detectBudget(cleanText);
          const gender = detectGender(cleanText);
          const targetLink = area.slug ? `${siteUrl}/areas/${area.slug}` : siteUrl;
          const suggestedReply =
            `Hey! Check out verified PGs, rooms & local services in ${area.name} (free, no broker) here: ${targetLink}\n` +
            `You can also post your room requirement for free at ${siteUrl}/seekers so flatmates & owners can reach out directly!`;

          leads.push({
            postId,
            channel: username,
            sourceUrl: `https://t.me/${postId}`,
            areaName: area.name,
            areaSlug: area.slug,
            budget,
            gender,
            snippet: cleanText.slice(0, 260),
            suggestedReply,
          });
        }
      } catch {
        errors.push(`@${username}: network error`);
      }
    })
  );

  return NextResponse.json({
    ok: true,
    channels: usernames,
    count: leads.length,
    leads: leads.slice(0, 40),
    ...(errors.length > 0 ? { errors } : {}),
  });
}
