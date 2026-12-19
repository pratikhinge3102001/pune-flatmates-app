"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AppShell";
import { fmtINR, formatFullAddress, furnishLabel, genderLabel, roomLabel } from "@/lib/format";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { ContactRequest, Listing } from "@/lib/types";

interface AdminContactRequest extends ContactRequest {
  profiles?: { full_name: string; email: string } | null;
  listings?: Pick<Listing, "id" | "title" | "phone" | "whatsapp" | "email" | "address_line1" | "address_line2" | "landmark" | "pincode" | "city" | "state" | "country"> | null;
}

export default function AdminPage() {
  const { user, isAdmin, authReady } = useAuth();
  const [pending, setPending] = useState<Listing[]>([]);
  const [contactRequests, setContactRequests] = useState<AdminContactRequest[]>([]);
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = createClient();
    const [{ data }, { data: reqs }] = await Promise.all([
      supabase
        .from("listings")
        .select("*, listing_photos(*)")
        .eq("status", "pending_review")
        .order("created_at", { ascending: false }),
      supabase
        .from("contact_requests")
        .select("*, profiles(full_name, email), listings(id, title, phone, whatsapp, email, address_line1, address_line2, landmark, pincode, city, state, country)")
        .order("created_at", { ascending: false }),
    ]);
    setPending((data || []) as Listing[]);
    setContactRequests((reqs || []) as AdminContactRequest[]);
    setLoading(false);
  }

  useEffect(() => {
    if (!authReady) return;
    if (!user || !isAdmin) {
      setLoading(false);
      return;
    }
    load();
  }, [authReady, user, isAdmin]);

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

  async function decideRequest(reqId: number, status: "approved" | "declined") {
    const supabase = createClient();
    const { error } = await supabase.from("contact_requests").update({ status }).eq("id", reqId);
    setMsg(error ? error.message : `Contact request #${reqId} marked ${status}.`);
    load();
  }

  if (!authReady || loading) {
    return <p className="text-sm text-slate-500">Checking admin access...</p>;
  }

  if (!user) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm max-w-md space-y-3">
        <h1 className="text-lg font-bold">Sign in required</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">Sign in with an admin account to review pending listings.</p>
        <Link
          href="/login?next=/admin"
          className="inline-block bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold px-4 py-2 rounded-xl"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-2xl p-6 shadow-sm max-w-md space-y-2">
        <h1 className="text-lg font-bold text-red-700 dark:text-red-400">Admin access required</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Your account does not have the <code>admin</code> role. Promote it in Supabase SQL Editor if needed.
        </p>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-xl font-bold mb-1">Admin Approval Queue</h1>
      <p className="text-xs text-slate-500 mb-4">Approving publishes to the web feed &amp; auto-posts to Telegram (without phone or exact flat number).</p>
      {msg && <div className="mb-4 p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">{msg}</div>}
      <div className="space-y-3">
        {pending.map((l) => (
          <div key={l.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex justify-between gap-4 flex-wrap">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="text-xs font-bold">
                #{l.id} &bull; #{l.channel_slug} &bull; {fmtINR(l.rent)}/mo (Deposit {fmtINR(l.deposit)})
              </div>
              <div className="font-bold text-sm">{l.title}</div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-slate-100">{roomLabel(l.room_type)}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100">{genderLabel(l.gender_pref)}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100">{furnishLabel(l.furnishing)}</span>
                <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 font-semibold">
                  {l.vacancies ?? 1} {(l.vacancies ?? 1) === 1 ? "Vacancy" : "Vacancies"}
                </span>
                {l.available_from && (
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                    From {l.available_from}
                  </span>
                )}
                <span className={`px-2 py-0.5 rounded font-semibold ${l.is_broker ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-800"}`}>
                  {l.is_broker ? "Broker" : "No Broker"}
                </span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">{l.description}</div>
              {l.listing_photos && l.listing_photos.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {l.listing_photos.map((photo) => (
                    <a key={photo.id} href={photo.public_url} target="_blank" rel="noreferrer">
                      <img src={photo.public_url} alt={l.title} className="w-20 h-16 object-cover rounded border border-slate-200" />
                    </a>
                  ))}
                </div>
              )}
              <div className="text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 space-y-1">
                <div><strong>Full Address:</strong> {formatFullAddress(l)}</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {l.phone && <span><strong>Phone:</strong> {l.phone}</span>}
                  {l.whatsapp && <span><strong>WhatsApp:</strong> {l.whatsapp}</span>}
                  {l.email && <span><strong>Email:</strong> {l.email}</span>}
                </div>
              </div>
              <div>
                <Link href={`/listings/${l.id}`} className="text-xs font-semibold text-teal-700 hover:underline">
                  View full listing →
                </Link>
              </div>
            </div>
            <div className="flex gap-2 items-start">
              <button onClick={() => approve(l.id)} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-green-600 text-white">✓ Approve &amp; Post TG</button>
              <button onClick={() => reject(l.id)} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-600 text-white">Reject</button>
            </div>
          </div>
        ))}
        {pending.length === 0 && <p className="text-sm text-slate-500">Approval queue is empty.</p>}
      </div>

      <h2 className="text-lg font-bold mt-8 mb-1">Contact &amp; Address Requests</h2>
      <p className="text-xs text-slate-500 mb-3">All seeker requests for owner phone numbers and exact addresses.</p>
      <div className="space-y-3">
        {contactRequests.map((r) => (
          <div key={r.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex justify-between gap-4 flex-wrap">
            <div className="space-y-1 text-xs min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold">Listing #{r.listing_id}</span>
                {r.listings?.title && <span className="text-slate-700 dark:text-slate-200 font-semibold">{r.listings.title}</span>}
                <span className={`uppercase font-bold px-2 py-0.5 rounded ${r.status === "approved" ? "bg-green-100 text-green-800 dark:bg-green-950/70 dark:text-green-300" : r.status === "declined" ? "bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"}`}>
                  {r.status}
                </span>
              </div>
              <div className="text-slate-700 dark:text-slate-300">
                <strong>Requested by:</strong> {r.profiles?.full_name || "Member"} ({r.profiles?.email || r.requester_id})
              </div>
              <div className="text-slate-600 dark:text-slate-400">
                <strong>Intro:</strong> &ldquo;{r.intro_message}&rdquo;
              </div>
              {r.listings && (
                <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-xl p-2.5 space-y-0.5">
                  <div><strong>Address:</strong> {formatFullAddress(r.listings)}</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                    {r.listings.phone && <span><strong>Phone:</strong> {r.listings.phone}</span>}
                    {r.listings.whatsapp && <span><strong>WhatsApp:</strong> {r.listings.whatsapp}</span>}
                    {r.listings.email && <span><strong>Email:</strong> {r.listings.email}</span>}
                  </div>
                </div>
              )}
            </div>
            {r.status === "pending" && (
              <div className="flex gap-2 items-start">
                <button onClick={() => decideRequest(r.id, "approved")} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-green-600 text-white">
                  Approve &amp; Share
                </button>
                <button onClick={() => decideRequest(r.id, "declined")} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-600 text-white">
                  Decline
                </button>
              </div>
            )}
          </div>
        ))}
        {contactRequests.length === 0 && <p className="text-sm text-slate-500">No contact requests yet.</p>}
      </div>
    </>
  );
}
