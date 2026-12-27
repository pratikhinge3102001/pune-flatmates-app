"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

interface ShareButtonProps {
  title: string;
  text: string;
  path: string;
  compact?: boolean;
}

export function ShareButton({ title, text, path, compact = false }: ShareButtonProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  function getFullUrl() {
    if (typeof window !== "undefined") {
      return `${window.location.origin}${path}`;
    }
    return `https://indiasettle.vercel.app${path}`;
  }

  async function handleShareClick() {
    const url = getFullUrl();
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        // If user cancelled native sheet, do nothing; otherwise open fallback modal
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    setOpen(true);
  }

  async function copyLink() {
    const url = getFullUrl();
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  }

  const url = getFullUrl();
  const fullMessage = `${text} — ${url}`;

  return (
    <>
      <button
        type="button"
        onClick={handleShareClick}
        title="Share"
        className={
          compact
            ? "inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition shrink-0"
            : "inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition"
        }
      >
        <svg
          className="w-3.5 h-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
        </svg>
        <span>Share</span>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xl space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                  Share Listing
                </h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close share dialog"
                  className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  ×
                </button>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                {title}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(fullMessage)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-semibold transition"
                >
                  <span>💬</span>
                  <span>WhatsApp</span>
                </a>
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold transition"
                >
                  <span>✈️</span>
                  <span>Telegram</span>
                </a>
                <a
                  href={`sms:?body=${encodeURIComponent(fullMessage)}`}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition"
                >
                  <span>📩</span>
                  <span>Message / SMS</span>
                </a>
                <a
                  href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(fullMessage)}`}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold transition"
                >
                  <span>✉️</span>
                  <span>Email</span>
                </a>
              </div>

              <button
                type="button"
                onClick={copyLink}
                className="w-full py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold transition flex items-center justify-center gap-1.5"
              >
                <span>{copied ? "✅" : "📋"}</span>
                <span>{copied ? "Copied! Paste in Instagram / Snapchat" : "Copy Link (for Instagram / Snapchat)"}</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
