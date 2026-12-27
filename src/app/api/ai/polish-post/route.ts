import { NextResponse } from "next/server";
import {
  callFreeAI,
  checkAndRecordAiQuota,
  parseJsonSafely,
  stripPrivateContacts,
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
      { error: "Please sign in to use the AI Post Polisher." },
      { status: 401 }
    );
  }

  const quota = await checkAndRecordAiQuota(supabase, user.id, "paste_to_post");
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.error }, { status: 429 });
  }

  const body = await req.json();
  const targetType = body?.targetType === "service" ? "service" : "room";
  const title = truncateForAi(String(body?.title || ""));
  const description = truncateForAi(String(body?.description || ""));
  const area = truncateForAi(String(body?.area || "Pune"));
  const category = truncateForAi(String(body?.category || ""));

  if (title.length < 3 && description.length < 8) {
    return NextResponse.json(
      { error: "Enter a short title or rough notes first so AI can polish it." },
      { status: 400 }
    );
  }

  const aiRes = await callFreeAI({
    jsonMode: true,
    system:
      `You are an editor for IndiaSettle (Pune & PCMC rooms, PGs & local services).\n` +
      `Rewrite the user's rough title and description into a clean, trustworthy, well-structured, SEO-friendly post.\n` +
      `NEVER include phone numbers, WhatsApp links, or email addresses in the output.\n` +
      `Return STRICT JSON: { "title": "clear title (max 85 chars)", "description": "clean 2-4 sentence description (max 450 chars)" }`,
    prompt:
      `Type: ${targetType}\nArea: ${area}\nCategory: ${category}\nDraft Title: ${title}\nDraft Description: ${description}`,
  });

  if (!aiRes.ok || !aiRes.text) {
    return NextResponse.json(
      { error: aiRes.error || "AI Post Polisher is temporarily unavailable." },
      { status: 503 }
    );
  }

  const parsed = parseJsonSafely<{ title?: string; description?: string }>(aiRes.text);
  if (!parsed?.description) {
    return NextResponse.json({ error: "Could not parse polished text." }, { status: 502 });
  }

  return NextResponse.json({
    ok: true,
    remaining: quota.remaining,
    title: stripPrivateContacts(String(parsed.title || title)).slice(0, 100),
    description: stripPrivateContacts(String(parsed.description)).slice(0, 600),
  });
}
