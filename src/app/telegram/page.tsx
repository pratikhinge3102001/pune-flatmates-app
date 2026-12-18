"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { SCAM_WARNING } from "@/lib/constants";
import { fmtINR, formatPublicAddress } from "@/lib/format";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Listing } from "@/lib/types";

export default function TelegramFeedPage() {
  const [posts, setPosts] = useState<Listing[]>([]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    supabase
      .from("listings")
      .select("*")
      .eq("status", "published")
      .not("telegram_message_id", "is", null)
      .order("approved_at", { ascending: false })
      .then(({ data }) => setPosts((data || []) as Listing[]));
  }, []);

  return (
    <AppShell>
      <h1 className="text-xl font-bold mb-1">Telegram Broadcast Mirror</h1>
      <p className="text-xs text-slate-500 mb-4">Privacy-safe posts sent to your Telegram channel (no phone numbers or exact flat numbers).</p>
      <div className="max-w-lg space-y-3">
        {posts.map((l) => (
          <div key={l.id} className="bg-white border border-sky-200 rounded-xl p-4 shadow-sm space-y-1.5 text-sm">
            <div className="text-xs font-bold text-sky-700">#{l.channel_slug.replace(/-/g, "_")} &bull; TG msg #{l.telegram_message_id}</div>
            <div className="font-bold">{l.title}</div>
            <div>💰 {fmtINR(l.rent)}/mo &bull; Deposit {fmtINR(l.deposit)}</div>
            <div className="text-xs text-slate-600">📍 {formatPublicAddress(l)}</div>
            <div className="text-xs text-amber-800">⚠️ {SCAM_WARNING}</div>
            <Link href={`/listings/${l.id}`} className="inline-block mt-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-telegram text-white">
              View &amp; Request Contact →
            </Link>
          </div>
        ))}
        {posts.length === 0 && <p className="text-sm text-slate-500">No Telegram broadcasts yet.</p>}
      </div>
    </AppShell>
  );
}
