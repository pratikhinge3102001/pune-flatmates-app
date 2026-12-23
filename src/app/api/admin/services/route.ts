import { NextResponse } from "next/server";
import { geocodeAddress } from "@/lib/geocode";
import { createClient } from "@/lib/supabase/server";
import { broadcastServiceToTelegram } from "@/lib/telegram";
import type { ServiceProvider } from "@/lib/services";

export async function POST(req: Request) {
  const body = await req.json();
  const action = String(body?.action || "");
  const serviceId = String(body?.serviceId || "");

  if (!serviceId) {
    return NextResponse.json({ error: "serviceId is required." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profile?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden — Admin role required" }, { status: 403 });
  }

  if (action === "approve") {
    const { data: existing } = await supabase
      .from("service_providers")
      .select("*")
      .eq("id", serviceId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }

    let lat = existing.lat as number | null;
    let lng = existing.lng as number | null;
    if ((!lat || !lng) && (existing.address_line1 || existing.landmark)) {
      const geoQuery = [
        existing.landmark || existing.address_line1,
        existing.city || "Pune",
        existing.pincode || "",
        "India",
      ]
        .filter(Boolean)
        .join(", ");
      const coords = await geocodeAddress(geoQuery);
      if (coords) {
        lat = coords.lat;
        lng = coords.lng;
      }
    }

    const { data: updated, error } = await supabase
      .from("service_providers")
      .update({
        status: "live",
        lat,
        lng,
        updated_at: new Date().toISOString(),
      })
      .eq("id", serviceId)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: error?.message || "Approval failed." }, { status: 400 });
    }

    let telegram = null;
    if (!updated.telegram_message_id) {
      telegram = await broadcastServiceToTelegram(updated as ServiceProvider);
      if (telegram.ok && telegram.messageId) {
        await supabase
          .from("service_providers")
          .update({ telegram_message_id: telegram.messageId })
          .eq("id", updated.id);
      }
    }

    return NextResponse.json({ ok: true, service: updated, telegram });
  }

  if (action === "hide" || action === "reject") {
    const { data: updated, error } = await supabase
      .from("service_providers")
      .update({
        status: "hidden",
        updated_at: new Date().toISOString(),
      })
      .eq("id", serviceId)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: error?.message || "Update failed." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, service: updated });
  }

  if (action === "toggle_verify") {
    const nextVerified = Boolean(body?.isVerified);
    const { data: updated, error } = await supabase
      .from("service_providers")
      .update({
        is_verified: nextVerified,
        updated_at: new Date().toISOString(),
      })
      .eq("id", serviceId)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: error?.message || "Update failed." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, service: updated });
  }

  if (action === "delete") {
    const { error } = await supabase
      .from("service_providers")
      .delete()
      .eq("id", serviceId);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
