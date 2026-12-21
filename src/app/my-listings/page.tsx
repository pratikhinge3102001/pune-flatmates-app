"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AppShell";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { fmtINR } from "@/lib/format";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { ContactRequest, Listing } from "@/lib/types";

interface OwnerContactRequest extends ContactRequest {
  profiles?: { full_name: string; email: string; verified?: boolean } | null;
}

export default function MyListingsPage() {
  const { user, isVerified, authReady } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [requests, setRequests] = useState<OwnerContactRequest[]>([]);
  const [loading, setLoading] = useState(true);

  async function load(userId: string) {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = createClient();
    const { data: mine } = await supabase
      .from("listings")
      .select("*")
      .eq("owner_id", userId)
      .order("id", { ascending: false });
    const rows = (mine || []) as Listing[];
    setListings(rows);
    if (rows.length) {
      const { data: reqs } = await supabase
        .from("contact_requests")
        .select("*, profiles(full_name, email, verified)")
        .in(
          "listing_id",
          rows.map((r) => r.id)
        )
        .order("created_at", { ascending: false });
      setRequests((reqs || []) as OwnerContactRequest[]);
    } else {
      setRequests([]);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLoading(false);
      return;
    }
    load(user.id);
  }, [authReady, user]);

  async function markFilled(id: number) {
    if (!user) return;
    const supabase = createClient();
    await supabase.from("listings").update({ status: "filled" }).eq("id", id);
    load(user.id);
  }

  async function decide(reqId: number, status: "approved" | "declined") {
    if (!user) return;
    const supabase = createClient();
    await supabase.from("contact_requests").update({ status }).eq("id", reqId);
    load(user.id);
  }

  if (!authReady || loading) {
    return <p className="text-sm text-slate-500">Loading your listings...</p>;
  }

  if (!user) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm max-w-md space-y-3">
        <h1 className="text-lg font-bold">Sign in to view your listings</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Track your posted rooms and approve or decline incoming contact requests.
        </p>
        <Link
          href="/login?next=/my-listings"
          className="inline-block bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold px-4 py-2 rounded-xl"
        >
          Sign In / Sign Up
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <h1 className="text-xl font-bold">My Listings &amp; Contact Requests</h1>
        {isVerified && <VerifiedBadge />}
      </div>

      {requests.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 mb-5 shadow-sm">
          <h2 className="font-bold text-sm mb-2">Incoming Contact Requests</h2>
          <div className="divide-y dark:divide-slate-800">
            {requests.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-xs font-bold flex items-center gap-1.5 flex-wrap">
                    <span>Listing #{r.listing_id} &bull; {r.profiles?.full_name || "Seeker"} ({r.profiles?.email || "email hidden"})</span>
                    {r.profiles?.verified && <VerifiedBadge />}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">&ldquo;{r.intro_message}&rdquo;</div>
                </div>
                {r.status === "pending" ? (
                  <div className="flex gap-2">
                    <button onClick={() => decide(r.id, "approved")} className="text-xs font-semibold px-3 py-1 rounded-lg bg-green-600 text-white hover:bg-green-700 transition">Approve &amp; Share</button>
                    <button onClick={() => decide(r.id, "declined")} className="text-xs font-semibold px-3 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 transition">Decline</button>
                  </div>
                ) : (
                  <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{r.status}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3">
        {listings.map((l) => (
          <div key={l.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap shadow-sm hover:shadow-md transition">
            <div>
              <div className="flex gap-2 items-center mb-1 flex-wrap">
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{l.status}</span>
                <span className="text-xs font-semibold">#{l.channel_slug}</span>
                <span className="text-xs font-bold">{fmtINR(l.rent)}/mo</span>
                <span className="text-xs px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-semibold">
                  {l.vacancies ?? 1} {(l.vacancies ?? 1) === 1 ? "Vacancy" : "Vacancies"}
                </span>
                {l.available_from && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    From {l.available_from}
                  </span>
                )}
              </div>
              <div className="font-bold text-sm">{l.title}</div>
            </div>
            <div className="flex gap-2 items-center">
              <Link
                href={`/publish?edit=${l.id}`}
                className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                Edit
              </Link>
              {l.status !== "filled" && (
                <button onClick={() => markFilled(l.id)} className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white hover:opacity-90 transition">
                  Mark Filled
                </button>
              )}
            </div>
          </div>
        ))}
        {listings.length === 0 && <p className="text-sm text-slate-500">No listings submitted yet.</p>}
      </div>
    </>
  );
}
