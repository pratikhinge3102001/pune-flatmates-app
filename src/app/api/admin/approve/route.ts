import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { broadcastListingToTelegram } from "@/lib/telegram";
import type { Listing } from "@/lib/types";

export async function POST(req: Request) {
  const { listingId } = await req.json();
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden — Admin role required" }, { status: 403 });
  }

  const { data: listing, error } = await supabase
    .from("listings")
    .update({
      status: "published",
      approved_by: user.id,
      approved_at: new Date().toISOString(),
      rejection_reason: null,
    })
    .eq("id", listingId)
    .select("*")
    .single();

  if (error || !listing) {
    return NextResponse.json({ error: error?.message || "Listing not found" }, { status: 400 });
  }

  let telegramResult = null;
  if (!listing.telegram_message_id) {
    telegramResult = await broadcastListingToTelegram(listing as Listing);
    if (telegramResult.ok && telegramResult.messageId) {
      await supabase
        .from("listings")
        .update({ telegram_message_id: telegramResult.messageId })
        .eq("id", listing.id);
    }
  }

  return NextResponse.json({ ok: true, listing, telegram: telegramResult });
}
