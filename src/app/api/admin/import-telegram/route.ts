import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveChannelSlug } from "@/lib/format";
import { broadcastListingToTelegram } from "@/lib/telegram";
import { parseTelegramPost, type ParsedTelegramDraft } from "@/lib/telegram-parser";
import type { Listing } from "@/lib/types";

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

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profile?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden — Admin role required" }, { status: 403 });
  }

  const body = await req.json();
  const action = body?.action as string;

  if (action === "fetch_public") {
    const username = extractChannelUsername(String(body?.channel || ""));
    if (!username) {
      return NextResponse.json(
        { error: "Enter a valid public Telegram channel (e.g. pune_flatmates or https://t.me/s/pune_flatmates)." },
        { status: 400 }
      );
    }

    const res = await fetch(`https://t.me/s/${username}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; PuneFlatmatesBot/1.0)",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Could not fetch public channel (${res.status}). Make sure it is a public Telegram channel.` },
        { status: 400 }
      );
    }

    const html = await res.text();
    const blocks = html.split('data-post="').slice(1);
    const drafts: ParsedTelegramDraft[] = [];

    for (const block of blocks) {
      const postId = block.split('"')[0];
      const textMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      if (!textMatch) continue;
      const cleanText = decodeHtml(textMatch[1]);
      if (cleanText.length < 15) continue;

      drafts.push(
        parseTelegramPost(cleanText, {
          sourceId: postId,
          sourceUrl: `https://t.me/${postId}`,
        })
      );
    }

    const newestFirst = drafts.reverse().slice(0, 15);
    return NextResponse.json({ ok: true, drafts: newestFirst });
  }

  if (action === "fetch_bot") {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      return NextResponse.json(
        { error: "TELEGRAM_BOT_TOKEN is not configured in environment variables." },
        { status: 400 }
      );
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=25`, {
      cache: "no-store",
    });
    const json = await res.json();
    if (!json.ok) {
      return NextResponse.json(
        { error: json.description || "Failed to fetch updates from Telegram Bot API." },
        { status: 400 }
      );
    }

    const drafts: ParsedTelegramDraft[] = [];
    for (const upd of json.result || []) {
      const msg = upd.channel_post || upd.message;
      const text = msg?.text || msg?.caption;
      if (!text || String(text).trim().length < 15) continue;
      const chatUsername = msg?.chat?.username;
      const sourceUrl =
        chatUsername && msg?.message_id
          ? `https://t.me/${chatUsername}/${msg.message_id}`
          : undefined;

      drafts.push(
        parseTelegramPost(String(text), {
          sourceId: String(upd.update_id),
          sourceUrl,
        })
      );
    }

    return NextResponse.json({ ok: true, drafts: drafts.reverse().slice(0, 15) });
  }

  if (action === "publish_draft") {
    const draft = body?.draft as ParsedTelegramDraft | undefined;
    const publishNow = Boolean(body?.publishNow);
    const broadcastToTg = Boolean(body?.broadcastToTelegram);

    if (!draft || !draft.title || draft.title.trim().length < 5) {
      return NextResponse.json({ error: "Listing title must be at least 5 characters." }, { status: 400 });
    }
    if (!draft.description || draft.description.trim().length < 10) {
      return NextResponse.json({ error: "Description must be at least 10 characters." }, { status: 400 });
    }

    const phone = draft.phone?.trim() || null;
    const whatsapp = draft.whatsapp?.trim() || null;
    const fallbackEmail = !phone && !whatsapp ? user.email || "admin@puneflatmates.local" : null;

    const isPg = draft.listing_category === "pg";
    const areaName = draft.area_name?.trim() || draft.city?.trim() || "Pune";
    const channelSlug = draft.area_name?.trim()
      ? resolveChannelSlug(draft.area_name)
      : draft.channel_slug || "wakad";

    const { data: inserted, error } = await supabase
      .from("listings")
      .insert({
        owner_id: user.id,
        channel_slug: channelSlug,
        area_name: areaName,
        listing_category: isPg ? "pg" : "flat",
        title: draft.title.trim(),
        description: draft.description.trim(),
        room_type: draft.room_type || (isPg ? "shared" : "private"),
        gender_pref: draft.gender_pref || "any",
        furnishing: draft.furnishing || (isPg ? "fully_furnished" : "semi_furnished"),
        rent: Math.max(1000, Number(draft.rent) || 1000),
        deposit: Math.max(0, Number(draft.deposit) || 0),
        vacancies: Math.max(1, Number(draft.vacancies) || 1),
        pg_sharing: isPg ? draft.pg_sharing || "double" : null,
        pg_occupant: isPg ? draft.pg_occupant || "any" : null,
        pg_food_included: isPg ? Boolean(draft.pg_food_included) : false,
        pg_meals: isPg && draft.pg_food_included ? draft.pg_meals || [] : [],
        pg_services: isPg ? draft.pg_services || [] : [],
        pg_rules: isPg ? draft.pg_rules || [] : [],
        pg_gate_closing: isPg ? draft.pg_gate_closing || null : null,
        pg_room_options: isPg ? draft.pg_room_options || [] : [],
        is_broker: Boolean(draft.is_broker),
        hide_contact: true,
        address_line1: draft.address_line1?.trim() || draft.landmark?.trim() || draft.city?.trim() || "Pune",
        landmark: draft.landmark?.trim() || draft.city?.trim() || "Pune",
        pincode: /^[0-9]{6}$/.test(String(draft.pincode || "")) ? draft.pincode : "411057",
        city: draft.city?.trim() || "Pune",
        state: "Maharashtra",
        country: "India",
        phone,
        whatsapp,
        email: fallbackEmail,
        status: "pending_review",
      })
      .select("*")
      .single();

    if (error || !inserted) {
      return NextResponse.json({ error: error?.message || "Failed to save listing." }, { status: 400 });
    }

    let finalListing = inserted;
    if (publishNow) {
      const { data: published, error: pubError } = await supabase
        .from("listings")
        .update({
          status: "published",
          approved_by: user.id,
          approved_at: new Date().toISOString(),
          rejection_reason: null,
        })
        .eq("id", inserted.id)
        .select("*")
        .single();

      if (pubError || !published) {
        return NextResponse.json(
          { error: pubError?.message || "Saved as pending, but failed to publish." },
          { status: 400 }
        );
      }
      finalListing = published;
    }

    let telegramResult = null;
    if (publishNow && broadcastToTg) {
      telegramResult = await broadcastListingToTelegram(finalListing as Listing);
      if (telegramResult.ok && telegramResult.messageId) {
        await supabase
          .from("listings")
          .update({ telegram_message_id: telegramResult.messageId })
          .eq("id", finalListing.id);
      }
    }

    return NextResponse.json({ ok: true, listing: finalListing, telegram: telegramResult });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
