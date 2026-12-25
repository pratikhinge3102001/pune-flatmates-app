"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AppShell";
import { ServiceSeekersTab } from "@/components/ServiceSeekersTab";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { fmtINR, fmtListingRent, genderLabel, roomLabel } from "@/lib/format";
import { areaSlugToName } from "@/lib/services";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { GenderPref, RoomType, SeekerProfile } from "@/lib/types";

export default function SeekersPage() {
  const { user, userEmail, isAdmin, isBanned, authReady } = useAuth();
  const [seekerTab, setSeekerTab] = useState<"rooms" | "services">("rooms");
  const [serviceSeekersCount, setServiceSeekersCount] = useState<number | null>(null);
  const [seekers, setSeekers] = useState<SeekerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [hasProfile, setHasProfile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [matchBusy, setMatchBusy] = useState(false);
  const [matchErr, setMatchErr] = useState("");
  const [aiMatches, setAiMatches] = useState<
    Array<{
      listing: {
        id: number;
        title: string;
        listing_category: string;
        area_name?: string | null;
        channel_slug: string;
        rent: number;
        room_type: string;
      };
      reason: string;
    }>
  >([]);

  async function runAiRoomMatch() {
    if (!user) return;
    setMatchErr("");
    setMatchBusy(true);
    try {
      const res = await fetch("/api/ai/match-rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredAreas: form.preferred_areas_input || filterAreaQuery || "Pune",
          maxBudget: form.max_budget || 15000,
          roomType: form.room_type || "any",
          gender: form.gender || "any",
          about: form.about || "",
        }),
      });
      const json = await res.json();
      if (!res.ok) setMatchErr(json.error || "Could not find AI matches.");
      else {
        setAiMatches(json.matches || []);
        if ((json.matches || []).length === 0) {
          setMatchErr(json.note || "No matching live rooms found right now.");
        }
      }
    } catch {
      setMatchErr("Could not reach AI Room Matcher.");
    } finally {
      setMatchBusy(false);
    }
  }

  // Filters for publishers
  const [filterAreaQuery, setFilterAreaQuery] = useState("");
  const [filterRoom, setFilterRoom] = useState("all");
  const [minBudgetFilter, setMinBudgetFilter] = useState(0);

  // My seeker profile form
  const [form, setForm] = useState({
    full_name: "",
    preferred_areas_input: "",
    max_budget: 15000,
    room_type: "private" as RoomType,
    gender: "any" as GenderPref,
    move_in_date: "",
    about: "",
    phone: "",
    whatsapp: "",
    email: "",
    is_active: true,
  });

  async function loadSeekers() {
    if (!isSupabaseConfigured() || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("seeker_profiles")
      .select("*, profiles!user_id(verified)")
      .order("updated_at", { ascending: false });

    if (!error && data) {
      const rows = data as SeekerProfile[];
      setSeekers(rows.filter((r) => r.is_active));
      const mine = rows.find((r) => r.user_id === user.id);
      if (mine) {
        setHasProfile(true);
        setForm({
          full_name: mine.full_name,
          preferred_areas_input: (mine.preferred_areas || []).map(areaSlugToName).join(", "),
          max_budget: mine.max_budget,
          room_type: mine.room_type,
          gender: mine.gender,
          move_in_date: mine.move_in_date || "",
          about: mine.about,
          phone: mine.phone || "",
          whatsapp: mine.whatsapp || "",
          email: mine.email || "",
          is_active: mine.is_active,
        });
      } else {
        setHasProfile(false);
        setForm((prev) => ({
          ...prev,
          email: prev.email || userEmail || "",
        }));
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLoading(false);
      return;
    }
    loadSeekers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    if (!user || isBanned) return;

    if (!form.phone.trim() && !form.whatsapp.trim() && !form.email.trim()) {
      setErr("Add at least one contact method (Phone, WhatsApp, or Email) so publishers can reach you.");
      return;
    }

    const parsedAreas = form.preferred_areas_input
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean);

    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.from("seeker_profiles").upsert({
      user_id: user.id,
      full_name: form.full_name.trim(),
      preferred_areas: parsedAreas,
      max_budget: Math.max(1000, Number(form.max_budget) || 1000),
      room_type: form.room_type,
      gender: form.gender,
      move_in_date: form.move_in_date || null,
      about: form.about.trim(),
      phone: form.phone.trim() || null,
      whatsapp: form.whatsapp.trim() || null,
      email: form.email.trim() || null,
      is_active: form.is_active,
      updated_at: new Date().toISOString(),
    });
    setSaving(false);

    if (error) {
      setErr(error.message);
      return;
    }

    setMsg(
      form.is_active
        ? "Your seeker profile is live! Room owners & publishers can now contact you directly."
        : "Your seeker profile is saved and paused."
    );
    setShowForm(false);
    loadSeekers();
  }

  async function handleDelete(targetUserId?: string, targetName?: string) {
    if (!user || isBanned) return;
    const uid = targetUserId || user.id;
    const isSelf = uid === user.id;
    if (
      !window.confirm(
        isSelf
          ? "Delete your room seeker profile? This cannot be undone."
          : `Delete room seeker profile for "${targetName || "this user"}"? This cannot be undone.`
      )
    ) {
      return;
    }
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.from("seeker_profiles").delete().eq("user_id", uid);
    setSaving(false);
    if (error) {
      setErr(error.message);
      return;
    }
    if (isSelf) {
      setHasProfile(false);
      setShowForm(false);
    }
    setMsg(isSelf ? "Your seeker profile was removed." : "Seeker profile deleted by Admin.");
    loadSeekers();
  }

  const filtered = seekers.filter((s) => {
    const aq = filterAreaQuery.trim().toLowerCase();
    if (aq) {
      const areaHay = [
        ...(s.preferred_areas || []),
        ...(s.preferred_areas || []).map(areaSlugToName),
        s.about,
      ]
        .join(" ")
        .toLowerCase();
      if (!areaHay.includes(aq)) return false;
    }
    if (filterRoom !== "all" && s.room_type !== filterRoom) return false;
    if (minBudgetFilter > 0 && s.max_budget < minBudgetFilter) return false;
    return true;
  });

  if (!authReady || loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-52 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm max-w-md space-y-3">
        <h1 className="text-lg font-bold">Sign in to view or post seeker profiles</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Subscribers can share their rent budget &amp; requirements, and flat owners can contact them directly.
        </p>
        <Link
          href="/login?next=/seekers"
          className="inline-block bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-sm font-semibold px-4 py-2 rounded-xl"
        >
          Sign In / Sign Up
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Clean 2-Tab Switcher: Room Seekers vs Service Seekers */}
      <div className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-800/90 text-xs sm:text-sm font-bold">
        <button
          type="button"
          onClick={() => setSeekerTab("rooms")}
          className={`px-3 sm:px-4 py-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            seekerTab === "rooms"
              ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <span>🏠</span>
          <span>Room Seekers ({seekers.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSeekerTab("services")}
          className={`px-3 sm:px-4 py-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            seekerTab === "services"
              ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <span>🛠️</span>
          <span>Service Seekers{serviceSeekersCount != null ? ` (${serviceSeekersCount})` : ""}</span>
        </button>
      </div>

      {seekerTab === "services" ? (
        <ServiceSeekersTab onCountChange={setServiceSeekersCount} />
      ) : (
      <>
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-teal-900 text-white rounded-2xl p-5 md:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight">Room Seekers Directory</h1>
          <p className="text-xs text-slate-300 mt-1">
            Looking for a room? Post your budget &amp; requirements. Have a vacancy? Contact matching seekers directly.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowForm((prev) => !prev)}
            className="px-4 py-2.5 rounded-xl bg-white text-slate-900 font-bold text-xs hover:bg-teal-50 transition shadow"
          >
            {showForm ? "Close Form" : hasProfile ? "✏️ Edit My Seeker Profile" : "+ Post My Requirements"}
          </button>
          {hasProfile && !showForm && (
            <button
              type="button"
              onClick={() => handleDelete()}
              disabled={saving}
              className="px-3.5 py-2.5 rounded-xl bg-red-600/90 hover:bg-red-700 text-white font-bold text-xs transition shadow disabled:opacity-60"
            >
              Delete Profile
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200">
          {msg}
        </div>
      )}

      {/* AI Seeker-to-Room Auto-Matcher (Logged-in users only) */}
      <section className="bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-teal-900/70 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-teal-900 dark:text-teal-200">
              🎯 AI Seeker-to-Room Auto-Matcher
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Matches your budget, area &amp; preferences against live Pune &amp; PCMC flats and PGs.
            </p>
          </div>
          {!user ? (
            <Link
              href="/login?next=/seekers"
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition"
            >
              🔒 Sign in to Match Rooms
            </Link>
          ) : (
            <button
              type="button"
              disabled={matchBusy}
              onClick={runAiRoomMatch}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-110 text-white text-xs font-bold disabled:opacity-50 transition"
            >
              {matchBusy ? "Matching..." : "✨ Match Me with Live Rooms"}
            </button>
          )}
        </div>
        {matchErr && <p className="text-xs text-amber-700 dark:text-amber-300">{matchErr}</p>}
        {aiMatches.length > 0 && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
            {aiMatches.map((m) => (
              <Link
                key={m.listing.id}
                href={`/listings/${m.listing.id}`}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 hover:border-teal-500 transition space-y-1"
              >
                <div className="text-[11px] font-bold text-teal-700 dark:text-teal-300">
                  {m.listing.listing_category === "pg" ? "🛏️ PG" : `🏢 ${roomLabel(m.listing.room_type)}`} &bull; {m.listing.area_name || m.listing.channel_slug}
                </div>
                <div className="font-bold text-xs line-clamp-1">{m.listing.title}</div>
                <div className="text-xs font-extrabold">
                  {fmtListingRent(m.listing.rent, m.listing.listing_category)}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  ✨ {m.reason}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Seeker Profile Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm grid sm:grid-cols-2 gap-3 text-sm animate-slide-up"
        >
          <div className="sm:col-span-2 flex items-center justify-between">
            <h2 className="font-bold text-base">
              {hasProfile ? "Update Your Seeker Profile" : "Add Your Room Requirements"}
            </h2>
            {hasProfile && (
              <button
                type="button"
                onClick={() => handleDelete()}
                disabled={saving}
                className="text-xs text-red-600 hover:underline font-semibold"
              >
                Delete Profile
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Full Name *</label>
            <input
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="e.g., Rohan Kulkarni"
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Max Rent Budget (₹/mo) *</label>
            <input
              type="number"
              required
              min={1000}
              value={form.max_budget}
              onChange={(e) => setForm({ ...form, max_budget: Number(e.target.value) })}
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Preferred Room Type</label>
            <select
              value={form.room_type}
              onChange={(e) => setForm({ ...form, room_type: e.target.value as RoomType })}
              className="w-full border rounded-xl px-3 py-2"
            >
              <option value="private">Private Room</option>
              <option value="master">Master Bedroom</option>
              <option value="shared">Shared Room</option>
              <option value="full_flat">Full Flat</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Gender / Flatmate Pref</label>
            <select
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value as GenderPref })}
              className="w-full border rounded-xl px-3 py-2"
            >
              <option value="any">Any</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Available From</label>
            <input
              type="date"
              value={form.move_in_date}
              onChange={(e) => setForm({ ...form, move_in_date: e.target.value })}
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Phone</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+91..."
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">WhatsApp</label>
            <input
              value={form.whatsapp}
              onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
              placeholder="+91..."
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">
              Preferred Areas <span className="font-normal text-slate-500">(comma-separated for multiple)</span>
            </label>
            <input
              value={form.preferred_areas_input}
              onChange={(e) => setForm({ ...form, preferred_areas_input: e.target.value })}
              placeholder="e.g., Wakad, Baner, Hinjewadi, Koregaon Park"
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">About &amp; Requirements *</label>
            <textarea
              required
              minLength={10}
              rows={3}
              value={form.about}
              onChange={(e) => setForm({ ...form, about: e.target.value })}
              placeholder="Workplace/college, lifestyle (veg/non-veg, non-smoker), parking/Wi-Fi needs..."
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <label className="sm:col-span-2 flex items-center gap-2 text-xs font-semibold">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              className="accent-teal-600"
            />
            Show my profile publicly to room publishers (uncheck to pause)
          </label>

          {err && (
            <p className="sm:col-span-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 p-2.5 rounded-xl">
              {err}
            </p>
          )}

          <div className="sm:col-span-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-semibold px-5 py-2.5 rounded-xl hover:brightness-110 disabled:opacity-60 transition"
            >
              {saving ? "Saving..." : hasProfile ? "Save Changes" : "Publish Seeker Profile"}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 grid grid-cols-1 sm:flex sm:flex-wrap gap-2 items-center shadow-sm">
        <input
          type="text"
          value={filterAreaQuery}
          onChange={(e) => setFilterAreaQuery(e.target.value)}
          placeholder="Search area (Wakad, Baner, Koregaon Park)..."
          className="w-full sm:flex-1 sm:min-w-[190px] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
        />
        <select
          value={filterRoom}
          onChange={(e) => setFilterRoom(e.target.value)}
          className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium"
        >
          <option value="all">Any Room Type</option>
          <option value="private">Private Room</option>
          <option value="master">Master Bedroom</option>
          <option value="shared">Shared Room</option>
          <option value="full_flat">Full Flat</option>
        </select>
        <select
          value={minBudgetFilter}
          onChange={(e) => setMinBudgetFilter(Number(e.target.value))}
          className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium"
        >
          <option value={0}>Any Budget</option>
          <option value={10000}>Budget ₹10,000+</option>
          <option value={15000}>Budget ₹15,000+</option>
          <option value={20000}>Budget ₹20,000+</option>
        </select>
      </div>

      {/* Seekers Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No active seekers match these filters yet.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((s) => (
            <article
              key={s.user_id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm hover:shadow-lg transition-all flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-bold text-base text-slate-900 dark:text-white">{s.full_name}</h2>
                    {s.profiles?.verified && <VerifiedBadge />}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {s.move_in_date ? `Available from: ${s.move_in_date}` : "Available immediately"}
                  </div>
                </div>
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 shrink-0">
                  Up to {fmtINR(s.max_budget)}/mo
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{roomLabel(s.room_type)}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{genderLabel(s.gender)}</span>
                {s.preferred_areas.map((slug) => (
                  <span key={slug} className="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-700 text-white font-semibold">
                    #{slug}
                  </span>
                ))}
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{s.about}</p>

              <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                {s.phone && (
                  <a
                    href={`tel:${s.phone}`}
                    className="flex-1 text-center text-xs font-semibold py-2 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                  >
                    📞 {s.phone}
                  </a>
                )}
                {s.whatsapp && (
                  <a
                    href={`https://wa.me/${s.whatsapp.replace(/\D/g, "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 text-center text-xs font-semibold py-2 px-2.5 rounded-xl bg-green-600 text-white hover:bg-green-700 transition"
                  >
                    💬 WhatsApp
                  </a>
                )}
                {s.email && (
                  <a
                    href={`mailto:${s.email}`}
                    className="flex-1 text-center text-xs font-semibold py-2 px-2.5 rounded-xl bg-teal-600 text-white hover:bg-teal-700 transition truncate"
                  >
                    ✉️ Email
                  </a>
                )}
                {user && (user.id === s.user_id || isAdmin) && (
                  <button
                    type="button"
                    onClick={() => handleDelete(s.user_id, s.full_name)}
                    disabled={saving}
                    className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline px-2 py-1"
                  >
                    Delete
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      </>
      )}
    </div>
  );
}
