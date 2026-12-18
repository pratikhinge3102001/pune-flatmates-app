"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { fmtINR } from "@/lib/format";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Listing } from "@/lib/types";

export default function AdminPage() {
  const [pending, setPending] = useState<Listing[]>([]);
  const [msg, setMsg] = useState("");

  async function load() {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const { data } = await supabase
      .from("listings")
      .select("*")
      .eq("status", "pending_review")
      .order("created_at", { ascending: false });
    setPending((data || []) as Listing[]);
  }

  useEffect(() => {
    load();
  }, []);

  async function approve(id: number) {
    setMsg("Approving & broadcasting...");
    const res = await fetch("/api/admin/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ listingId: id }),
    });
    const json = await res.json();
    if (!res.ok) setMsg(json.error || "Failed");
    else setMsg(`Approved #${id}! Telegram: ${json.telegram?.ok ? `posted (#${json.telegram.messageId})` : json.telegram?.error || "skipped"}`);
    load();
  }

  async function reject(id: number) {
    const reason = window.prompt("Enter rejection reason:");
    if (!reason) return;
    const res = await fetch("/api/admin/reject", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ listingId: id, reason }),
    });
    const json = await res.json();
    setMsg(res.ok ? `Rejected #${id}` : json.error);
    load();
  }

  return (
    <AppShell isAdmin>
      <h1 className="text-xl font-bold mb-1">Admin Approval Queue</h1>
      <p className="text-xs text-slate-500 mb-4">Approving publishes to the web feed &amp; auto-posts to Telegram (without phone or exact flat number).</p>
      {msg && <div className="mb-4 p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">{msg}</div>}
      <div className="space-y-3">
        {pending.map((l) => (
          <div key={l.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex justify-between gap-4 flex-wrap">
            <div>
              <div className="text-xs font-bold mb-1">#{l.id} &bull; #{l.channel_slug} &bull; {fmtINR(l.rent)}/mo</div>
              <div className="font-bold text-sm">{l.title}</div>
              <div className="text-xs text-slate-600 mt-1">{l.description}</div>
            </div>
            <div className="flex gap-2 items-start">
              <button onClick={() => approve(l.id)} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-green-600 text-white">✓ Approve &amp; Post TG</button>
              <button onClick={() => reject(l.id)} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-600 text-white">Reject</button>
            </div>
          </div>
        ))}
        {pending.length === 0 && <p className="text-sm text-slate-500">Approval queue is empty.</p>}
      </div>
    </AppShell>
  );
}
