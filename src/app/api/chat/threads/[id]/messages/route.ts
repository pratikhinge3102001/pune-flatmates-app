import { NextResponse } from "next/server";
import { detectChatScamWarning } from "@/lib/chat";
import { createClient } from "@/lib/supabase/server";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in to view chat messages." }, { status: 401 });
  }

  const { data: thread, error: threadErr } = await supabase
    .from("chat_threads")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (threadErr || !thread) {
    return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
  }

  if (thread.publisher_id !== user.id && thread.subscriber_id !== user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const { data: messages, error: msgErr } = await supabase
    .from("chat_messages")
    .select("id, thread_id, sender_id, body, safety_warning, created_at")
    .eq("thread_id", id)
    .order("created_at", { ascending: true })
    .limit(200);

  if (msgErr) {
    return NextResponse.json({ error: msgErr.message }, { status: 500 });
  }

  // Mark thread read for this participant
  const readCol = thread.publisher_id === user.id ? "publisher_last_read_at" : "subscriber_last_read_at";
  await supabase
    .from("chat_threads")
    .update({ [readCol]: new Date().toISOString() })
    .eq("id", id);

  return NextResponse.json({ thread, messages: messages || [] });
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in to send messages." }, { status: 401 });
  }

  const bodyJson = await req.json();
  const text = String(bodyJson?.body || "").trim();
  if (!text || text.length > 1500) {
    return NextResponse.json({ error: "Message must be between 1 and 1,500 characters." }, { status: 400 });
  }

  const { data: thread } = await supabase
    .from("chat_threads")
    .select("id, publisher_id, subscriber_id, status")
    .eq("id", id)
    .maybeSingle();

  if (!thread) {
    return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
  }
  if (thread.publisher_id !== user.id && thread.subscriber_id !== user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (thread.status !== "open") {
    return NextResponse.json({ error: "This chat is blocked or closed." }, { status: 403 });
  }

  const safetyWarning = detectChatScamWarning(text);
  const { data: msg, error: insErr } = await supabase
    .from("chat_messages")
    .insert({
      thread_id: id,
      sender_id: user.id,
      body: text,
      safety_warning: safetyWarning,
    })
    .select("id, thread_id, sender_id, body, safety_warning, created_at")
    .single();

  if (insErr || !msg) {
    return NextResponse.json({ error: insErr?.message || "Could not send message." }, { status: 500 });
  }

  const nowIso = new Date().toISOString();
  const readCol = thread.publisher_id === user.id ? "publisher_last_read_at" : "subscriber_last_read_at";
  await supabase
    .from("chat_threads")
    .update({
      last_message_preview: text.slice(0, 120),
      last_message_at: nowIso,
      [readCol]: nowIso,
    })
    .eq("id", id);

  return NextResponse.json({ ok: true, message: msg });
}
