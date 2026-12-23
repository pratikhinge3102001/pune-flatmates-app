import { NextResponse } from "next/server";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type"); // "room" | "service" | null

  let rooms: unknown[] = [];
  let services: unknown[] = [];

  if (!type || type === "room") {
    const { data } = await auth.supabase
      .from("listings")
      .select(
        "id, title, listing_category, area_name, channel_slug, rent, deposit, status, ai_risk_level, ai_risk_reasons, ai_checked_at, source_type, source_ref, is_unclaimed, created_at"
      )
      .eq("status", "pending_review")
      .order("created_at", { ascending: false })
      .limit(50);
    rooms = data || [];
  }

  if (!type || type === "service") {
    const { data } = await auth.supabase
      .from("service_providers")
      .select(
        "id, business_name, category, areas_served, service_mode, starting_price, pricing_unit, status, ai_risk_level, ai_risk_reasons, ai_checked_at, source_type, source_ref, is_unclaimed, created_at"
      )
      .eq("status", "pending_review")
      .order("created_at", { ascending: false })
      .limit(50);
    services = data || [];
  }

  return NextResponse.json({
    ok: true,
    rooms,
    services,
  });
}
