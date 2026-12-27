"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/components/AppShell";
import { LocationMap } from "@/components/LocationMap";
import { ShareButton } from "@/components/ShareButton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { PG_MEAL_OPTIONS, PG_RULES_LIST, PG_SERVICES_LIST, SCAM_WARNING } from "@/lib/constants";
import { fmtINR, fmtListingDeposit, fmtListingRent, formatFullAddress, formatPublicAddress, furnishLabel, genderLabel, pgOccupantLabel, pgSharingLabel, roomLabel } from "@/lib/format";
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
  const [fairRentBusy, setFairRentBusy] = useState(false);
  const [fairRentErr, setFairRentErr] = useState("");
  const [fairRentRes, setFairRentRes] = useState<{
    verdict: string;
    estimated_range: string;
    summary: string;
    tips: string[];
  } | null>(null);
  const [introBusy, setIntroBusy] = useState(false);

  async function runFairRentCheck() {
    if (!listing || !user) return;
    setFairRentErr("");
    setFairRentBusy(true);
    try {
      const res = await fetch("/api/ai/fair-rent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingId: listing.id }),
      });
      const json = await res.json();
      if (!res.ok) setFairRentErr(json.error || "Could not run Fair-Rent check.");
      else setFairRentRes(json.result);
    } catch {
      setFairRentErr("Could not reach AI Fair-Rent Checker.");
    } finally {
      setFairRentBusy(false);
    }
  }

  async function writeIntroWithAi() {
    if (!listing || !user) return;
    setIntroBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/ai/write-intro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "listing",
          title: listing.title,
          area: listing.area_name || listing.channel_slug,
          userNote: intro,
        }),
      });
      const json = await res.json();
      if (!res.ok) setMsg(json.error || "Could not generate intro.");
      else if (json.message) setIntro(json.message);
    } catch {
      setMsg("Could not reach AI Intro Writer.");
    } finally {
      setIntroBusy(false);
    }
  }

  useEffect(() => {
    if (!isSupabaseConfigured() || !id || !authReady) return;
    const supabase = createClient();
    supabase.from("listings").select("*, listing_photos(*), profiles!owner_id(full_name, verified)").eq("id", id).single().then(async ({ data }) => {
      if (!data) return;
      const row = data as Listing;
      setListing(row);
      const isOpenPg = row.listing_category === "pg" && row.status !== "filled";
      if (isOpenPg) {
        setCanSee(true);
      }
      if (!user) return;
      const isOwner = row.owner_id === user.id;
      if (isOwner || isAdmin || isOpenPg) {
        setCanSee(true);
      }
      if (row.listing_category !== "pg") {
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
    <div className="max-w-3xl mx-auto space-y-4">
        <a
          href="/"
          className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
        >
          ← Back to Flats &amp; PGs
        </a>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            {listing.listing_category === "pg" && (!listing.rent || listing.rent <= 0) ? (
              <span className="text-xl font-extrabold text-teal-700 dark:text-teal-300">Rent Varies</span>
            ) : (
              <span className="text-2xl font-extrabold">{fmtINR(listing.rent)} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/ mo</span></span>
            )}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Deposit: {fmtListingDeposit(listing.deposit, listing.listing_category)}</span>
              <ShareButton
                title={listing.title}
                text={`${listing.listing_category === "pg" ? "PG" : "Flat/Room"} in ${listing.area_name || listing.channel_slug} — ${fmtListingRent(listing.rent, listing.listing_category)}: ${listing.title}`}
                path={`/listings/${listing.id}`}
              />
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold">{listing.title}</h1>
            {listing.profiles?.verified && <VerifiedBadge />}
          </div>

          {/* AI Fair-Rent & Deal Checker (Logged-in users only) */}
          <div className="rounded-xl border border-teal-200/80 dark:border-teal-900/70 bg-teal-50/40 dark:bg-teal-950/20 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-teal-900 dark:text-teal-200">
                💰 AI Fair-Rent &amp; Deal Checker
              </span>
              {!user ? (
                <a
                  href={`/login?next=/listings/${id}`}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-teal-600 text-white hover:bg-teal-700 transition"
                >
                  🔒 Sign in to check rent
                </a>
              ) : (
                <button
                  type="button"
                  disabled={fairRentBusy}
                  onClick={runFairRentCheck}
                  className="text-[11px] font-bold px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50 transition"
                >
                  {fairRentBusy ? "Analyzing..." : fairRentRes ? "Re-check with AI" : "✨ Is this rent fair?"}
                </button>
              )}
            </div>
            {fairRentErr && <p className="text-xs text-red-700 dark:text-red-300">{fairRentErr}</p>}
            {fairRentRes && (
              <div className="space-y-1.5 text-xs pt-1 border-t border-teal-200/60 dark:border-teal-800/60">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold ${
                      fairRentRes.verdict === "Great Deal"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : fairRentRes.verdict === "Suspiciously Low" || fairRentRes.verdict === "Slightly High"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          : "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"
                    }`}
                  >
                    {fairRentRes.verdict}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300 font-semibold">
                    Est. Market Range: {fairRentRes.estimated_range}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">{fairRentRes.summary}</p>
                {fairRentRes.tips.length > 0 && (
                  <ul className="list-disc pl-4 text-slate-600 dark:text-slate-400 space-y-0.5">
                    {fairRentRes.tips.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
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
            {listing.listing_category === "pg" ? (
              <>
                <span className="px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 font-semibold">
                  🛏️ PG &bull; {pgSharingLabel(listing.pg_sharing)}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  {pgOccupantLabel(listing.pg_occupant)}
                </span>
              </>
            ) : (
              <>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{roomLabel(listing.room_type)}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{furnishLabel(listing.furnishing)}</span>
              </>
            )}
            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{genderLabel(listing.gender_pref)}</span>
            <span className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-semibold">
              {listing.vacancies ?? 1} {(listing.vacancies ?? 1) === 1 ? "Vacancy" : "Vacancies"}
            </span>
            {listing.available_from && (
              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium whitespace-nowrap">
                📅 Available from: {listing.available_from}
              </span>
            )}
            {listing.listing_category === "pg" && listing.pg_gate_closing && (
              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium whitespace-nowrap">
                🕒 Gate: {listing.pg_gate_closing}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300">{listing.description}</p>

          {listing.listing_category === "pg" && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-3">
              {listing.pg_room_options && listing.pg_room_options.length > 0 && (
                <div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    🛏️ Sharing, Rent &amp; Deposit Options
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {listing.pg_room_options.map((opt, idx) => (
                      <div
                        key={`${opt.sharing}-${idx}`}
                        className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-bold text-purple-800 dark:text-purple-300">
                          {pgSharingLabel(opt.sharing)}
                        </span>
                        <div className="text-right">
                          <div className="font-extrabold text-slate-900 dark:text-white">
                            {fmtINR(opt.rent)}/mo
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Deposit: {fmtINR(opt.deposit)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  🍽️ Food &amp; Meals
                </div>
                {listing.pg_food_included ? (
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-semibold">
                      Meals Included
                    </span>
                    {(listing.pg_meals || []).map((mid) => {
                      const meal = PG_MEAL_OPTIONS.find((m) => m.id === mid);
                      return meal ? (
                        <span key={mid} className="px-2.5 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          {meal.label}
                        </span>
                      ) : null;
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Food not included in rent</p>
                )}
              </div>

              {listing.pg_services && listing.pg_services.length > 0 && (
                <div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    ✨ PG Services &amp; Amenities
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {listing.pg_services.map((sid) => {
                      const srv = PG_SERVICES_LIST.find((s) => s.id === sid);
                      return srv ? (
                        <span key={sid} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-medium">
                          <span>{srv.icon}</span>
                          <span>{srv.label}</span>
                        </span>
                      ) : null;
                    })}
                  </div>
                </div>
              )}

              {listing.pg_rules && listing.pg_rules.length > 0 && (
                <div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    📋 House Rules
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {listing.pg_rules.map((rid) => {
                      const rule = PG_RULES_LIST.find((r) => r.id === rid);
                      return rule ? (
                        <span key={rid} className="px-2.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-medium">
                          {rule.label}
                        </span>
                      ) : null;
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="text-sm bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl">
            <strong>Address:</strong> {canSee ? formatFullAddress(listing) : formatPublicAddress(listing)}
            {!canSee && <span className="ml-2 text-xs text-teal-700 dark:text-teal-400 font-semibold">🔒 Exact flat hidden</span>}
          </div>
          <div className="text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 p-2.5 rounded-xl">
            ⚠️ {SCAM_WARNING}
          </div>

          {/* Secure In-App Chat CTA (Safer than Telegram — no phone number exposed) */}
          <div className="rounded-xl bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/50 dark:to-teal-950/50 border border-emerald-200 dark:border-emerald-800 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                <span>🛡️</span>
                <span>Secure In-App Chat (Safer Than Telegram)</span>
              </div>
              <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/85">
                Message the publisher directly inside IndiaSettle with live anti-scam alerts — without sharing your phone number or Telegram handle.
              </p>
            </div>
            {user && user.id === listing.owner_id ? (
              <a
                href="/chat"
                className="shrink-0 text-center text-xs font-bold px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition"
              >
                💬 Open Chat Inbox
              </a>
            ) : (
              <a
                href={user ? `/chat?listing=${listing.id}` : `/login?next=${encodeURIComponent(`/chat?listing=${listing.id}`)}`}
                className="shrink-0 text-center text-xs font-bold px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition"
              >
                💬 {user ? "Chat Securely In-App" : "Sign In to Chat Securely"}
              </a>
            )}
          </div>

          {canSee ? (() => {
            const realEmail =
              listing.email && !listing.email.toLowerCase().endsWith("@punesettle.local") && !listing.email.toLowerCase().endsWith("@indiasettle.local")
                ? listing.email
                : null;
            const hasAnyContact = Boolean(listing.phone || listing.whatsapp || realEmail);
            return hasAnyContact ? (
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
                {realEmail && (
                  <a href={`mailto:${realEmail}`} className="text-center text-sm font-semibold py-2 px-3 rounded-lg bg-teal-600 text-white hover:bg-teal-700 truncate">
                    ✉️ {realEmail}
                  </a>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                No phone or email listed for this property yet — check the address or map above.
              </p>
            );
          })() : !user ? (
            <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 flex items-center justify-between gap-3 flex-wrap">
              <span className="text-xs text-teal-900 dark:text-teal-200 font-medium">
                Sign in to request contact details &amp; exact flat address from the poster.
              </span>
              <a
                href={`/login?next=/listings/${id}`}
                className="text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition"
              >
                Sign In
              </a>
            </div>
          ) : myReq?.status === "pending" ? (
            <div className="text-xs bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200 p-3 rounded-xl">Your contact request is waiting for approval.</div>
          ) : (
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Your intro message
                </span>
                <button
                  type="button"
                  disabled={introBusy}
                  onClick={writeIntroWithAi}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 hover:bg-teal-100 disabled:opacity-50 transition"
                >
                  {introBusy ? "Writing..." : "✨ Write Intro with AI"}
                </button>
              </div>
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
