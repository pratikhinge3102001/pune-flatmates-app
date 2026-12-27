import { NextResponse } from "next/server";
import {
  callFreeAI,
  checkAndRecordAiQuota,
  truncateForAi,
} from "@/lib/ai";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 20;

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Please sign in to use the AI Intro Writer." },
      { status: 401 }
    );
  }

  const quota = await checkAndRecordAiQuota(supabase, user.id, "paste_to_post");
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.error }, { status: 429 });
  }

  const body = await req.json();
  const targetType = body?.targetType === "service" ? "service" : "listing";
  const title = truncateForAi(String(body?.title || ""));
  const area = truncateForAi(String(body?.area || "Pune"));
  const category = truncateForAi(String(body?.category || ""));
  const userNote = truncateForAi(String(body?.userNote || ""));

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();

  const firstName = profile?.full_name?.split(" ")[0] || "there";

  const aiRes = await callFreeAI({
    jsonMode: false,
    system:
      `Write a polite, concise, natural 2-3 sentence inquiry message (under 260 characters) for IndiaSettle.\n` +
      `Do NOT include placeholders like [Your Phone] or brackets. Return ONLY the plain message text.`,
    prompt:
      targetType === "service"
        ? `User (${firstName}) wants to contact a local service on IndiaSettle.\nService: ${title} (${category}) in ${area}.\nExtra note: ${userNote || "Ask about availability, charges, and earliest slot."}`
        : `User (${firstName}) wants to request contact for a room/flat on IndiaSettle.\nListing: ${title} in ${area}.\nExtra note: ${userNote || "Interested in visiting this week; ask about move-in date and total monthly expenses."}`,
  });

  if (!aiRes.ok || !aiRes.text) {
    return NextResponse.json(
      { error: aiRes.error || "AI Intro Writer is temporarily unavailable." },
      { status: 503 }
    );
  }

  return NextResponse.json({
    ok: true,
    remaining: quota.remaining,
    message: aiRes.text.trim().replace(/^["']|["']$/g, ""),
  });
}
