"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AiRiskBadge } from "@/components/AiRiskBadge";
import { useAuth } from "@/components/AppShell";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { CHANNELS } from "@/lib/constants";
import { fmtINR, formatFullAddress, furnishLabel, genderLabel, roomLabel } from "@/lib/format";
import {
  areaSlugToName,
  formatServicePrice,
  getServiceCategory,
  serviceModeLabel,
  type ServiceProvider,
  type ServiceReport,
} from "@/lib/services";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { parseTelegramPost, type ParsedTelegramDraft } from "@/lib/telegram-parser";
import type { ContactRequest, FurnishingType, GenderPref, Listing, Profile, RoomType } from "@/lib/types";

interface AdminUserRow extends Profile {
  created_at: string;
}

interface AdminContactRequest extends ContactRequest {
  profiles?: { full_name: string; email: string } | null;
  listings?: Pick<Listing, "id" | "title" | "phone" | "whatsapp" | "email" | "address_line1" | "address_line2" | "landmark" | "pincode" | "city" | "state" | "country"> | null;
}

export default function AdminPage() {
  const { user, isAdmin, authReady } = useAuth();
  const [adminTab, setAdminTab] = useState<"rooms" | "services">("rooms");
  const [pending, setPending] = useState<Listing[]>([]);
  const [allListings, setAllListings] = useState<Listing[]>([]);
  const [contactRequests, setContactRequests] = useState<AdminContactRequest[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [servicesList, setServicesList] = useState<ServiceProvider[]>([]);
  const [serviceReports, setServiceReports] = useState<ServiceReport[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [aiCheckKey, setAiCheckKey] = useState<string | null>(null);

  // Admin OSM Importer state
  const [osmLocality, setOsmLocality] = useState("Wakad");
  const [osmCategory, setOsmCategory] = useState("salon_barber");
  const [osmRadius, setOsmRadius] = useState(2000);
  const [osmLimit, setOsmLimit] = useState(20);
  const [osmReverseGeo, setOsmReverseGeo] = useState(false);
  const [osmBusy, setOsmBusy] = useState(false);

  async function handleOsmImport(e: React.FormEvent) {
    e.preventDefault();
    setOsmBusy(true);
    setMsg(`Fetching public OpenStreetMap shops for ${osmLocality}...`);
    try {
      const res = await fetch("/api/admin/import/osm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locality: osmLocality,
          category: osmCategory,
          radius_meters: osmRadius,
          limit: osmLimit,
          reverse_geocode: osmReverseGeo,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg(json.error || "OSM import failed.");
      } else {
        setMsg(
          `OSM Import done: fetched ${json.fetched}, inserted ${json.inserted} pending draft(s), skipped ${json.skipped_duplicates} duplicate(s)${
            json.reverse_geocoded ? `, reverse-geocoded ${json.reverse_geocoded}` : ""
          }.`
        );
        load();
      }
    } catch {
      setMsg("OSM import request failed.");
    } finally {
      setOsmBusy(false);
    }
  }

  async function rerunAiCheck(type: "room" | "service", id: string | number) {
    const key = `${type}:${id}`;
    setAiCheckKey(key);
    setMsg("Running AI scam & privacy check...");
    const res = await fetch("/api/ai/moderate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, id }),
    });
    const json = await res.json();
    setAiCheckKey(null);
    if (!res.ok) {
      setMsg(json.error || "AI check failed.");
    } else {
      setMsg(`AI Check complete: ${json.ai_risk_level?.toUpperCase() || "LOW"} risk.`);
      load();
    }
  }

  // Telegram Importer state
  const [importTab, setImportTab] = useState<"paste" | "public" | "bot">("paste");
  const [pasteText, setPasteText] = useState("");
  const [publicChannel, setPublicChannel] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [drafts, setDrafts] = useState<ParsedTelegramDraft[]>([]);
  const [broadcastImported, setBroadcastImported] = useState(false);

  async function load() {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = createClient();
    const [{ data }, { data: allData }, { data: reqs }, { data: usersData }, { data: svcData }, { data: svcRepData }] =
      await Promise.all([
        supabase
          .from("listings")
          .select("*, listing_photos(*)")
          .eq("status", "pending_review")
          .order("created_at", { ascending: false }),
        supabase
          .from("listings")
          .select("*, listing_photos(*)")
          .neq("status", "pending_review")
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("contact_requests")
          .select("*, profiles(full_name, email), listings(id, title, phone, whatsapp, email, address_line1, address_line2, landmark, pincode, city, state, country)")
          .order("created_at", { ascending: false }),
        supabase
          .from("profiles")
          .select("id, full_name, email, role, verified, is_banned, created_at")
          .order("created_at", { ascending: false }),
        supabase
          .from("service_providers")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("service_reports")
          .select("*, profiles(full_name, email), service_providers(id, business_name, status)")
          .order("created_at", { ascending: false }),
      ]);
    setPending((data || []) as Listing[]);
    setAllListings((allData || []) as Listing[]);
    setContactRequests((reqs || []) as AdminContactRequest[]);
    setUsersList((usersData || []) as AdminUserRow[]);
    setServicesList((svcData || []) as ServiceProvider[]);
    setServiceReports((svcRepData || []) as ServiceReport[]);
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

  async function moderateService(
    serviceId: string,
    action: "approve" | "reject" | "hide" | "toggle_verify" | "delete",
    isVerified?: boolean
  ) {
    if (action === "delete" && !window.confirm("Permanently delete this service provider? This cannot be undone.")) {
      return;
    }
    setMsg("Updating service...");
    const res = await fetch("/api/admin/services", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serviceId, action, isVerified }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(json.error || "Service moderation failed.");
    } else if (action === "approve") {
      const tgNote = json.telegram?.skipped
        ? "Telegram skipped (TELEGRAM_SERVICES_CHAT_ID not set)"
        : json.telegram?.ok
          ? `Telegram posted (#${json.telegram.messageId})`
          : json.telegram?.error || "Telegram skipped";
      setMsg(`Service approved & live! ${tgNote}`);
    } else if (action === "toggle_verify") {
      setMsg(`Service is now ${isVerified ? "verified" : "unverified"}.`);
    } else if (action === "delete") {
      setMsg("Service permanently deleted.");
    } else {
      setMsg(`Service marked hidden (${action}).`);
    }
    load();
  }

  async function deleteListingAdmin(listing: Listing) {
    if (!window.confirm(`Permanently delete listing #${listing.id} ("${listing.title}")?`)) return;
    const supabase = createClient();
    const paths = (listing.listing_photos || []).map((p) => p.storage_path).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from("listing-photos").remove(paths);
    }
    const { error } = await supabase.from("listings").delete().eq("id", listing.id);
    setMsg(error ? error.message : `Listing #${listing.id} permanently deleted.`);
    load();
  }

  async function deleteContactRequestAdmin(reqId: number) {
    if (!window.confirm(`Delete contact request #${reqId}?`)) return;
    const supabase = createClient();
    const { error } = await supabase.from("contact_requests").delete().eq("id", reqId);
    setMsg(error ? error.message : `Contact request #${reqId} deleted.`);
    load();
  }

  async function deleteServiceReportAdmin(reportId: string) {
    if (!window.confirm("Delete this service report?")) return;
    const supabase = createClient();
    const { error } = await supabase.from("service_reports").delete().eq("id", reportId);
    setMsg(error ? error.message : "Service report deleted.");
    load();
  }

  async function decideRequest(reqId: number, status: "approved" | "declined") {
    const supabase = createClient();
    const { error } = await supabase.from("contact_requests").update({ status }).eq("id", reqId);
    setMsg(error ? error.message : `Contact request #${reqId} marked ${status}.`);
    load();
  }

  async function toggleUserBanned(target: AdminUserRow) {
    if (user && target.id === user.id) {
      setMsg("You cannot disable your own admin account.");
      return;
    }
    const nextBanned = !target.is_banned;
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ is_banned: nextBanned })
      .eq("id", target.id);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg(`${target.email} is now ${nextBanned ? "disabled" : "enabled"}.`);
    load();
  }

  async function toggleUserVerified(target: AdminUserRow) {
    const nextVerified = !target.verified;
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ verified: nextVerified })
      .eq("id", target.id);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg(`${target.email} is now ${nextVerified ? "verified" : "unverified"}.`);
    load();
  }

  function handleParsePasted() {
    if (pasteText.trim().length < 15) {
      setMsg("Paste a Telegram post (at least 15 characters) to parse.");
      return;
    }
    const parsed = parseTelegramPost(pasteText, { sourceId: `paste-${Date.now()}` });
    setDrafts((prev) => [parsed, ...prev]);
    setPasteText("");
    setMsg("Parsed post into a draft below. Review and publish!");
  }

  async function handleFetchChannel() {
    setImportBusy(true);
    setMsg("Fetching public Telegram channel...");
    const res = await fetch("/api/admin/import-telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "fetch_public", channel: publicChannel }),
    });
    const json = await res.json();
    setImportBusy(false);
    if (!res.ok) {
      setMsg(json.error || "Failed to fetch public channel.");
      return;
    }
    setDrafts(json.drafts || []);
    setMsg(`Fetched ${(json.drafts || []).length} post(s) from public channel.`);
  }

  async function handleFetchBotUpdates() {
    setImportBusy(true);
    setMsg("Fetching recent bot updates...");
    const res = await fetch("/api/admin/import-telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "fetch_bot" }),
    });
    const json = await res.json();
    setImportBusy(false);
    if (!res.ok) {
      setMsg(json.error || "Failed to fetch bot updates.");
      return;
    }
    setDrafts(json.drafts || []);
    setMsg(`Fetched ${(json.drafts || []).length} message(s) from Telegram Bot.`);
  }

  function updateDraft(idx: number, patch: Partial<ParsedTelegramDraft>) {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  }

  async function saveDraft(idx: number, publishNow: boolean) {
    const draft = drafts[idx];
    if (!draft) return;
    setImportBusy(true);
    const res = await fetch("/api/admin/import-telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "publish_draft",
        draft,
        publishNow,
        broadcastToTelegram: publishNow && broadcastImported,
      }),
    });
    const json = await res.json();
    setImportBusy(false);
    if (!res.ok) {
      setMsg(json.error || "Failed to save imported listing.");
      return;
    }
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
    setMsg(
      publishNow
        ? `Published imported listing #${json.listing?.id} under your admin account!`
        : `Saved imported listing #${json.listing?.id} to Pending Review queue.`
    );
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

  const pendingServicesCount = servicesList.filter((s) => s.status === "pending_review").length;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-xl font-bold">Admin Moderation</h1>
          <p className="text-xs text-slate-500">Approve rooms/PGs, local services, contact requests, and user accounts.</p>
        </div>
        <div className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex p-1 rounded-xl bg-slate-200/80 dark:bg-slate-800 text-xs font-bold">
          <button
            type="button"
            onClick={() => setAdminTab("rooms")}
            className={`px-3 py-2 rounded-lg transition text-center ${
              adminTab === "rooms"
                ? "bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-sm"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            🏠 Rooms &amp; Users ({pending.length})
          </button>
          <button
            type="button"
            onClick={() => setAdminTab("services")}
            className={`px-3 py-2 rounded-lg transition text-center ${
              adminTab === "services"
                ? "bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-sm"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            🛠️ Services ({pendingServicesCount})
          </button>
        </div>
      </div>
      {msg && <div className="mb-4 p-3 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200">{msg}</div>}

      {adminTab === "services" ? (
        <div className="space-y-8">
          {/* OpenStreetMap Overpass Business Importer */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-sm space-y-3">
            <div>
              <h2 className="text-base font-bold">🗺️ Import Public Shops from OpenStreetMap (Overpass API)</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Fetches public OSM shops once per area/category and saves them as <strong>pending_review</strong> drafts (never auto-published; personal phone numbers are never exposed).
              </p>
            </div>
            <form onSubmit={handleOsmImport} className="grid sm:grid-cols-4 gap-2.5 text-xs items-end">
              <div>
                <label className="block font-semibold mb-1">Pune / PCMC Locality</label>
                <input
                  required
                  value={osmLocality}
                  onChange={(e) => setOsmLocality(e.target.value)}
                  placeholder="e.g., Wakad, Baner, Kothrud"
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">OSM Category</label>
                <select
                  value={osmCategory}
                  onChange={(e) => setOsmCategory(e.target.value)}
                  className="w-full border rounded-lg px-2.5 py-2"
                >
                  <option value="salon_barber">💇 Salon / Barber</option>
                  <option value="beauty_parlour">💅 Beauty Parlour</option>
                  <option value="tailor">🧵 Tailor</option>
                  <option value="laundry_ironing">🧺 Laundry / Ironing</option>
                  <option value="carpenter">🪚 Carpenter</option>
                  <option value="plumber">🔧 Plumber</option>
                  <option value="electrician">⚡ Electrician</option>
                  <option value="ac_appliance_repair">❄️ AC / Appliance Repair</option>
                  <option value="shop">🛠️ General Local Shops</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Radius (meters)</label>
                <input
                  type="number"
                  min={200}
                  max={5000}
                  value={osmRadius}
                  onChange={(e) => setOsmRadius(Number(e.target.value))}
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Max Results</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={osmLimit}
                  onChange={(e) => setOsmLimit(Number(e.target.value))}
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={osmReverseGeo}
                    onChange={(e) => setOsmReverseGeo(e.target.checked)}
                    className="accent-teal-600"
                  />
                  <span>Fill missing street/pincode via Nominatim reverse-geocode (throttled 1 req/s, max 10)</span>
                </label>
                <button
                  type="submit"
                  disabled={osmBusy}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold disabled:opacity-60 transition"
                >
                  {osmBusy ? "Importing..." : "Fetch OSM Drafts"}
                </button>
              </div>
            </form>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold">Services Queue &amp; Directory ({servicesList.length})</h2>
            {servicesList.length === 0 ? (
              <p className="text-sm text-slate-500">No local services submitted yet.</p>
            ) : (
              servicesList.map((s) => {
                const cat = getServiceCategory(s.category);
                return (
                  <div
                    key={s.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex justify-between gap-4 flex-wrap"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`uppercase font-bold px-2 py-0.5 rounded-full text-[10px] ${
                            s.status === "live"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                              : s.status === "hidden"
                                ? "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                          }`}
                        >
                          {s.status}
                        </span>
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {s.business_name}
                        </span>
                        {s.is_verified && <VerifiedBadge />}
                        {s.report_count > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300 font-bold text-[10px]">
                            ⚑ {s.report_count} report{s.report_count > 1 ? "s" : ""}
                          </span>
                        )}
                        {s.source_type && s.source_type !== "user" && (
                          <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300 font-bold text-[10px]">
                            {s.source_type}
                          </span>
                        )}
                      </div>
                      <AiRiskBadge
                        level={s.ai_risk_level}
                        reasons={s.ai_risk_reasons}
                        busy={aiCheckKey === `service:${s.id}`}
                        onRerun={() => rerunAiCheck("service", s.id)}
                      />
                      <div className="flex flex-wrap gap-2 text-slate-600 dark:text-slate-300">
                        <span>{cat.icon} {cat.label}</span>
                        <span>&bull; {formatServicePrice(s.starting_price, s.pricing_unit)}</span>
                        <span>&bull; {serviceModeLabel(s.service_mode)}</span>
                        <span>&bull; Areas: {(s.areas_served || []).map(areaSlugToName).join(", ") || s.city}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400">{s.description}</p>
                      <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-2.5 flex flex-wrap gap-x-4 gap-y-1">
                        {s.phone && <span><strong>Phone:</strong> {s.phone}</span>}
                        {s.whatsapp && <span><strong>WhatsApp:</strong> {s.whatsapp}</span>}
                        {s.address_line1 && <span><strong>Address:</strong> {s.address_line1}</span>}
                        <span><strong>Contact Privacy:</strong> {s.hide_contact ? "Hidden until approved" : "Public shop"}</span>
                      </div>
                      <div>
                        <Link href={`/services/${s.id}`} className="font-semibold text-teal-700 dark:text-teal-400 hover:underline">
                          View service page →
                        </Link>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 items-start shrink-0">
                      {s.status !== "live" && (
                        <button
                          type="button"
                          onClick={() => moderateService(s.id, "approve")}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-green-600 text-white hover:bg-green-700 transition"
                        >
                          ✓ Approve
                        </button>
                      )}
                      {s.status === "pending_review" && (
                        <button
                          type="button"
                          onClick={() => moderateService(s.id, "reject")}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 transition"
                        >
                          Reject
                        </button>
                      )}
                      {s.status === "live" && (
                        <button
                          type="button"
                          onClick={() => moderateService(s.id, "hide")}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-700 text-white hover:bg-slate-800 transition"
                        >
                          Hide
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => moderateService(s.id, "toggle_verify", !s.is_verified)}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                      >
                        {s.is_verified ? "Unverify" : "Verify"}
                      </button>
                      <button
                        type="button"
                        onClick={() => moderateService(s.id, "delete")}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold">Service Reports Queue ({serviceReports.length})</h2>
            {serviceReports.length === 0 ? (
              <p className="text-sm text-slate-500">No service reports yet.</p>
            ) : (
              serviceReports.map((rep) => (
                <div
                  key={rep.id}
                  className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/50 rounded-2xl p-4 shadow-sm text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-sm">
                      ⚑ {rep.service_providers?.business_name || rep.service_id}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-400">
                        {new Date(rep.created_at).toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteServiceReportAdmin(rep.id)}
                        className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
                      >
                        Delete Report
                      </button>
                    </div>
                  </div>
                  <div className="text-red-700 dark:text-red-300 font-semibold">
                    Reason: {rep.reason}
                  </div>
                  <div className="text-slate-500">
                    Reported by: {rep.profiles?.full_name || "Member"} ({rep.profiles?.email || rep.reporter_id})
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      ) : (
      <>
      {/* Free Telegram Importer */}
      <section className="mb-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">Import from Telegram (Free)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Paste raw Telegram post text, fetch a public <code>t.me/s/...</code> channel, or pull Bot updates.
            </p>
          </div>
          <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={broadcastImported}
              onChange={(e) => setBroadcastImported(e.target.checked)}
              className="accent-teal-600"
            />
            <span>Also broadcast published imports to TG</span>
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold w-fit">
          <button
            type="button"
            onClick={() => setImportTab("paste")}
            className={`px-3 py-1.5 rounded-lg transition ${importTab === "paste" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
          >
            Paste Post Text
          </button>
          <button
            type="button"
            onClick={() => setImportTab("public")}
            className={`px-3 py-1.5 rounded-lg transition ${importTab === "public" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
          >
            Public Channel (t.me/s/...)
          </button>
          <button
            type="button"
            onClick={() => setImportTab("bot")}
            className={`px-3 py-1.5 rounded-lg transition ${importTab === "bot" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
          >
            Bot Updates (getUpdates)
          </button>
        </div>

        {importTab === "paste" && (
          <div className="space-y-2">
            <textarea
              rows={4}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Paste any Telegram flatmate post here (e.g. '1 vacancy in 3BHK Wakad, Rent 14k, Deposit 28k, Male, Fully furnished, No brokerage, Contact 98xxxxxxxx')..."
              className="w-full border rounded-xl px-3 py-2 text-xs md:text-sm"
            />
            <button
              type="button"
              onClick={handleParsePasted}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition"
            >
              Parse Post →
            </button>
          </div>
        )}

        {importTab === "public" && (
          <div className="flex flex-wrap gap-2">
            <input
              value={publicChannel}
              onChange={(e) => setPublicChannel(e.target.value)}
              placeholder="Channel username or URL (e.g. pune_flatmates or https://t.me/s/pune_flatmates)"
              className="flex-1 min-w-[240px] border rounded-xl px-3 py-2 text-xs md:text-sm"
            />
            <button
              type="button"
              disabled={importBusy}
              onClick={handleFetchChannel}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold disabled:opacity-60 transition"
            >
              {importBusy ? "Fetching..." : "Fetch Public Posts"}
            </button>
          </div>
        )}

        {importTab === "bot" && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Pulls recent messages from groups/channels where your configured Telegram Bot is a member/admin.
            </p>
            <button
              type="button"
              disabled={importBusy}
              onClick={handleFetchBotUpdates}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold disabled:opacity-60 transition"
            >
              {importBusy ? "Fetching..." : "Fetch Bot Updates"}
            </button>
          </div>
        )}

        {drafts.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Parsed Drafts ({drafts.length}) — review &amp; edit before posting:
            </div>
            {drafts.map((d, idx) => (
              <div
                key={d.sourceId || idx}
                className="border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 bg-slate-50 dark:bg-slate-800/60 space-y-2.5 text-xs"
              >
                <div className="grid sm:grid-cols-3 gap-2">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold mb-0.5">Title</label>
                    <input
                      value={d.title}
                      onChange={(e) => updateDraft(idx, { title: e.target.value })}
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-0.5">Category</label>
                    <select
                      value={d.listing_category}
                      onChange={(e) => updateDraft(idx, { listing_category: e.target.value as "flat" | "pg" })}
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    >
                      <option value="flat">🏢 Flat / Room</option>
                      <option value="pg">🛏️ PG / Hostel</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-0.5">Area / Locality</label>
                    <input
                      value={d.area_name}
                      onChange={(e) => updateDraft(idx, { area_name: e.target.value })}
                      placeholder="e.g., Wakad, Koregaon Park"
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-0.5">Rent (₹)</label>
                    <input
                      type="number"
                      value={d.rent}
                      onChange={(e) => updateDraft(idx, { rent: Number(e.target.value) })}
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-0.5">Deposit (₹)</label>
                    <input
                      type="number"
                      value={d.deposit}
                      onChange={(e) => updateDraft(idx, { deposit: Number(e.target.value) })}
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-0.5">Vacancies</label>
                    <input
                      type="number"
                      min={1}
                      value={d.vacancies}
                      onChange={(e) => updateDraft(idx, { vacancies: Number(e.target.value) })}
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-0.5">Room Type</label>
                    <select
                      value={d.room_type}
                      onChange={(e) => updateDraft(idx, { room_type: e.target.value as RoomType })}
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    >
                      <option value="private">Private</option>
                      <option value="master">Master</option>
                      <option value="shared">Shared</option>
                      <option value="full_flat">Full Flat</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-0.5">Gender</label>
                    <select
                      value={d.gender_pref}
                      onChange={(e) => updateDraft(idx, { gender_pref: e.target.value as GenderPref })}
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    >
                      <option value="any">Any</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-0.5">Furnishing</label>
                    <select
                      value={d.furnishing}
                      onChange={(e) => updateDraft(idx, { furnishing: e.target.value as FurnishingType })}
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    >
                      <option value="semi_furnished">Semi-Furnished</option>
                      <option value="fully_furnished">Fully Furnished</option>
                      <option value="unfurnished">Unfurnished</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-0.5">Phone / WhatsApp</label>
                    <input
                      value={d.phone}
                      onChange={(e) => updateDraft(idx, { phone: e.target.value, whatsapp: e.target.value })}
                      placeholder="Optional"
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold mb-0.5">Address</label>
                    <input
                      value={d.address_line1}
                      onChange={(e) => updateDraft(idx, { address_line1: e.target.value })}
                      placeholder="Society / Street / Area"
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-0.5">Landmark (Optional)</label>
                    <input
                      value={d.landmark}
                      onChange={(e) => updateDraft(idx, { landmark: e.target.value })}
                      placeholder="e.g., Koregaon Park"
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <label className="flex items-center gap-1.5 pt-4 font-semibold">
                    <input
                      type="checkbox"
                      checked={d.is_broker}
                      onChange={(e) => updateDraft(idx, { is_broker: e.target.checked })}
                      className="accent-teal-600"
                    />
                    <span>Brokerage</span>
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={d.description}
                  onChange={(e) => updateDraft(idx, { description: e.target.value })}
                  className="w-full border rounded-lg px-2.5 py-1.5"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={importBusy}
                    onClick={() => saveDraft(idx, true)}
                    className="px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white font-semibold"
                  >
                    ✓ Publish Now
                  </button>
                  <button
                    type="button"
                    disabled={importBusy}
                    onClick={() => saveDraft(idx, false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white font-semibold"
                  >
                    Save to Pending
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 font-semibold"
                  >
                    Discard
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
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
              <AiRiskBadge
                level={l.ai_risk_level}
                reasons={l.ai_risk_reasons}
                busy={aiCheckKey === `room:${l.id}`}
                onRerun={() => rerunAiCheck("room", l.id)}
              />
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
            <div className="flex flex-wrap gap-2 items-start">
              <button onClick={() => approve(l.id)} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-green-600 text-white">✓ Approve &amp; Post TG</button>
              <button onClick={() => reject(l.id)} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-600 text-white">Reject</button>
              <button onClick={() => deleteListingAdmin(l)} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40">Delete</button>
            </div>
          </div>
        ))}
        {pending.length === 0 && <p className="text-sm text-slate-500">Approval queue is empty.</p>}
      </div>

      <h2 className="text-lg font-bold mt-8 mb-1">All Other Flat &amp; PG Listings ({allListings.length})</h2>
      <p className="text-xs text-slate-500 mb-3">Published, filled, or rejected listings — delete any listing permanently.</p>
      <div className="space-y-2.5">
        {allListings.map((l) => (
          <div key={l.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-sm flex items-center justify-between gap-3 flex-wrap text-xs">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="uppercase font-bold px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800">{l.status}</span>
                <span className="font-bold text-sm text-slate-900 dark:text-white">#{l.id} {l.title}</span>
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                #{l.area_name || l.channel_slug} &bull; {fmtINR(l.rent)}/mo
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link href={`/listings/${l.id}`} className="font-semibold text-teal-700 dark:text-teal-400 hover:underline px-2 py-1">
                View
              </Link>
              <button
                type="button"
                onClick={() => deleteListingAdmin(l)}
                className="font-semibold px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
        {allListings.length === 0 && <p className="text-sm text-slate-500">No published or archived listings yet.</p>}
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
            <div className="flex flex-wrap gap-2 items-start">
              {r.status === "pending" && (
                <>
                  <button onClick={() => decideRequest(r.id, "approved")} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-green-600 text-white">
                    Approve &amp; Share
                  </button>
                  <button onClick={() => decideRequest(r.id, "declined")} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-600 text-white">
                    Decline
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => deleteContactRequestAdmin(r.id)}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
        {contactRequests.length === 0 && <p className="text-sm text-slate-500">No contact requests yet.</p>}
      </div>

      {/* Users Management */}
      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h2 className="text-lg font-bold">Users ({usersList.length})</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            View registered users, toggle verified badge, or disable/enable accounts.
          </p>
        </div>
        <input
          value={userSearch}
          onChange={(e) => setUserSearch(e.target.value)}
          placeholder="Search by name or email..."
          className="border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs w-full sm:w-64"
        />
      </div>
      <div className="space-y-2.5">
        {usersList
          .filter((u) => {
            const q = userSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              u.full_name.toLowerCase().includes(q) ||
              u.email.toLowerCase().includes(q)
            );
          })
          .map((u) => {
            const isSelf = user?.id === u.id;
            return (
              <div
                key={u.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3 flex-wrap"
              >
                <div className="space-y-1 text-xs min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">{u.full_name}</span>
                    <span className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${u.role === "admin" ? "bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300" : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
                      {u.role}
                    </span>
                    {u.verified && (
                      <span className="px-2 py-0.5 rounded-full font-bold text-[10px] bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
                        Verified
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${u.is_banned ? "bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"}`}>
                      {u.is_banned ? "Disabled" : "Active"}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-400">
                    {u.email} &bull; Joined {new Date(u.created_at).toLocaleDateString()}
                  </div>
                </div>
                <div className="flex gap-2 items-center">
                  <button
                    type="button"
                    onClick={() => toggleUserVerified(u)}
                    className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                  >
                    {u.verified ? "Unverify" : "Verify"}
                  </button>
                  <button
                    type="button"
                    disabled={isSelf}
                    onClick={() => toggleUserBanned(u)}
                    className={`text-xs font-semibold px-3 py-1.5 rounded-xl text-white transition disabled:opacity-40 ${
                      u.is_banned
                        ? "bg-emerald-600 hover:bg-emerald-700"
                        : "bg-red-600 hover:bg-red-700"
                    }`}
                  >
                    {u.is_banned ? "Enable User" : "Disable User"}
                  </button>
                </div>
              </div>
            );
          })}
        {usersList.length === 0 && <p className="text-sm text-slate-500">No users found.</p>}
      </div>
      </>
      )}
    </>
  );
}
