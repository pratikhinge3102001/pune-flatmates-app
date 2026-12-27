import { NextResponse } from "next/server";
import { checkAndLogAiQuota, runPreModeration } from "@/lib/ai";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  const body = await req.json();
  const type = body?.type === "service" ? "service" : "room";
  const id = body?.id;

  if (!id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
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
    .maybeSingle();
  const isAdmin = profile?.role === "admin";

  const quota = await checkAndLogAiQuota(
    supabase,
    user.id,
    profile?.role || "member",
    "moderation"
  );
  if (!quota.allowed) {
    return NextResponse.json(
      { error: `Daily AI moderation limit reached (${quota.limit}/day).` },
      { status: 429 }
    );
  }

  if (type === "service") {
    const { data: svc } = await supabase
      .from("service_providers")
      .select("id, owner_id, business_name, description, starting_price")
      .eq("id", String(id))
      .maybeSingle();

    if (!svc) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }
    if (!isAdmin && svc.owner_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const result = await runPreModeration({
      type: "service",
      title: svc.business_name,
      description: svc.description,
      rent: svc.starting_price,
    });

    const checkedAt = new Date().toISOString();
    await supabase
      .from("service_providers")
      .update({
        ai_risk_level: result.riskLevel,
        ai_risk_reasons: result.reasons,
        ai_checked_at: checkedAt,
      })
      .eq("id", svc.id);

    return NextResponse.json({
      ok: true,
      ai_risk_level: result.riskLevel,
      ai_risk_reasons: result.reasons,
      ai_checked_at: checkedAt,
    });
  }

  // Room / PG listing
  const listingId = Number(id);
  const { data: listing } = await supabase
    .from("listings")
    .select("id, owner_id, title, description, rent, is_broker")
    .eq("id", listingId)
    .maybeSingle();

  if (!listing) {
    return NextResponse.json({ error: "Listing not found." }, { status: 404 });
  }
  if (!isAdmin && listing.owner_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await runPreModeration({
    type: "room",
    title: listing.title,
    description: listing.description,
    rent: listing.rent,
    isBroker: listing.is_broker,
  });

  const checkedAt = new Date().toISOString();
  await supabase
    .from("listings")
    .update({
      ai_risk_level: result.riskLevel,
      ai_risk_reasons: result.reasons,
      ai_checked_at: checkedAt,
    })
    .eq("id", listing.id);

  return NextResponse.json({
    ok: true,
    ai_risk_level: result.riskLevel,
    ai_risk_reasons: result.reasons,
    ai_checked_at: checkedAt,
  });
}
