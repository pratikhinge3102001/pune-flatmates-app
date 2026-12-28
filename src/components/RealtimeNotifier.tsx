"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

type NotifPermission = "default" | "granted" | "denied" | "unsupported";

interface ToastNotice {
  id: string;
  kind: "chat" | "inquiry";
  title: string;
  body: string;
  href: string;
  cta: string;
}

const DISMISS_KEY = "indiasettle-notif-prompt-dismissed";
const MUTE_KEY = "indiasettle-notif-muted";

function playChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Ignore autoplay restrictions
  }
}

async function showBrowserNotification(title: string, body: string, url: string, tag: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && "showNotification" in reg) {
        await reg.showNotification(title, {
          body,
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png",
          tag,
          data: { url },
        });
        return;
      }
    }
  } catch {
    // Fallback to window Notification API below
  }

  try {
    const n = new Notification(title, {
      body,
      icon: "/icons/icon-192.png",
      tag,
    });
    n.onclick = () => {
      window.focus();
      window.location.href = url;
      n.close();
    };
  } catch {
    // Ignore browser notification errors
  }
}

export function NotificationBellButton({
  compact = false,
}: {
  compact?: boolean;
}) {
  const [perm, setPerm] = useState<NotifPermission>("unsupported");
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPerm("unsupported");
      return;
    }
    setPerm(Notification.permission);
    try {
      setMuted(localStorage.getItem(MUTE_KEY) === "1");
    } catch {
      // ignore
    }
  }, []);

  async function handleClick() {
    if (perm === "unsupported") return;
    if (perm === "default") {
      try {
        const res = await Notification.requestPermission();
        setPerm(res);
        if (res === "granted") {
          setMuted(false);
          try {
            localStorage.removeItem(MUTE_KEY);
            localStorage.setItem(DISMISS_KEY, "1");
          } catch {
            // ignore
          }
          showBrowserNotification(
            "IndiaSettle Notifications On",
            "You'll now receive instant popups for new chats and contact inquiries.",
            "/chat",
            "indiasettle-welcome"
          );
        }
      } catch {
        // ignore
      }
      return;
    }
    if (perm === "granted") {
      const next = !muted;
      setMuted(next);
      try {
        localStorage.setItem(MUTE_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
    }
  }

  if (perm === "unsupported") return null;

  const isOn = perm === "granted" && !muted;
  const label =
    perm === "denied"
      ? "Alerts Blocked"
      : isOn
        ? "Alerts On"
        : perm === "granted"
          ? "Alerts Muted"
          : "Enable Alerts";

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={perm === "denied"}
      title={
        perm === "denied"
          ? "Browser notifications are blocked in your browser site settings"
          : isOn
            ? "Browser notifications enabled (click to mute)"
            : "Enable browser notifications for chat & contact inquiries"
      }
      className={
        compact
          ? `p-2 rounded-lg border transition ${
              isOn
                ? "border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300"
                : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            } disabled:opacity-40`
          : `w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
              isOn
                ? "bg-teal-900/60 hover:bg-teal-900/80 text-teal-200 border border-teal-700/50"
                : "bg-slate-800/80 hover:bg-slate-800 text-slate-200"
            } disabled:opacity-40`
      }
    >
      {!compact && <span>{label}</span>}
      <svg
        className="w-4 h-4 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        {!isOn && perm === "granted" && <path d="M2 2 22 22" />}
      </svg>
    </button>
  );
}

export function RealtimeNotifier({
  userId,
  onNewChatMessage,
}: {
  userId: string | null;
  onNewChatMessage?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const pathnameRef = useRef(pathname);
  const onNewChatRef = useRef(onNewChatMessage);

  const [perm, setPerm] = useState<NotifPermission>("unsupported");
  const [showPrompt, setShowPrompt] = useState(false);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    onNewChatRef.current = onNewChatMessage;
  }, [onNewChatMessage]);

  useEffect(() => {
    if (!userId || typeof window === "undefined" || !("Notification" in window)) {
      setShowPrompt(false);
      return;
    }
    const p = Notification.permission;
    setPerm(p);
    if (p === "default") {
      try {
        const dismissed = localStorage.getItem(DISMISS_KEY) === "1";
        if (!dismissed) setShowPrompt(true);
      } catch {
        setShowPrompt(true);
      }
    } else {
      setShowPrompt(false);
    }
  }, [userId]);

  const pushNotice = useCallback((notice: Omit<ToastNotice, "id">, tag: string) => {
    let isMuted = false;
    try {
      isMuted = localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      // ignore
    }

    const id = `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const full: ToastNotice = { ...notice, id };

    setToasts((prev) => [full, ...prev].slice(0, 3));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 7500);

    if (!isMuted) {
      playChime();
      const hidden = typeof document !== "undefined" && document.visibilityState !== "visible";
      const onChatPage = pathnameRef.current === "/chat";
      if (notice.kind === "inquiry" || hidden || !onChatPage) {
        showBrowserNotification(notice.title, notice.body, notice.href, tag);
      }
    }
  }, []);

  useEffect(() => {
    if (!userId || !isSupabaseConfigured()) return;

    const supabase = createClient();
    const channel = supabase
      .channel(`user-notifications-${userId}`)
      // 1. Incoming chat messages
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
        },
        (payload) => {
          const row = payload.new as {
            id?: number;
            thread_id?: string;
            sender_id?: string;
            body?: string;
            media_type?: string | null;
          };
          if (!row || row.sender_id === userId) return;

          onNewChatRef.current?.();

          const hidden = typeof document !== "undefined" && document.visibilityState !== "visible";
          if (pathnameRef.current === "/chat" && !hidden) {
            return;
          }

          const preview =
            row.body && row.body.trim().length > 0
              ? row.body.trim().slice(0, 110)
              : row.media_type === "video"
                ? "🎥 Shared a flat video"
                : row.media_type === "image"
                  ? "📷 Shared a flat photo"
                  : "Sent you a new message";

          pushNotice(
            {
              kind: "chat",
              title: "💬 New Secure Chat Message",
              body: preview,
              href: "/chat",
              cta: "Open Chat",
            },
            `chat-${row.thread_id || row.id || "msg"}`
          );
        }
      )
      // 2. Incoming contact inquiries (for publishers)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "contact_requests",
        },
        (payload) => {
          const row = payload.new as {
            id?: number;
            listing_id?: number;
            requester_id?: string;
            intro_message?: string;
          };
          if (!row || row.requester_id === userId) return;

          const preview =
            row.intro_message && row.intro_message.trim().length > 0
              ? row.intro_message.trim().slice(0, 110)
              : "Someone requested your contact details for a listing.";

          pushNotice(
            {
              kind: "inquiry",
              title: "📩 New Contact Inquiry",
              body: preview,
              href: "/my-listings",
              cta: "Review Inquiry",
            },
            `inquiry-${row.id || "new"}`
          );
        }
      )
      // 3. Contact inquiry status updates (for seekers/requesters)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "contact_requests",
        },
        (payload) => {
          const row = payload.new as {
            id?: number;
            listing_id?: number;
            requester_id?: string;
            status?: string;
          };
          const oldRow = payload.old as { status?: string } | undefined;
          if (!row || row.requester_id !== userId) return;
          if (!row.status || row.status === "pending" || row.status === oldRow?.status) return;

          const approved = row.status === "approved";
          pushNotice(
            {
              kind: "inquiry",
              title: approved ? "✅ Contact Inquiry Approved!" : "ℹ️ Contact Inquiry Update",
              body: approved
                ? "The flat owner approved your request. Tap to view full address & contact."
                : "Your contact request was declined by the publisher.",
              href: row.listing_id ? `/listings/${row.listing_id}` : "/my-listings",
              cta: "View Listing",
            },
            `inquiry-status-${row.id || "upd"}`
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, pushNotice]);

  async function enableFromPrompt() {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const res = await Notification.requestPermission();
      setPerm(res);
      setShowPrompt(false);
      try {
        localStorage.setItem(DISMISS_KEY, "1");
        localStorage.removeItem(MUTE_KEY);
      } catch {
        // ignore
      }
      if (res === "granted") {
        showBrowserNotification(
          "IndiaSettle Notifications On",
          "You'll receive instant popups for new chats and contact inquiries.",
          "/chat",
          "indiasettle-welcome"
        );
      }
    } catch {
      setShowPrompt(false);
    }
  }

  function dismissPrompt() {
    setShowPrompt(false);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  }

  return (
    <>
      {/* Floating In-App Notification Toasts */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-16 md:top-4 right-3 left-3 sm:left-auto sm:w-80 z-[60] flex flex-col gap-2 pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className="pointer-events-auto bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-2xl shadow-xl p-3.5 flex flex-col gap-2 animate-slide-up"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {t.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
                    {t.body}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                  aria-label="Dismiss notification"
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-xs font-bold px-1"
                >
                  ✕
                </button>
              </div>
              <div className="flex items-center justify-end gap-2">
                <Link
                  href={t.href}
                  onClick={(e) => {
                    e.preventDefault();
                    setToasts((prev) => prev.filter((x) => x.id !== t.id));
                    router.push(t.href);
                  }}
                  className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:brightness-110 transition"
                >
                  {t.cta} →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* One-time Browser Notification Opt-in Banner (Logged-in users only) */}
      {userId && showPrompt && perm === "default" && (
        <div className="fixed bottom-20 md:bottom-5 right-3 left-3 sm:left-auto sm:w-80 z-50 bg-slate-900 text-white border border-teal-500/40 rounded-2xl shadow-2xl p-3.5 space-y-2.5 animate-slide-up">
          <div className="flex items-start gap-2.5">
            <span className="text-lg leading-none mt-0.5">🔔</span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold">Enable Browser Notifications</div>
              <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                Get instant popups when flat owners or seekers message you or send contact inquiries.
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={dismissPrompt}
              className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 transition"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={enableFromPrompt}
              className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-gradient-to-r from-teal-500 to-emerald-500 text-white hover:brightness-110 transition shadow"
            >
              Enable Popups
            </button>
          </div>
        </div>
      )}
    </>
  );
}
