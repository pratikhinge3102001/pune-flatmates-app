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

  const clearedAt =
    thread.publisher_id === user.id
      ? (thread.publisher_cleared_at as string | null)
      : (thread.subscriber_cleared_at as string | null);

  let msgQuery = supabase
    .from("chat_messages")
    .select("id, thread_id, sender_id, body, media_url, media_type, deleted_for_everyone, deleted_for_user_ids, safety_warning, created_at")
    .eq("thread_id", id)
    .order("created_at", { ascending: true })
    .limit(200);

  if (clearedAt) {
    msgQuery = msgQuery.gt("created_at", clearedAt);
  }

  const { data: rawMessages, error: msgErr } = await msgQuery;

  if (msgErr) {
    return NextResponse.json({ error: msgErr.message }, { status: 500 });
  }

  const messages = (rawMessages || [])
    .filter((m) => {
      const hiddenFor = Array.isArray(m.deleted_for_user_ids) ? (m.deleted_for_user_ids as string[]) : [];
      return !hiddenFor.includes(user.id);
    })
    .map((m) => ({
      id: m.id,
      thread_id: m.thread_id,
      sender_id: m.sender_id,
      body: m.deleted_for_everyone ? "" : m.body,
      media_url: m.deleted_for_everyone ? null : m.media_url,
      media_type: m.deleted_for_everyone ? null : m.media_type,
      deleted_for_everyone: Boolean(m.deleted_for_everyone),
      safety_warning: m.deleted_for_everyone ? null : m.safety_warning,
      created_at: m.created_at,
    }));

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
  const rawMediaUrl = typeof bodyJson?.media_url === "string" ? bodyJson.media_url.trim() : "";
  const rawMediaType = bodyJson?.media_type === "image" || bodyJson?.media_type === "video" ? bodyJson.media_type : null;
  const hasMedia = Boolean(rawMediaUrl && rawMediaType);

  if ((!text && !hasMedia) || text.length > 1500) {
    return NextResponse.json(
      { error: "Enter a message (up to 1,500 characters) or attach a flat photo/video." },
      { status: 400 }
    );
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

  // Strictly enforce publisher-only media sending
  if (hasMedia) {
    if (thread.publisher_id !== user.id) {
      return NextResponse.json(
        { error: "Only the flat publisher can send photos or videos in chat." },
        { status: 403 }
      );
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "") || "";
    const expectedPrefix = `${supabaseUrl}/storage/v1/object/public/chat-media/${thread.id}/`;
    if (!supabaseUrl || !rawMediaUrl.startsWith(expectedPrefix)) {
      return NextResponse.json({ error: "Invalid media attachment URL." }, { status: 400 });
    }
  }

  // Per-minute anti-spam rate limit (max 20 messages per 60s per user in a thread)
  const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const { count: recentCount } = await supabase
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("thread_id", id)
    .eq("sender_id", user.id)
    .gte("created_at", oneMinuteAgo);

  if ((recentCount || 0) >= 20) {
    return NextResponse.json(
      { error: "You are sending messages too quickly. Please wait a few seconds." },
      { status: 429 }
    );
  }

  const safetyWarning = text ? detectChatScamWarning(text) : null;
  const { data: msg, error: insErr } = await supabase
    .from("chat_messages")
    .insert({
      thread_id: id,
      sender_id: user.id,
      body: text,
      media_url: hasMedia ? rawMediaUrl : null,
      media_type: hasMedia ? rawMediaType : null,
      safety_warning: safetyWarning,
    })
    .select("id, thread_id, sender_id, body, media_url, media_type, safety_warning, created_at")
    .single();

  if (insErr || !msg) {
    return NextResponse.json({ error: "Could not send message right now." }, { status: 500 });
  }

  const previewText = hasMedia
    ? `${rawMediaType === "video" ? "🎥 Video" : "📷 Photo"}${text ? `: ${text}` : ""}`.slice(0, 120)
    : text.slice(0, 120);

  const nowIso = new Date().toISOString();
  const readCol = thread.publisher_id === user.id ? "publisher_last_read_at" : "subscriber_last_read_at";
  await supabase
    .from("chat_threads")
    .update({
      last_message_preview: previewText,
      last_message_at: nowIso,
      deleted_by_publisher: false,
      deleted_by_subscriber: false,
      [readCol]: nowIso,
    })
    .eq("id", id);

  return NextResponse.json({ ok: true, message: msg });
}
