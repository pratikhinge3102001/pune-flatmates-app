import { NextResponse } from "next/server";
import {
  callFreeAI,
  checkAndRecordAiQuota,
  parseJsonSafely,
  truncateForAi,
} from "@/lib/ai";
import { createClient } from "@/lib/supabase/server";
import type { Listing } from "@/lib/types";

export const maxDuration = 25;

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Please sign in to use the AI Room Matcher." },
      { status: 401 }
    );
  }

  const quota = await checkAndRecordAiQuota(supabase, user.id, "smart_search");
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.error }, { status: 429 });
  }

  const body = await req.json();
  const areasRaw: string[] = Array.isArray(body?.preferredAreas)
    ? body.preferredAreas.map(String)
    : String(body?.preferredAreas || "")
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean);
  const maxBudget = Number(body?.maxBudget) || 15000;
  const gender = String(body?.gender || "any").toLowerCase();
  const roomType = String(body?.roomType || "any").toLowerCase();
  const about = truncateForAi(String(body?.about || ""));

  const { data: listingsData } = await supabase
    .from("listings")
    .select("id, title, listing_category, area_name, channel_slug, rent, deposit, room_type, gender_pref, furnishing, landmark, city, is_broker")
    .eq("status", "published")
    .order("approved_at", { ascending: false })
    .limit(200);

  const areaLower = areasRaw.map((a) => a.toLowerCase());
  const candidates = ((listingsData || []) as Partial<Listing>[])
    .filter((l) => {
      if (gender !== "any" && l.gender_pref && l.gender_pref !== "any" && l.gender_pref !== gender) {
        return false;
      }
      if (l.rent && l.rent > 0 && l.rent > maxBudget * 1.35) return false;
      return true;
    })
    .sort((a, b) => {
      const aArea = areaLower.some((x) => `${a.area_name || ""} ${a.channel_slug || ""} ${a.landmark || ""}`.toLowerCase().includes(x)) ? 1 : 0;
      const bArea = areaLower.some((x) => `${b.area_name || ""} ${b.channel_slug || ""} ${b.landmark || ""}`.toLowerCase().includes(x)) ? 1 : 0;
      return bArea - aArea;
    })
    .slice(0, 15);

  if (candidates.length === 0) {
    return NextResponse.json({
      ok: true,
      remaining: quota.remaining,
      matches: [],
      note: "No live rooms matched your current budget/gender filters yet.",
    });
  }

  const compactList = candidates.map((c) => ({
    id: c.id,
    title: c.title,
    type: c.listing_category,
    area: c.area_name || c.channel_slug,
    rent: c.rent,
    room: c.room_type,
    gender: c.gender_pref,
    broker: c.is_broker,
  }));

  const aiRes = await callFreeAI({
    jsonMode: true,
    system:
      `Rank up to 5 best matching Pune/PCMC rooms/PGs for this seeker.\n` +
      `Return STRICT JSON: { "picks": [ { "id": number, "reason": "short 1-line reason why it fits" } ] }`,
    prompt:
      `Seeker: areas=[${areasRaw.join(", ") || "Any Pune/PCMC"}], max_budget=₹${maxBudget}, gender=${gender}, room_type=${roomType}, notes="${about}"\n` +
      `Candidates: ${JSON.stringify(compactList)}`,
  });

  const parsed =
    aiRes.ok && aiRes.text
      ? parseJsonSafely<{ picks?: { id: number; reason: string }[] }>(aiRes.text)
      : null;

  const byId = new Map(candidates.map((c) => [c.id, c]));
  const matches =
    parsed?.picks && parsed.picks.length > 0
      ? parsed.picks
          .map((p) => {
            const listing = byId.get(Number(p.id));
            return listing ? { listing, reason: String(p.reason || "Good area & budget match") } : null;
          })
          .filter(Boolean)
          .slice(0, 5)
      : candidates.slice(0, 5).map((listing) => ({
          listing,
          reason: `Matches your ${areasRaw[0] || "Pune"} area & budget preference.`,
        }));

  return NextResponse.json({
    ok: true,
    remaining: quota.remaining,
    matches,
  });
}
