import { NextResponse } from "next/server";
import { detectChatScamWarning } from "@/lib/chat";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in to view your messages." }, { status: 401 });
  }

  const { data: threads, error } = await supabase
    .from("chat_threads")
    .select(
      "id, listing_id, context_type, context_title, publisher_id, subscriber_id, status, blocked_by, last_message_preview, last_message_at, publisher_last_read_at, subscriber_last_read_at, deleted_by_publisher, deleted_by_subscriber, created_at"
    )
    .or(`publisher_id.eq.${user.id},subscriber_id.eq.${user.id}`)
    .order("last_message_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (threads || []).filter((r) => {
    const isPub = r.publisher_id === user.id;
    return isPub ? !r.deleted_by_publisher : !r.deleted_by_subscriber;
  });
  if (rows.length === 0) {
    return NextResponse.json({ threads: [], unread_count: 0 });
  }

  const listingIds = Array.from(new Set(rows.map((r) => r.listing_id).filter((id): id is number => id != null)));
  const otherUserIds = Array.from(
    new Set(rows.map((r) => (r.publisher_id === user.id ? r.subscriber_id : r.publisher_id)))
  );

  const [listingsRes, { data: profiles }] = await Promise.all([
    listingIds.length > 0
      ? supabase
          .from("listings")
          .select("id, title, rent, listing_category, area_name, channel_slug, status")
          .in("id", listingIds)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    supabase.from("profiles").select("id, full_name, verified").in("id", otherUserIds),
  ]);
  const listings = (listingsRes.data || []) as Array<{
    id: number;
    title: string;
    rent: number;
    listing_category: string | null;
    area_name: string | null;
    channel_slug: string;
    status: string;
  }>;

  const listingMap = new Map((listings || []).map((l) => [l.id, l]));
  const profileMap = new Map((profiles || []).map((p) => [p.id, p]));

  let unreadCount = 0;
  const enriched = rows.map((r) => {
    const myRole = r.publisher_id === user.id ? "publisher" : "subscriber";
    const otherId = myRole === "publisher" ? r.subscriber_id : r.publisher_id;
    const myLastRead = myRole === "publisher" ? r.publisher_last_read_at : r.subscriber_last_read_at;
    const unread =
      Boolean(r.last_message_preview) &&
      new Date(r.last_message_at).getTime() > new Date(myLastRead).getTime() + 1000;
    if (unread) unreadCount++;
    const prof = profileMap.get(otherId);
    return {
      ...r,
      my_role: myRole,
      unread,
      listing: listingMap.get(r.listing_id) || null,
      other_user: {
        id: otherId,
        full_name: prof?.full_name?.trim() || (myRole === "publisher" ? "Interested Seeker" : "Property Publisher"),
        verified: Boolean(prof?.verified),
      },
    };
  });

  return NextResponse.json({ threads: enriched, unread_count: unreadCount });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in to start a secure chat." }, { status: 401 });
  }

  const { data: myProfile } = await supabase
    .from("profiles")
    .select("is_banned")
    .eq("id", user.id)
    .maybeSingle();
  if (myProfile?.is_banned) {
    return NextResponse.json({ error: "Your account is restricted from messaging." }, { status: 403 });
  }

  const body = await req.json();
  const listingId = Number(body?.listingId || body?.listing_id);
  const seekerUserId = typeof body?.seekerUserId === "string" ? body.seekerUserId.trim() : "";
  const contextType =
    body?.contextType === "service_seeker"
      ? "service_seeker"
      : body?.contextType === "room_seeker"
        ? "room_seeker"
        : "listing";
  const contextTitle = String(body?.contextTitle || "").trim().slice(0, 140) || null;
  const initialMessage = String(body?.message || "").trim().slice(0, 1500);

  // Path A: Direct Seeker Chat (Flat/PG owner or Service Provider -> Room/Service Seeker)
  if (seekerUserId && (contextType === "room_seeker" || contextType === "service_seeker")) {
    if (seekerUserId === user.id) {
      return NextResponse.json(
        { error: "This is your own seeker post. Check your Chat Inbox to see messages from owners." },
        { status: 400 }
      );
    }

    const { data: existingDirect } = await supabase
      .from("chat_threads")
      .select("*")
      .is("listing_id", null)
      .eq("publisher_id", user.id)
      .eq("subscriber_id", seekerUserId)
      .eq("context_type", contextType)
      .maybeSingle();

    let thread = existingDirect;
    if (thread && thread.deleted_by_publisher) {
      await supabase
        .from("chat_threads")
        .update({ deleted_by_publisher: false })
        .eq("id", thread.id);
    }
    if (!thread) {
      const nowIso = new Date().toISOString();
      const { data: created, error: createErr } = await supabase
        .from("chat_threads")
        .insert({
          listing_id: null,
          context_type: contextType,
          context_title:
            contextTitle || (contextType === "room_seeker" ? "Room Seeker Inquiry" : "Service Seeker Inquiry"),
          publisher_id: user.id,
          subscriber_id: seekerUserId,
          status: "open",
          last_message_preview: initialMessage ? initialMessage.slice(0, 120) : null,
          last_message_at: nowIso,
          publisher_last_read_at: nowIso,
          subscriber_last_read_at: initialMessage ? new Date(0).toISOString() : nowIso,
        })
        .select("*")
        .single();

      if (createErr || !created) {
        return NextResponse.json({ error: createErr?.message || "Could not start chat." }, { status: 500 });
      }
      thread = created;
    }

    return NextResponse.json({ ok: true, thread_id: thread.id, thread });
  }

  // Path B: Listing Chat (Subscriber -> Flat/PG Publisher)
  if (!Number.isFinite(listingId) || listingId <= 0) {
    return NextResponse.json({ error: "Invalid listing id." }, { status: 400 });
  }

  const { data: listing } = await supabase
    .from("listings")
    .select("id, owner_id, title, status")
    .eq("id", listingId)
    .maybeSingle();

  if (!listing) {
    return NextResponse.json({ error: "Listing not found." }, { status: 404 });
  }

  if (listing.owner_id === user.id) {
    return NextResponse.json(
      { error: "You are the publisher of this listing. Open your Chat Inbox to reply to subscribers." },
      { status: 400 }
    );
  }

  // Check if thread already exists
  const { data: existing } = await supabase
    .from("chat_threads")
    .select("*")
    .eq("listing_id", listingId)
    .eq("subscriber_id", user.id)
    .maybeSingle();

  let thread = existing;
  if (thread && thread.deleted_by_subscriber) {
    await supabase
      .from("chat_threads")
      .update({ deleted_by_subscriber: false })
      .eq("id", thread.id);
  }

  if (!thread) {
    const nowIso = new Date().toISOString();
    const { data: created, error: createErr } = await supabase
      .from("chat_threads")
      .insert({
        listing_id: listingId,
        publisher_id: listing.owner_id,
        subscriber_id: user.id,
        status: "open",
        last_message_preview: initialMessage ? initialMessage.slice(0, 120) : null,
        last_message_at: nowIso,
        subscriber_last_read_at: nowIso,
        publisher_last_read_at: initialMessage ? new Date(0).toISOString() : nowIso,
      })
      .select("*")
      .single();

    if (createErr || !created) {
      return NextResponse.json({ error: createErr?.message || "Could not start chat." }, { status: 500 });
    }
    thread = created;
  }

  if (initialMessage && thread.status === "open") {
    const warning = detectChatScamWarning(initialMessage);
    const nowIso = new Date().toISOString();
    await supabase.from("chat_messages").insert({
      thread_id: thread.id,
      sender_id: user.id,
      body: initialMessage,
      safety_warning: warning,
    });
    await supabase
      .from("chat_threads")
      .update({
        last_message_preview: initialMessage.slice(0, 120),
        last_message_at: nowIso,
        subscriber_last_read_at: nowIso,
      })
      .eq("id", thread.id);
  }

  return NextResponse.json({ ok: true, thread_id: thread.id, thread });
}
