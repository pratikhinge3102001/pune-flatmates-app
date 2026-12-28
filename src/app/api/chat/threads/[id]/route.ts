import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const { data: thread } = await supabase
    .from("chat_threads")
    .select("id, listing_id, publisher_id, subscriber_id, status, blocked_by")
    .eq("id", id)
    .maybeSingle();

  if (!thread) {
    return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
  }
  if (thread.publisher_id !== user.id && thread.subscriber_id !== user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const body = await req.json();
  const action = String(body?.action || "").trim();

  if (action === "block") {
    const { error } = await supabase
      .from("chat_threads")
      .update({ status: "blocked", blocked_by: user.id })
      .eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, status: "blocked", blocked_by: user.id });
  }

  if (action === "unblock") {
    if (thread.blocked_by && thread.blocked_by !== user.id) {
      return NextResponse.json({ error: "Only the user who blocked this chat can unblock it." }, { status: 403 });
    }
    const { error } = await supabase
      .from("chat_threads")
      .update({ status: "open", blocked_by: null })
      .eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, status: "open", blocked_by: null });
  }

  if (action === "report") {
    const reason = String(body?.reason || "Suspicious / Scam behavior in in-app chat").slice(0, 300);
    if (thread.listing_id) {
      await supabase.from("listing_reports").insert({
        listing_id: thread.listing_id,
        reporter_id: user.id,
        reason: `[In-App Chat] ${reason}`,
      });
    }
    // Also block the thread immediately for the reporter's safety
    await supabase
      .from("chat_threads")
      .update({ status: "blocked", blocked_by: user.id })
      .eq("id", id);
    return NextResponse.json({ ok: true, status: "blocked", reported: true });
  }

  if (action === "delete_chat") {
    const nowIso = new Date().toISOString();
    const isPub = thread.publisher_id === user.id;
    const patch = isPub
      ? {
          deleted_by_publisher: true,
          publisher_cleared_at: nowIso,
          publisher_last_read_at: nowIso,
        }
      : {
          deleted_by_subscriber: true,
          subscriber_cleared_at: nowIso,
          subscriber_last_read_at: nowIso,
        };
    const { error } = await supabase.from("chat_threads").update(patch).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, deleted: true });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const { data: thread } = await supabase
    .from("chat_threads")
    .select("id, publisher_id, subscriber_id")
    .eq("id", id)
    .maybeSingle();

  if (!thread) {
    return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
  }
  if (thread.publisher_id !== user.id && thread.subscriber_id !== user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const nowIso = new Date().toISOString();
  const isPub = thread.publisher_id === user.id;
  const patch = isPub
    ? {
        deleted_by_publisher: true,
        publisher_cleared_at: nowIso,
        publisher_last_read_at: nowIso,
      }
    : {
        deleted_by_subscriber: true,
        subscriber_cleared_at: nowIso,
        subscriber_last_read_at: nowIso,
      };

  const { error } = await supabase.from("chat_threads").update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, deleted: true });
}
