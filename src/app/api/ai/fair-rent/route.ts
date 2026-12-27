import { NextResponse } from "next/server";
import {
  callFreeAI,
  checkAndRecordAiQuota,
  parseJsonSafely,
} from "@/lib/ai";
import { fmtINR, furnishLabel, roomLabel } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 25;

interface FairRentJson {
  verdict?: "Great Deal" | "Fair Price" | "Slightly High" | "Suspiciously Low";
  estimated_range?: string;
  summary?: string;
  tips?: string[];
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Please sign in to use the AI Fair-Rent Checker." },
      { status: 401 }
    );
  }

  const quota = await checkAndRecordAiQuota(supabase, user.id, "smart_search");
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.error }, { status: 429 });
  }

  const body = await req.json();
  const listingId = Number(body?.listingId);
  if (!Number.isFinite(listingId) || listingId <= 0) {
    return NextResponse.json({ error: "Invalid listingId." }, { status: 400 });
  }

  const { data: listing } = await supabase
    .from("listings")
    .select("*")
    .eq("id", listingId)
    .maybeSingle();

  if (!listing) {
    return NextResponse.json({ error: "Listing not found." }, { status: 404 });
  }

  // Pull comparable listings in same area/channel with real rent > 0
  const { data: comps } = await supabase
    .from("listings")
    .select("rent, deposit, room_type, furnishing, listing_category")
    .eq("status", "published")
    .eq("channel_slug", listing.channel_slug)
    .gt("rent", 0)
    .limit(20);

  const validComps = (comps || []).filter((c) => c.rent > 0);
  const avgRent = validComps.length
    ? Math.round(validComps.reduce((s, c) => s + Number(c.rent), 0) / validComps.length)
    : null;

  const area = listing.area_name || listing.channel_slug;
  const rentStr = listing.rent > 0 ? `${fmtINR(listing.rent)}/mo` : "Varies / Not listed";
  const depStr = listing.deposit > 0 ? fmtINR(listing.deposit) : "Varies / 0";

  const aiRes = await callFreeAI({
    jsonMode: true,
    system:
      `You are a Pune & PCMC rental pricing analyst. Evaluate whether the given flat/PG rent & deposit are fair for the locality.\n` +
      `Return STRICT JSON:\n` +
      `{\n` +
      `  "verdict": "Great Deal" | "Fair Price" | "Slightly High" | "Suspiciously Low",\n` +
      `  "estimated_range": "e.g. ₹9,000 – ₹13,000/mo",\n` +
      `  "summary": "2 concise sentences explaining how this compares to Pune/PCMC market rates",\n` +
      `  "tips": ["2 short negotiation or verification tips"]\n` +
      `}`,
    prompt:
      `Category: ${listing.listing_category === "pg" ? "PG / Hostel" : "Flat / Room"}\n` +
      `Locality: ${area}, ${listing.city || "Pune"}\n` +
      `Title: ${listing.title}\n` +
      `Room Type: ${roomLabel(listing.room_type)} | Furnishing: ${furnishLabel(listing.furnishing)}\n` +
      `Rent: ${rentStr} | Deposit: ${depStr} | Broker: ${listing.is_broker ? "Yes" : "No"}\n` +
      (avgRent ? `IndiaSettle area average (${validComps.length} listings): ${fmtINR(avgRent)}/mo` : "No area comps yet — use current Pune/PCMC market rates."),
  });

  if (!aiRes.ok || !aiRes.text) {
    return NextResponse.json(
      { error: aiRes.error || "AI Fair-Rent check is temporarily unavailable." },
      { status: 503 }
    );
  }

  const parsed = parseJsonSafely<FairRentJson>(aiRes.text);
  if (!parsed) {
    return NextResponse.json({ error: "Could not parse AI pricing verdict." }, { status: 502 });
  }

  return NextResponse.json({
    ok: true,
    remaining: quota.remaining,
    result: {
      verdict: parsed.verdict || "Fair Price",
      estimated_range: parsed.estimated_range || "Market rate",
      summary: parsed.summary || "Rent appears within typical Pune/PCMC range for this area.",
      tips: Array.isArray(parsed.tips) ? parsed.tips.slice(0, 3) : [],
    },
  });
}
