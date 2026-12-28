"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AppShell";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { QUICK_CHAT_STARTERS, type ChatMessageItem, type ChatThreadSummary } from "@/lib/chat";
import { fmtListingRent } from "@/lib/format";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    if (sameDay) {
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
    return d.toLocaleDateString([], { day: "numeric", month: "short" });
  } catch {
    return "";
  }
}

export function ChatWorkspace() {
  const { user, authReady } = useAuth();
  const searchParams = useSearchParams();
  const deepLinkListingId = Number(searchParams.get("listing") || 0);
  const deepLinkSeekerId = (searchParams.get("seeker") || "").trim();
  const deepLinkKind = searchParams.get("kind") === "service_seeker" ? "service_seeker" : "room_seeker";
  const deepLinkTitle = (searchParams.get("title") || "").trim();
  const deepLinkThreadId = searchParams.get("thread") || "";

  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<{
    url: string;
    type: "image" | "video";
    name: string;
  } | null>(null);
  const [menuMsgId, setMenuMsgId] = useState<string | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);
  const [deletingChat, setDeletingChat] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "subscriber" | "publisher">("all");

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const deepLinkHandledRef = useRef<string>("");

  const activeThread = threads.find((t) => t.id === activeId) || null;

  async function loadThreads(selectThreadId?: string) {
    try {
      const res = await fetch("/api/chat/threads", { cache: "no-store" });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || "Could not load chat threads.");
        return;
      }
      const json = (await res.json()) as { threads: ChatThreadSummary[] };
      const list = json.threads || [];
      setThreads(list);
      if (selectThreadId && list.some((t) => t.id === selectThreadId)) {
        setActiveId(selectThreadId);
      } else if (!activeId && deepLinkThreadId && list.some((t) => t.id === deepLinkThreadId)) {
        setActiveId(deepLinkThreadId);
      }
    } catch {
      setError("Network error while loading chats.");
    } finally {
      setLoadingThreads(false);
    }
  }

  async function loadMessages(threadId: string, silent = false) {
    if (!silent) setLoadingMsgs(true);
    try {
      const res = await fetch(`/api/chat/threads/${threadId}/messages`, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { messages: ChatMessageItem[]; thread?: ChatThreadSummary };
      setMessages(json.messages || []);
      // Mark locally read
      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadId
            ? {
                ...t,
                unread: false,
                status: (json.thread?.status as ChatThreadSummary["status"]) || t.status,
                blocked_by: json.thread?.blocked_by ?? t.blocked_by,
              }
            : t
        )
      );
    } finally {
      if (!silent) setLoadingMsgs(false);
    }
  }

  // Initial load + handle ?listing=<id> deep-link
  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;

    async function init() {
      if (deepLinkListingId > 0 && deepLinkHandledRef.current !== `listing:${deepLinkListingId}`) {
        deepLinkHandledRef.current = `listing:${deepLinkListingId}`;
        setLoadingThreads(true);
        const res = await fetch("/api/chat/threads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ listingId: deepLinkListingId }),
        });
        const json = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok) {
          setError(json.error || "Could not open chat for this listing.");
          await loadThreads();
        } else {
          await loadThreads(json.thread_id);
        }
      } else if (deepLinkSeekerId && deepLinkHandledRef.current !== `seeker:${deepLinkSeekerId}:${deepLinkKind}`) {
        deepLinkHandledRef.current = `seeker:${deepLinkSeekerId}:${deepLinkKind}`;
        setLoadingThreads(true);
        const res = await fetch("/api/chat/threads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            seekerUserId: deepLinkSeekerId,
            contextType: deepLinkKind,
            contextTitle: deepLinkTitle || undefined,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok) {
          setError(json.error || "Could not start chat with seeker.");
          await loadThreads();
        } else {
          await loadThreads(json.thread_id);
        }
      } else {
        await loadThreads();
      }
    }

    init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user, deepLinkListingId, deepLinkSeekerId, deepLinkKind]);

  // Fetch messages when active thread changes + subscribe to Supabase Realtime + 4s fallback poll
  useEffect(() => {
    setPendingMedia(null);
    setMenuMsgId(null);
    if (!activeId || !user) {
      setMessages([]);
      return;
    }
    loadMessages(activeId);

    const poll = setInterval(() => {
      loadMessages(activeId, true);
    }, 4500);

    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      channel = supabase
        .channel(`chat-thread-${activeId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "chat_messages",
            filter: `thread_id=eq.${activeId}`,
          },
          (payload) => {
            const incoming = payload.new as ChatMessageItem;
            setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "chat_messages",
            filter: `thread_id=eq.${activeId}`,
          },
          (payload) => {
            const updated = payload.new as ChatMessageItem & { deleted_for_user_ids?: string[] };
            const hiddenFor = Array.isArray(updated.deleted_for_user_ids) ? updated.deleted_for_user_ids : [];
            if (hiddenFor.includes(user.id)) {
              setMessages((prev) => prev.filter((m) => m.id !== updated.id));
              return;
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === updated.id
                  ? {
                      ...m,
                      body: updated.deleted_for_everyone ? "" : updated.body,
                      media_url: updated.deleted_for_everyone ? null : updated.media_url,
                      media_type: updated.deleted_for_everyone ? null : updated.media_type,
                      deleted_for_everyone: Boolean(updated.deleted_for_everyone),
                      safety_warning: updated.deleted_for_everyone ? null : updated.safety_warning,
                    }
                  : m
              )
            );
          }
        )
        .subscribe();
    }

    return () => {
      clearInterval(poll);
      if (channel && isSupabaseConfigured()) {
        createClient().removeChannel(channel);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, user]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeId]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeId || !activeThread || activeThread.my_role !== "publisher") return;

    const isImg = ["image/jpeg", "image/png", "image/webp"].includes(file.type.toLowerCase());
    const isVid = ["video/mp4", "video/webm", "video/quicktime"].includes(file.type.toLowerCase());
    if (!isImg && !isVid) {
      setError("Allowed formats: JPG, PNG, WebP images (max 5 MB) or MP4, WebM, MOV videos (max 20 MB).");
      return;
    }
    if (isImg && file.size > 5 * 1024 * 1024) {
      setError("Image must be 5 MB or smaller.");
      return;
    }
    if (isVid && file.size > 20 * 1024 * 1024) {
      setError("Video must be 20 MB or smaller.");
      return;
    }

    setUploadingMedia(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/chat/threads/${activeId}/upload`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not upload flat photo/video.");
      } else {
        setPendingMedia({
          url: json.media_url,
          type: json.media_type,
          name: file.name,
        });
      }
    } catch {
      setError("Network error while uploading media.");
    } finally {
      setUploadingMedia(false);
    }
  }

  async function handleSend(textOverride?: string) {
    if (!activeId || sending || uploadingMedia) return;
    const body = (textOverride ?? draft).trim();
    const mediaToSend = textOverride ? null : pendingMedia;
    if (!body && !mediaToSend) return;
    setSending(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/chat/threads/${activeId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body,
          ...(mediaToSend ? { media_url: mediaToSend.url, media_type: mediaToSend.type } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to send message.");
      } else if (json.message) {
        setDraft("");
        if (mediaToSend) setPendingMedia(null);
        const preview = mediaToSend
          ? `${mediaToSend.type === "video" ? "🎥 Video" : "📷 Photo"}${body ? `: ${body}` : ""}`.slice(0, 120)
          : body.slice(0, 120);
        setMessages((prev) => (prev.some((m) => m.id === json.message.id) ? prev : [...prev, json.message]));
        setThreads((prev) =>
          prev.map((t) =>
            t.id === activeId
              ? { ...t, last_message_preview: preview, last_message_at: json.message.created_at }
              : t
          )
        );
      }
    } catch {
      setError("Could not send message. Please try again.");
    } finally {
      setSending(false);
    }
  }

  async function handleAiDraft() {
    if (!activeThread?.listing || aiBusy) return;
    setAiBusy(true);
    setError("");
    try {
      const res = await fetch("/api/ai/write-intro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "listing",
          title: activeThread.listing.title,
          area: activeThread.listing.area_name || activeThread.listing.channel_slug,
          userNote: draft,
        }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error || "Could not write intro with AI.");
      else if (json.message) setDraft(json.message);
    } catch {
      setError("Could not reach AI Intro Writer.");
    } finally {
      setAiBusy(false);
    }
  }

  async function handleModeration(action: "block" | "unblock" | "report") {
    if (!activeThread) return;
    if (action === "report" && !confirm("Report this chat & listing for scam/broker fraud and block further messages?")) {
      return;
    }
    setError("");
    setNotice("");
    const res = await fetch(`/api/chat/threads/${activeThread.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Action failed.");
      return;
    }
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? { ...t, status: json.status, blocked_by: json.blocked_by ?? null }
          : t
      )
    );
    if (action === "report") {
      setNotice("Reported to Admin & blocked this chat for your safety.");
    } else if (action === "block") {
      setNotice("Chat blocked. They can no longer send you messages.");
    } else {
      setNotice("Chat unblocked.");
    }
  }

  async function handleDeleteChat() {
    if (!activeThread || deletingChat) return;
    if (
      !window.confirm(
        `Delete this chat with ${activeThread.other_user.full_name} from your inbox? Previous messages will be cleared for you.`
      )
    ) {
      return;
    }
    setDeletingChat(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/chat/threads/${activeThread.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not delete chat.");
      } else {
        setThreads((prev) => prev.filter((t) => t.id !== activeThread.id));
        setActiveId(null);
        setMessages([]);
        setNotice("Chat deleted from your inbox.");
      }
    } catch {
      setError("Network error while deleting chat.");
    } finally {
      setDeletingChat(false);
    }
  }

  async function handleDeleteMessage(msg: ChatMessageItem, scope: "me" | "everyone") {
    if (!activeThread || deletingMsgId) return;
    if (
      scope === "everyone" &&
      !window.confirm(
        msg.media_url
          ? "Delete this media and message for everyone? The file will be permanently removed."
          : "Delete this message for everyone?"
      )
    ) {
      return;
    }
    setDeletingMsgId(msg.id);
    setMenuMsgId(null);
    setError("");
    try {
      const res = await fetch(`/api/chat/threads/${activeThread.id}/messages/${msg.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not delete message.");
      } else if (scope === "me") {
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id
              ? {
                  ...m,
                  body: "",
                  media_url: null,
                  media_type: null,
                  deleted_for_everyone: true,
                  safety_warning: null,
                }
              : m
          )
        );
      }
    } catch {
      setError("Network error while deleting message.");
    } finally {
      setDeletingMsgId(null);
    }
  }

  if (!authReady) {
    return <p className="text-sm text-slate-500">Checking session...</p>;
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto mt-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-4 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 flex items-center justify-center mx-auto text-2xl">
          🛡️
        </div>
        <h1 className="text-xl font-extrabold">Secure In-App Chat</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Connect directly with flat publishers &amp; seekers inside IndiaSettle — <strong>without sharing your personal phone number or Telegram handle</strong>, protected by live anti-scam alerts and 1-click blocking.
        </p>
        <Link
          href={`/login?next=${encodeURIComponent(deepLinkListingId ? `/chat?listing=${deepLinkListingId}` : "/chat")}`}
          className="inline-block px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold transition"
        >
          Sign In Free to Chat →
        </Link>
      </div>
    );
  }

  const filteredThreads = threads.filter((t) => (roleFilter === "all" ? true : t.my_role === roleFilter));

  return (
    <div className="space-y-3">
      {/* Anti-Scam Trust Header */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-teal-950 to-emerald-950 text-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5 shadow-sm">
        <div className="space-y-0.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
            <span>🛡️</span>
            <span>IndiaSettle Protected Chat — Safer Than Telegram</span>
          </div>
          <h1 className="text-base sm:text-xl font-extrabold">In-App Messages</h1>
          <p className="text-[11px] sm:text-xs text-slate-300 hidden sm:block">
            Your phone number stays private. Real-time alerts automatically warn you if anyone asks for visiting fees, gate passes, or UPI advances.
          </p>
        </div>
        <Link
          href="/"
          className="text-xs font-bold px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 transition shrink-0"
        >
          Browse Stays →
        </Link>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 font-medium">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 font-medium">
          {notice}
        </div>
      )}

      {/* 2-Pane Responsive Chat Layout */}
      <div className="grid md:grid-cols-12 gap-3 h-[calc(100dvh-13rem)] min-h-[440px] md:h-[70vh]">
        {/* Left Pane: Thread List */}
        <div
          className={`md:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col overflow-hidden ${
            activeId ? "hidden md:flex" : "flex"
          }`}
        >
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5">
            {(["all", "subscriber", "publisher"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setRoleFilter(tab)}
                className={`flex-1 text-[11px] font-bold py-1.5 rounded-lg transition ${
                  roleFilter === tab
                    ? "bg-teal-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {tab === "all" ? `All (${threads.length})` : tab === "subscriber" ? "Inquiries" : "My Flats"}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {loadingThreads ? (
              <p className="p-4 text-xs text-slate-500">Loading your chats...</p>
            ) : filteredThreads.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <div className="text-2xl">💬</div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">No conversations yet</p>
                <p className="text-[11px] text-slate-500">
                  Open any flat or PG listing and tap <strong>“Chat Securely In-App”</strong> to message the publisher privately.
                </p>
              </div>
            ) : (
              filteredThreads.map((t) => {
                const isSelected = t.id === activeId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveId(t.id)}
                    className={`w-full text-left p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition flex flex-col gap-1 ${
                      isSelected ? "bg-teal-50/70 dark:bg-teal-950/40 border-l-4 border-teal-600" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {t.unread && <span className="w-2 h-2 rounded-full bg-teal-500 shrink-0" />}
                        <span className="text-xs font-bold truncate">{t.other_user.full_name}</span>
                        {t.other_user.verified && <VerifiedBadge className="shrink-0" />}
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">{formatShortTime(t.last_message_at)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-teal-700 dark:text-teal-300 font-semibold truncate">
                      <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-600 dark:text-slate-300">
                        {t.my_role === "publisher" ? "Seeker" : "Publisher"}
                      </span>
                      <span className="truncate">
                        {t.listing?.title || t.context_title || (t.listing_id ? `Listing #${t.listing_id}` : "Direct Seeker Chat")}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {t.status === "blocked"
                        ? "🚫 Chat blocked"
                        : t.last_message_preview || "Start the conversation..."}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Active Conversation */}
        <div
          className={`md:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col overflow-hidden ${
            activeId ? "flex" : "hidden md:flex"
          }`}
        >
          {!activeThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2 text-slate-500">
              <div className="text-3xl">🛡️</div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Select a conversation</p>
              <p className="text-xs max-w-sm">
                Chat privately with flat owners and room seekers inside IndiaSettle without revealing your phone number until you&apos;re comfortable.
              </p>
            </div>
          ) : (
            <>
              {/* Conversation Header (Responsive: stacks cleanly on mobile so Verified badge & buttons never overlap) */}
              <div className="p-3 sm:p-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 bg-slate-50/70 dark:bg-slate-900">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setActiveId(null)}
                    aria-label="Back to chat list"
                    className="md:hidden shrink-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                  >
                    ←
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-extrabold truncate max-w-[200px] sm:max-w-none">
                        {activeThread.other_user.full_name}
                      </span>
                      {activeThread.other_user.verified && <VerifiedBadge className="shrink-0" />}
                    </div>
                    {activeThread.listing ? (
                      <Link
                        href={`/listings/${activeThread.listing.id}`}
                        className="text-[11px] text-teal-700 dark:text-teal-400 hover:underline font-medium block truncate mt-0.5"
                      >
                        {activeThread.listing.title} • {fmtListingRent(activeThread.listing.rent, activeThread.listing.listing_category === "pg" ? "pg" : "flat")} ↗
                      </Link>
                    ) : activeThread.context_title ? (
                      <span className="text-[11px] text-teal-700 dark:text-teal-400 font-medium block truncate mt-0.5">
                        🛡️ {activeThread.context_title}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap lg:justify-end">
                  {activeThread.status === "blocked" ? (
                    activeThread.blocked_by === user.id && (
                      <button
                        type="button"
                        onClick={() => handleModeration("unblock")}
                        className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Unblock
                      </button>
                    )
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleModeration("block")}
                        className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        🚫 Block
                      </button>
                      <button
                        type="button"
                        onClick={() => handleModeration("report")}
                        className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-100 whitespace-nowrap"
                      >
                        ⚑ Report
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={deletingChat}
                    onClick={handleDeleteChat}
                    title="Delete this chat from your inbox"
                    className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-red-300 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50 transition whitespace-nowrap"
                  >
                    🗑️ Delete Chat
                  </button>
                </div>
              </div>

              {/* Safety Reminder Strip */}
              <div className="px-3.5 py-2 bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/50 text-[11px] text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <span>🔒</span>
                <span>
                  <strong>Stay safe:</strong> Never pay visiting fees, gate-pass charges, or token money via UPI/QR before physically visiting the flat.
                </span>
              </div>

              {/* Messages Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/40 dark:bg-slate-950/40">
                {loadingMsgs ? (
                  <p className="text-xs text-slate-500 text-center py-8">Loading messages...</p>
                ) : messages.length === 0 ? (
                  <div className="py-6 space-y-3 text-center">
                    <p className="text-xs text-slate-500">
                      No messages yet. Pick a safe starter question or type below:
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {QUICK_CHAT_STARTERS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => handleSend(q)}
                          className="text-xs px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200 hover:bg-teal-50 dark:hover:bg-teal-950 transition"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.sender_id === user.id;
                    const isMenuOpen = menuMsgId === m.id;
                    const isDeleted = Boolean(m.deleted_for_everyone);
                    return (
                      <div key={m.id} className={`group flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                        <div className={`flex items-end gap-1.5 max-w-[90%] sm:max-w-[78%] ${isMine ? "flex-row" : "flex-row-reverse"}`}>
                          <button
                            type="button"
                            disabled={deletingMsgId === m.id}
                            onClick={() => setMenuMsgId(isMenuOpen ? null : m.id)}
                            title="Delete message or media"
                            aria-label="Delete message options"
                            className={`shrink-0 p-1 rounded-lg text-[11px] text-slate-400 hover:text-red-600 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition ${
                              isMenuOpen ? "opacity-100 text-red-600" : "opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                            }`}
                          >
                            🗑️
                          </button>

                          <div
                            className={`rounded-2xl px-3.5 py-2.5 text-sm shadow-sm whitespace-pre-wrap break-words space-y-2 ${
                              isDeleted
                                ? "bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 italic border border-slate-200 dark:border-slate-700"
                                : isMine
                                  ? "bg-teal-600 text-white rounded-br-sm"
                                  : "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-bl-sm"
                            }`}
                          >
                            {isDeleted ? (
                              <div className="text-xs">🚫 This message was deleted</div>
                            ) : (
                              <>
                                {m.media_url && m.media_type === "image" && (
                                  <a href={m.media_url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl">
                                    <img
                                      src={m.media_url}
                                      alt="Flat photo"
                                      className="max-h-72 w-auto rounded-xl object-cover hover:opacity-95 transition"
                                    />
                                  </a>
                                )}
                                {m.media_url && m.media_type === "video" && (
                                  <video
                                    src={m.media_url}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    className="w-full max-w-sm max-h-72 rounded-xl bg-black"
                                  />
                                )}
                                {m.body && <div>{m.body}</div>}
                              </>
                            )}
                            <div
                              className={`text-[10px] text-right ${
                                isDeleted ? "text-slate-400" : isMine ? "text-teal-100" : "text-slate-400"
                              }`}
                            >
                              {formatShortTime(m.created_at)}
                            </div>
                          </div>
                        </div>

                        {isMenuOpen && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-md px-2.5 py-1.5 text-[11px] z-10">
                            <button
                              type="button"
                              disabled={deletingMsgId === m.id}
                              onClick={() => handleDeleteMessage(m, "me")}
                              className="px-2 py-1 rounded-lg font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                            >
                              🗑️ Delete for Me
                            </button>
                            {isMine && !isDeleted && (
                              <button
                                type="button"
                                disabled={deletingMsgId === m.id}
                                onClick={() => handleDeleteMessage(m, "everyone")}
                                className="px-2 py-1 rounded-lg font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition"
                              >
                                🚫 {m.media_url ? "Delete Media for Everyone" : "Delete for Everyone"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setMenuMsgId(null)}
                              className="px-1.5 py-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            >
                              Cancel
                            </button>
                          </div>
                        )}

                        {!isDeleted && m.safety_warning && (
                          <div className="mt-1.5 max-w-[85%] sm:max-w-[75%] rounded-xl bg-red-50 dark:bg-red-950/70 border border-red-300 dark:border-red-800 px-3 py-2 text-[11px] font-semibold text-red-800 dark:text-red-200">
                            ⚠️ {m.safety_warning}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Composer */}
              {activeThread.status !== "open" ? (
                <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-center text-xs font-semibold text-slate-600 dark:text-slate-300">
                  🚫 This conversation is blocked. No new messages can be sent.
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSend();
                  }}
                  className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10.5px] text-slate-400">
                      {activeThread.my_role === "publisher"
                        ? "Publisher mode • Share flat photos (≤5MB) or videos (≤20MB)"
                        : "Private in-app chat • Phone number stays hidden"}
                    </span>
                    {activeThread.my_role === "publisher" ? (
                      <>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                          onChange={handleFileSelect}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingMedia || sending}
                          onClick={() => fileInputRef.current?.click()}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 disabled:opacity-50 transition"
                        >
                          {uploadingMedia ? "Uploading..." : "📷 Photo / 🎥 Video"}
                        </button>
                      </>
                    ) : (
                      activeThread.listing && (
                        <button
                          type="button"
                          disabled={aiBusy}
                          onClick={handleAiDraft}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 hover:bg-teal-100 disabled:opacity-50 transition"
                        >
                          {aiBusy ? "Drafting..." : "✨ Draft with AI"}
                        </button>
                      )
                    )}
                  </div>

                  {pendingMedia && activeThread.my_role === "publisher" && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {pendingMedia.type === "image" ? (
                          <img
                            src={pendingMedia.url}
                            alt="Preview"
                            className="w-10 h-10 rounded-lg object-cover shrink-0 border border-emerald-200"
                          />
                        ) : (
                          <span className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center text-base shrink-0">
                            🎥
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-emerald-900 dark:text-emerald-200 truncate">
                            {pendingMedia.name}
                          </div>
                          <div className="text-[10.5px] text-emerald-700 dark:text-emerald-300">
                            Ready to send • Add an optional caption or tap Send
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingMedia(null)}
                        className="text-xs font-bold px-2 py-1 rounded-lg text-slate-500 hover:text-red-600 hover:bg-white/70 dark:hover:bg-slate-800"
                        aria-label="Remove attachment"
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSend();
                        }
                      }}
                      rows={2}
                      placeholder={
                        pendingMedia
                          ? "Add an optional caption... (Enter to send)"
                          : "Type a message... (Enter to send)"
                      }
                      className="flex-1 resize-none rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <button
                      type="submit"
                      disabled={sending || uploadingMedia || (!draft.trim() && !pendingMedia)}
                      className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-bold transition shrink-0"
                    >
                      {sending ? "..." : "Send"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
