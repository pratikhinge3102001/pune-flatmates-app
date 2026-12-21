"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/components/AppShell";
import { LocationMap } from "@/components/LocationMap";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { SCAM_WARNING } from "@/lib/constants";
import { fmtINR, formatFullAddress, formatPublicAddress, furnishLabel, genderLabel, roomLabel } from "@/lib/format";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { ContactRequest, Listing } from "@/lib/types";

export default function ListingDetailPage() {
  const params = useParams();
  const id = Number(params?.id);
  const { user, isAdmin, authReady } = useAuth();
  const [listing, setListing] = useState<Listing | null>(null);
  const [myReq, setMyReq] = useState<ContactRequest | null>(null);
  const [canSee, setCanSee] = useState(false);
  const [intro, setIntro] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured() || !id || !authReady) return;
    const supabase = createClient();
    supabase.from("listings").select("*, listing_photos(*), profiles!owner_id(full_name, verified)").eq("id", id).single().then(async ({ data }) => {
      if (!data) return;
      const row = data as Listing;
      setListing(row);
      if (!user) return;
      const isOwner = row.owner_id === user.id;
      if (isOwner || isAdmin || (!row.hide_contact && row.status !== "filled")) {
        setCanSee(true);
      }
      const { data: rq } = await supabase
        .from("contact_requests")
        .select("*")
        .eq("listing_id", id)
        .eq("requester_id", user.id)
        .maybeSingle();
      if (rq) {
        const reqRow = rq as ContactRequest;
        setMyReq(reqRow);
        if (reqRow.status === "approved" && row.status !== "filled") setCanSee(true);
      }
    });
  }, [id, authReady, user, isAdmin]);

  async function sendRequest() {
    setMsg("");
    const res = await fetch(`/api/listings/${id}/request-contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intro }),
    });
    const json = await res.json();
    if (!res.ok) setMsg(json.error || "Could not send request.");
    else {
      setMsg("Contact request sent! Poster will approve before sharing.");
      setMyReq({
        id: 0,
        listing_id: id,
        requester_id: "",
        intro_message: intro.trim(),
        status: "pending",
        created_at: new Date().toISOString(),
      });
    }
  }

  async function sendReport() {
    const res = await fetch(`/api/listings/${id}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Suspicious / Broker / Filled" }),
    });
    const json = await res.json();
    setMsg(res.ok ? "Report logged. 2+ reports auto-hide for Admin review." : json.error);
  }

  if (!listing) {
    return <p className="text-sm text-slate-500">Loading listing...</p>;
  }

  return (
    <div className="max-w-3xl space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-2xl font-extrabold">{fmtINR(listing.rent)} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/ mo</span></span>
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Deposit: {fmtINR(listing.deposit)}</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold">{listing.title}</h1>
            {listing.profiles?.verified && <VerifiedBadge />}
          </div>
          {listing.listing_photos && listing.listing_photos.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {listing.listing_photos.map((photo) => (
                <a key={photo.id} href={photo.public_url} target="_blank" rel="noreferrer" className="block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 aspect-video bg-slate-100 dark:bg-slate-800">
                  <img src={photo.public_url} alt={listing.title} className="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
                </a>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{roomLabel(listing.room_type)}</span>
            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{genderLabel(listing.gender_pref)}</span>
            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{furnishLabel(listing.furnishing)}</span>
            <span className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-semibold">
              {listing.vacancies ?? 1} {(listing.vacancies ?? 1) === 1 ? "Vacancy" : "Vacancies"}
            </span>
            {listing.available_from && (
              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium whitespace-nowrap">
                📅 Available from: {listing.available_from}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300">{listing.description}</p>
          <div className="text-sm bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl">
            <strong>Address:</strong> {canSee ? formatFullAddress(listing) : formatPublicAddress(listing)}
            {!canSee && <span className="ml-2 text-xs text-teal-700 dark:text-teal-400 font-semibold">🔒 Exact flat hidden</span>}
          </div>
          <div className="text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 p-2.5 rounded-xl">
            ⚠️ {SCAM_WARNING}
          </div>

          {canSee ? (
            <div className="grid sm:grid-cols-3 gap-2 pt-2">
              {listing.phone && (
                <a href={`tel:${listing.phone}`} className="text-center text-sm font-semibold py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
                  📞 Call: {listing.phone}
                </a>
              )}
              {listing.whatsapp && (
                <a href={`https://wa.me/${listing.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="text-center text-sm font-semibold py-2 px-3 rounded-lg bg-green-600 text-white hover:bg-green-700">
                  💬 WhatsApp: {listing.whatsapp}
                </a>
              )}
              {listing.email && (
                <a href={`mailto:${listing.email}`} className="text-center text-sm font-semibold py-2 px-3 rounded-lg bg-teal-600 text-white hover:bg-teal-700 truncate">
                  ✉️ {listing.email}
                </a>
              )}
            </div>
          ) : myReq?.status === "pending" ? (
            <div className="text-xs bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200 p-3 rounded-xl">Your contact request is waiting for approval.</div>
          ) : (
            <div className="space-y-2 pt-2">
              <textarea
                value={intro}
                onChange={(e) => setIntro(e.target.value)}
                rows={2}
                placeholder="Short intro: workplace/college & move-in date..."
                className="w-full border rounded-lg px-3 py-2 text-sm"
              />
              <button onClick={sendRequest} className="w-full bg-teal-600 hover:bg-teal-700 text-white font-semibold py-2.5 rounded-lg text-sm">
                🔒 Request Contact &amp; Exact Address
              </button>
            </div>
          )}

          <div className="pt-2 flex justify-end">
            <button onClick={sendReport} className="text-xs text-red-700 hover:underline">⚑ Report Listing</button>
          </div>
          {msg && <p className="text-xs text-slate-700 bg-slate-100 p-2 rounded">{msg}</p>}
        </div>

        <LocationMap
          title={listing.title}
          address={canSee ? formatFullAddress(listing) : formatPublicAddress(listing)}
          channelSlug={listing.channel_slug}
          latitude={listing.latitude}
          longitude={listing.longitude}
        />
      </div>
  );
}
