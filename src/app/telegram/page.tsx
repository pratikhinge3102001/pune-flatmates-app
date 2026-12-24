"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { SCAM_WARNING } from "@/lib/constants";
import { fmtListingDeposit, fmtListingRent, formatPublicAddress } from "@/lib/format";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Listing } from "@/lib/types";

export default function TelegramFeedPage() {
  const [posts, setPosts] = useState<Listing[]>([]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    supabase
      .from("listings")
      .select("*, profiles!owner_id(full_name, verified)")
      .eq("status", "published")
      .not("telegram_message_id", "is", null)
      .order("approved_at", { ascending: false })
      .then(({ data }) => setPosts((data || []) as Listing[]));
  }, []);

  return (
    <>
      <h1 className="text-xl font-bold mb-1">Telegram Broadcast Mirror</h1>
      <p className="text-xs text-slate-500 mb-4">Privacy-safe posts sent to your Telegram channel (no phone numbers or exact flat numbers).</p>
      <div className="max-w-lg space-y-3">
        {posts.map((l) => (
          <div key={l.id} className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm hover:shadow-md transition space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs font-bold text-sky-700 dark:text-sky-400">#{l.channel_slug.replace(/-/g, "_")} &bull; TG msg #{l.telegram_message_id}</div>
              {l.profiles?.verified && <VerifiedBadge />}
            </div>
            <div className="font-bold">{l.title}</div>
            <div>💰 {fmtListingRent(l.rent, l.listing_category)} &bull; Deposit {fmtListingDeposit(l.deposit, l.listing_category)}</div>
            <div className="text-xs text-slate-600 dark:text-slate-400">📍 {formatPublicAddress(l)}</div>
            <div className="text-xs text-amber-800 dark:text-amber-300">⚠️ {SCAM_WARNING}</div>
            <Link href={`/listings/${l.id}`} className="inline-block mt-1 text-xs font-semibold px-3 py-1.5 rounded-xl bg-telegram text-white hover:brightness-110 transition">
              View &amp; Request Contact →
            </Link>
          </div>
        ))}
        {posts.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">No Telegram broadcasts yet.</p>}
      </div>
    </>
  );
}
