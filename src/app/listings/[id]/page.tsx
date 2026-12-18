"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { LocationMap } from "@/components/LocationMap";
import { SCAM_WARNING } from "@/lib/constants";
import { fmtINR, formatFullAddress, formatPublicAddress, furnishLabel, genderLabel, roomLabel } from "@/lib/format";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { ContactRequest, Listing } from "@/lib/types";

export default function ListingDetailPage() {
  const params = useParams();
  const id = Number(params?.id);
  const [listing, setListing] = useState<Listing | null>(null);
  const [myReq, setMyReq] = useState<ContactRequest | null>(null);
  const [canSee, setCanSee] = useState(false);
  const [intro, setIntro] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured() || !id) return;
    const supabase = createClient();
    supabase.from("listings").select("*, listing_photos(*)").eq("id", id).single().then(async ({ data }) => {
      if (!data) return;
      const row = data as Listing;
      setListing(row);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: prof } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      const isAdmin = prof?.role === "admin";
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
  }, [id]);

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
    return <AppShell><p className="text-sm text-slate-500">Loading listing...</p></AppShell>;
  }

  return (
    <AppShell>
      <div className="max-w-3xl space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-2xl font-extrabold">{fmtINR(listing.rent)} <span className="text-xs font-normal text-slate-500">/ mo</span></span>
            <span className="text-xs font-semibold text-slate-600">Deposit: {fmtINR(listing.deposit)}</span>
          </div>
          <h1 className="text-xl font-bold">{listing.title}</h1>
          {listing.listing_photos && listing.listing_photos.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {listing.listing_photos.map((photo) => (
                <a key={photo.id} href={photo.public_url} target="_blank" rel="noreferrer" className="block rounded-lg overflow-hidden border border-slate-200 aspect-video bg-slate-100">
                  <img src={photo.public_url} alt={listing.title} className="w-full h-full object-cover" />
                </a>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="px-2 py-0.5 rounded bg-slate-100">{roomLabel(listing.room_type)}</span>
            <span className="px-2 py-0.5 rounded bg-slate-100">{genderLabel(listing.gender_pref)}</span>
            <span className="px-2 py-0.5 rounded bg-slate-100">{furnishLabel(listing.furnishing)}</span>
          </div>
          <p className="text-sm text-slate-700">{listing.description}</p>
          <div className="text-sm bg-slate-50 p-3 rounded-lg">
            <strong>Address:</strong> {canSee ? formatFullAddress(listing) : formatPublicAddress(listing)}
            {!canSee && <span className="ml-2 text-xs text-teal-700 font-semibold">🔒 Exact flat hidden</span>}
          </div>
          <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 p-2.5 rounded-lg">
            ⚠️ {SCAM_WARNING}
          </div>

          {canSee ? (
            <div className="grid sm:grid-cols-3 gap-2 pt-2">
              {listing.phone && (
                <a href={`tel:${listing.phone}`} className="text-center text-sm font-semibold py-2 px-3 rounded-lg border border-slate-300 hover:bg-slate-50">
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
            <div className="text-xs bg-teal-50 text-teal-900 p-3 rounded-lg">Your contact request is waiting for approval.</div>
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
    </AppShell>
  );
}
