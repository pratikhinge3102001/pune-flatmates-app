"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { LocationMap } from "@/components/LocationMap";
import { CHANNELS } from "@/lib/constants";
import { fmtINR, formatPublicAddress, furnishLabel, genderLabel, roomLabel } from "@/lib/format";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Listing } from "@/lib/types";

export default function HomePage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [area, setArea] = useState("all");
  const [gender, setGender] = useState("all");
  const [noBrokerOnly, setNoBrokerOnly] = useState(false);
  const [maxRent, setMaxRent] = useState(40000);
  const [mapListing, setMapListing] = useState<Listing | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (data.user) {
        setUserEmail(data.user.email ?? null);
        const { data: prof } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
        setIsAdmin(prof?.role === "admin");
      }
    });
    supabase
      .from("listings")
      .select("*, listing_photos(*)")
      .eq("status", "published")
      .order("approved_at", { ascending: false })
      .then(({ data }) => {
        if (data) setListings(data as Listing[]);
        setLoading(false);
      });
  }, []);

  const filtered = listings.filter((l) => {
    if (area !== "all" && l.channel_slug !== area) return false;
    if (gender !== "all" && l.gender_pref !== gender && l.gender_pref !== "any") return false;
    if (noBrokerOnly && l.is_broker) return false;
    if (l.rent > maxRent) return false;
    return true;
  });

  return (
    <AppShell isAdmin={isAdmin} userEmail={userEmail}>
      <div className="mb-4">
        <h1 className="text-xl font-bold text-slate-900">#pune-pcmc-flatmates</h1>
        <p className="text-xs text-slate-500">Single unified channel — Admin-approved listings with privacy-first contact sharing.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-3 mb-4 flex flex-wrap gap-2 items-center shadow-sm">
        <select value={area} onChange={(e) => setArea(e.target.value)} className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm">
          <option value="all">All Pune &amp; PCMC Areas</option>
          {CHANNELS.map((c) => (
            <option key={c.slug} value={c.slug}>{c.name}</option>
          ))}
        </select>
        <select value={gender} onChange={(e) => setGender(e.target.value)} className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm">
          <option value="all">Any Gender</option>
          <option value="male">Male Only</option>
          <option value="female">Female Only</option>
        </select>
        <select value={maxRent} onChange={(e) => setMaxRent(Number(e.target.value))} className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm">
          <option value={40000}>Any Rent</option>
          <option value={12000}>Up to ₹12,000</option>
          <option value={15000}>Up to ₹15,000</option>
          <option value={20000}>Up to ₹20,000</option>
          <option value={30000}>Up to ₹30,000</option>
        </select>
        <label className="flex items-center gap-1.5 text-sm px-2.5 py-1.5 border border-slate-300 rounded-lg cursor-pointer">
          <input type="checkbox" checked={noBrokerOnly} onChange={(e) => setNoBrokerOnly(e.target.checked)} />
          No Broker
        </label>
      </div>

      {mapListing && (
        <LocationMap
          title={mapListing.title}
          address={formatPublicAddress(mapListing)}
          channelSlug={mapListing.channel_slug}
          latitude={mapListing.latitude}
          longitude={mapListing.longitude}
          onClose={() => setMapListing(null)}
        />
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading listings...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center text-sm text-slate-500">
          {isSupabaseConfigured()
            ? "No approved listings yet. Post a room and approve it in Admin!"
            : "Connect Supabase in .env.local to load live listings."}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((l) => {
            const cover = l.listing_photos?.[0]?.public_url;
            return (
            <article key={l.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col gap-2">
              {cover && (
                <img
                  src={cover}
                  alt={l.title}
                  className="w-full h-40 object-cover rounded-lg border border-slate-100"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-900 text-white">#{l.channel_slug}</span>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${l.is_broker ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-800"}`}>
                  {l.is_broker ? "Broker" : "No Broker"}
                </span>
              </div>
              <div className="text-lg font-extrabold">{fmtINR(l.rent)} <span className="text-xs font-normal text-slate-500">/ mo</span></div>
              <h2 className="font-bold text-sm leading-snug">{l.title}</h2>
              <p className="text-xs text-slate-500">📍 {formatPublicAddress(l)}</p>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-slate-100">{roomLabel(l.room_type)}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100">{genderLabel(l.gender_pref)}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100">{furnishLabel(l.furnishing)}</span>
              </div>
              <div className="mt-auto pt-3 border-t border-slate-100 flex gap-2">
                <button
                  onClick={() => setMapListing(l)}
                  className="flex-1 text-xs font-semibold py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50"
                >
                  📍 Map
                </button>
                <Link
                  href={`/listings/${l.id}`}
                  className="flex-1 text-center text-xs font-semibold py-1.5 rounded-lg bg-teal-600 text-white hover:bg-teal-700"
                >
                  View Details
                </Link>
              </div>
            </article>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
