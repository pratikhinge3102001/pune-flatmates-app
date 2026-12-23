import { NextResponse } from "next/server";
import { geocodeAddress } from "@/lib/geocode";
import { authorizeAdminRequest } from "@/lib/supabase/admin";
import { broadcastListingToTelegram, broadcastServiceToTelegram } from "@/lib/telegram";
import type { ServiceProvider } from "@/lib/services";
import type { Listing } from "@/lib/types";

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const id = body?.id;
  const type = body?.type === "service" ? "service" : "room";

  if (!id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }

  if (type === "service") {
    const { data: existing } = await auth.supabase
      .from("service_providers")
      .select("*")
      .eq("id", String(id))
      .single();
    if (!existing) {
      return NextResponse.json({ error: "Service draft not found." }, { status: 404 });
    }

    let lat = existing.lat as number | null;
    let lng = existing.lng as number | null;
    if ((!lat || !lng) && (existing.address_line1 || existing.landmark)) {
      const coords = await geocodeAddress(
        [existing.landmark || existing.address_line1, existing.city || "Pune", "India"]
          .filter(Boolean)
          .join(", ")
      );
      if (coords) {
        lat = coords.lat;
        lng = coords.lng;
      }
    }

    const { data: updated, error } = await auth.supabase
      .from("service_providers")
      .update({ status: "live", lat, lng, updated_at: new Date().toISOString() })
      .eq("id", String(id))
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: error?.message || "Approval failed." }, { status: 400 });
    }

    let telegram = null;
    if (!updated.telegram_message_id) {
      telegram = await broadcastServiceToTelegram(updated as ServiceProvider);
      if (telegram.ok && telegram.messageId) {
        await auth.supabase
          .from("service_providers")
          .update({ telegram_message_id: telegram.messageId })
          .eq("id", updated.id);
      }
    }

    return NextResponse.json({ ok: true, type: "service", service: updated, telegram });
  }

  // Room / PG draft approval
  const listingId = Number(id);
  const { data: listing, error } = await auth.supabase
    .from("listings")
    .update({
      status: "published",
      approved_by: auth.adminUserId,
      approved_at: new Date().toISOString(),
      rejection_reason: null,
    })
    .eq("id", listingId)
    .select("*")
    .single();

  if (error || !listing) {
    return NextResponse.json({ error: error?.message || "Room draft not found." }, { status: 404 });
  }

  let telegram = null;
  if (!listing.telegram_message_id) {
    telegram = await broadcastListingToTelegram(listing as Listing);
    if (telegram.ok && telegram.messageId) {
      await auth.supabase
        .from("listings")
        .update({ telegram_message_id: telegram.messageId })
        .eq("id", listing.id);
    }
  }

  return NextResponse.json({ ok: true, type: "room", listing, telegram });
}
