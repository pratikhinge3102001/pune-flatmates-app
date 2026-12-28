import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string; messageId: string }> }
) {
  const { id: threadId, messageId } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  let scope: "me" | "everyone" = "me";
  try {
    const body = await req.json();
    if (body?.scope === "everyone") scope = "everyone";
  } catch {
    const url = new URL(req.url);
    if (url.searchParams.get("scope") === "everyone") scope = "everyone";
  }

  const { data: thread } = await supabase
    .from("chat_threads")
    .select("id, publisher_id, subscriber_id")
    .eq("id", threadId)
    .maybeSingle();

  if (!thread) {
    return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
  }
  if (thread.publisher_id !== user.id && thread.subscriber_id !== user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const { data: msg } = await supabase
    .from("chat_messages")
    .select("id, thread_id, sender_id, media_url, deleted_for_everyone, deleted_for_user_ids")
    .eq("id", messageId)
    .eq("thread_id", threadId)
    .maybeSingle();

  if (!msg) {
    return NextResponse.json({ error: "Message not found." }, { status: 404 });
  }

  if (scope === "everyone") {
    if (msg.sender_id !== user.id) {
      return NextResponse.json(
        { error: "Only the sender can delete a message or media for everyone." },
        { status: 403 }
      );
    }

    // Delete underlying photo/video from Supabase Storage if present
    if (typeof msg.media_url === "string" && msg.media_url.includes("/storage/v1/object/public/chat-media/")) {
      const storagePath = msg.media_url.split("/storage/v1/object/public/chat-media/")[1]?.split("?")[0];
      if (storagePath) {
        await supabase.storage.from("chat-media").remove([storagePath]).catch(() => {});
      }
    }

    const { error: updErr } = await supabase
      .from("chat_messages")
      .update({
        deleted_for_everyone: true,
        deleted_for_everyone_at: new Date().toISOString(),
        body: "",
        media_url: null,
        media_type: null,
        safety_warning: null,
      })
      .eq("id", messageId)
      .eq("thread_id", threadId);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    // Update thread preview if this was the latest message
    const { data: latest } = await supabase
      .from("chat_messages")
      .select("id")
      .eq("thread_id", threadId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latest?.id === msg.id) {
      await supabase
        .from("chat_threads")
        .update({ last_message_preview: "🚫 Message deleted" })
        .eq("id", threadId);
    }

    return NextResponse.json({ ok: true, scope: "everyone", messageId });
  }

  // Delete for me only
  const existing = Array.isArray(msg.deleted_for_user_ids)
    ? (msg.deleted_for_user_ids as string[])
    : [];
  const nextHidden = existing.includes(user.id) ? existing : [...existing, user.id];

  const { error: hideErr } = await supabase
    .from("chat_messages")
    .update({ deleted_for_user_ids: nextHidden })
    .eq("id", messageId)
    .eq("thread_id", threadId);

  if (hideErr) {
    return NextResponse.json({ error: hideErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, scope: "me", messageId });
}
