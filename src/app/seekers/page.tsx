"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/AppShell";
import { ServiceSeekersTab } from "@/components/ServiceSeekersTab";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { fmtINR, fmtListingRent, genderLabel, roomLabel } from "@/lib/format";
import { INDIA_CITIES } from "@/lib/india-cities";
import { areaSlugToName } from "@/lib/services";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { GenderPref, RoomType, SeekerProfile } from "@/lib/types";

const PAGE_SIZE = 25;

function getPageNumbers(current: number, total: number): Array<number | "..."> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: Array<number | "..."> = [1];
  if (current > 3) pages.push("...");
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p++) pages.push(p);
  if (current < total - 2) pages.push("...");
  pages.push(total);
  return pages;
}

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

  // Filters & Pagination for publishers
  const listTopRef = useRef<HTMLDivElement | null>(null);
  const [filterCity, setFilterCity] = useState("all");
  const [filterAreaQuery, setFilterAreaQuery] = useState("");
  const [filterRoom, setFilterRoom] = useState("all");
  const [filterGender, setFilterGender] = useState("all");
  const [minBudgetFilter, setMinBudgetFilter] = useState(0);
  const [maxBudgetFilter, setMaxBudgetFilter] = useState(0);
  const [sortBy, setSortBy] = useState<"newest" | "budget_desc" | "budget_asc" | "move_in">("newest");
  const [page, setPage] = useState(1);

  // AI Smart Seeker Search
  const [aiQuery, setAiQuery] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiSummary, setAiSummary] = useState("");
  const [aiErr, setAiErr] = useState("");

  async function runAiSeekerSearch(overrideQuery?: string) {
    const q = (overrideQuery ?? aiQuery).trim();
    if (q.length < 2) return;
    if (overrideQuery !== undefined) setAiQuery(overrideQuery);
    setAiErr("");
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/smart-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "seekers", query: q }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiErr(json.error || "AI search could not run right now.");
      } else if (json.filters) {
        const f = json.filters;
        setFilterCity(f.city ? f.city : "all");
        const queryTerms = [f.area, f.keyword].filter(Boolean).join(" ").trim();
        setFilterAreaQuery(queryTerms);
        setFilterRoom(f.roomType || "all");
        setFilterGender(f.gender || "all");
        setMinBudgetFilter(typeof f.minBudget === "number" ? f.minBudget : 0);
        setMaxBudgetFilter(typeof f.maxBudget === "number" ? f.maxBudget : 0);
        setAiSummary(json.summary || `AI Filtered: ${q}`);
        setPage(1);
      }
    } catch {
      setAiErr("Could not reach AI Smart Search.");
    } finally {
      setAiBusy(false);
    }
  }

  function resetAllFilters() {
    setFilterCity("all");
    setFilterAreaQuery("");
    setFilterRoom("all");
    setFilterGender("all");
    setMinBudgetFilter(0);
    setMaxBudgetFilter(0);
    setSortBy("newest");
    setAiQuery("");
    setAiSummary("");
    setAiErr("");
    setPage(1);
  }

  // My seeker profile form
  const [form, setForm] = useState({
    full_name: "",
    city: "Pune",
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
          city: mine.city || "Pune",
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

    const parsedAreas = form.preferred_areas_input
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean);

    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.from("seeker_profiles").upsert({
      user_id: user.id,
      full_name: form.full_name.trim(),
      city: form.city || "Pune",
      preferred_areas: parsedAreas,
      max_budget: Math.max(1000, Number(form.max_budget) || 1000),
      room_type: form.room_type,
      gender: form.gender,
      move_in_date: form.move_in_date || null,
      about: form.about.trim(),
      phone: null,
      whatsapp: null,
      email: null,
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
        ? "Your seeker profile is live! Flat/PG owners can now message you privately via Secure In-App Chat."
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

  const cityCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of seekers) {
      const c = (s.city || "Pune").trim();
      map.set(c, (map.get(c) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [seekers]);

  const filtered = useMemo(() => {
    const tokens = filterAreaQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const list = seekers.filter((s) => {
      if (filterCity !== "all") {
        const sCity = (s.city || "Pune").toLowerCase();
        if (sCity !== filterCity.toLowerCase()) return false;
      }
      if (tokens.length > 0) {
        const hay = [
          s.full_name,
          s.city || "",
          ...(s.preferred_areas || []),
          ...(s.preferred_areas || []).map(areaSlugToName),
          s.about,
        ]
          .join(" ")
          .toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      if (filterRoom !== "all" && s.room_type !== filterRoom) return false;
      if (filterGender !== "all" && s.gender !== filterGender) return false;
      if (minBudgetFilter > 0 && s.max_budget < minBudgetFilter) return false;
      if (maxBudgetFilter > 0 && s.max_budget > maxBudgetFilter) return false;
      return true;
    });

    const sorted = [...list];
    if (sortBy === "budget_desc") sorted.sort((a, b) => b.max_budget - a.max_budget);
    else if (sortBy === "budget_asc") sorted.sort((a, b) => a.max_budget - b.max_budget);
    else if (sortBy === "move_in") {
      sorted.sort((a, b) => (a.move_in_date || "9999-12-31").localeCompare(b.move_in_date || "9999-12-31"));
    }
    return sorted;
  }, [seekers, filterCity, filterAreaQuery, filterRoom, filterGender, minBudgetFilter, maxBudgetFilter, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [filterCity, filterAreaQuery, filterRoom, filterGender, minBudgetFilter, maxBudgetFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedSeekers = filtered.slice(startIdx, startIdx + PAGE_SIZE);
  const hasActiveFilters =
    filterCity !== "all" ||
    filterAreaQuery.trim() !== "" ||
    filterRoom !== "all" ||
    filterGender !== "all" ||
    minBudgetFilter > 0 ||
    maxBudgetFilter > 0 ||
    Boolean(aiSummary);

  function goToPage(next: number) {
    const clamped = Math.max(1, Math.min(totalPages, next));
    setPage(clamped);
    listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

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
            <label className="block text-xs font-semibold mb-1">City *</label>
            <select
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full border rounded-xl px-3 py-2"
            >
              {Array.from(new Set([...INDIA_CITIES.map((c) => c.name), "Gurugram", "Noida"])).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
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

          <div className="sm:col-span-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
            🛡️ <strong>Privacy First:</strong> No phone number or email required — flat &amp; PG owners contact you securely via <strong>In-App Chat</strong> without exposing your mobile number.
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

      {/* AI Smart Seeker Search + Filter Bar */}
      <div ref={listTopRef} className="space-y-3 scroll-mt-20">
        <div className="bg-gradient-to-r from-teal-50 via-white to-emerald-50 dark:from-slate-900 dark:via-slate-900 dark:to-teal-950/40 border border-teal-200/80 dark:border-teal-900/70 rounded-2xl p-3.5 shadow-sm space-y-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAiSeekerSearch();
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={aiQuery}
              onChange={(e) => setAiQuery(e.target.value)}
              placeholder='✨ AI Search seekers: e.g. "Female private room Pune Baner 12k+ non-smoker"'
              className="w-full sm:flex-1 border border-teal-200 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-xl px-3.5 py-2.5 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="submit"
              disabled={aiBusy || aiQuery.trim().length < 2}
              className="shrink-0 px-4 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-110 text-white text-xs md:text-sm font-bold disabled:opacity-50 transition shadow-sm"
            >
              {aiBusy ? "Searching..." : "✨ AI Smart Search"}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">Try:</span>
            {[
              "Female private room Pune 12k+",
              "Bengaluru Whitefield software engineer",
              "Mumbai non-smoker shared room",
              "Hyderabad budget 15k+",
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={aiBusy}
                onClick={() => runAiSeekerSearch(chip)}
                className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 transition"
              >
                {chip}
              </button>
            ))}
          </div>

          {aiErr && <p className="text-xs text-amber-700 dark:text-amber-300">{aiErr}</p>}
          {aiSummary && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-teal-100/70 dark:bg-teal-950/70 border border-teal-200 dark:border-teal-800 px-3 py-1.5 text-xs text-teal-900 dark:text-teal-200">
              <span className="font-semibold">✨ {aiSummary}</span>
              <button
                type="button"
                onClick={resetAllFilters}
                className="font-bold underline hover:text-teal-700 dark:hover:text-white"
              >
                Clear AI Filter
              </button>
            </div>
          )}
        </div>

        {/* Filter & Sort Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-2 items-center shadow-sm">
          <select
            value={filterCity}
            onChange={(e) => setFilterCity(e.target.value)}
            className="w-full lg:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium"
          >
            <option value="all">All India ({seekers.length})</option>
            {cityCounts.map(([city, cnt]) => (
              <option key={city} value={city}>
                {city} ({cnt})
              </option>
            ))}
          </select>

          <input
            type="text"
            value={filterAreaQuery}
            onChange={(e) => setFilterAreaQuery(e.target.value)}
            placeholder="Filter by area, name, or keyword (Baner, veg, IT)..."
            className="w-full lg:flex-1 lg:min-w-[200px] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
          />

          <select
            value={filterRoom}
            onChange={(e) => setFilterRoom(e.target.value)}
            className="w-full lg:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium"
          >
            <option value="all">Any Room Type</option>
            <option value="private">Private Room</option>
            <option value="master">Master Bedroom</option>
            <option value="shared">Shared Room</option>
            <option value="full_flat">Full Flat</option>
          </select>

          <select
            value={filterGender}
            onChange={(e) => setFilterGender(e.target.value)}
            className="w-full lg:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium"
          >
            <option value="all">Any Gender</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="any">Open to Any</option>
          </select>

          <select
            value={minBudgetFilter}
            onChange={(e) => setMinBudgetFilter(Number(e.target.value))}
            className="w-full lg:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium"
          >
            <option value={0}>Min Budget: Any</option>
            <option value={8000}>Budget ₹8,000+</option>
            <option value={10000}>Budget ₹10,000+</option>
            <option value={12000}>Budget ₹12,000+</option>
            <option value={15000}>Budget ₹15,000+</option>
            <option value={20000}>Budget ₹20,000+</option>
            <option value={25000}>Budget ₹25,000+</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "newest" | "budget_desc" | "budget_asc" | "move_in")}
            className="w-full lg:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium"
          >
            <option value="newest">Sort: Newest</option>
            <option value="budget_desc">Budget: High → Low</option>
            <option value="budget_asc">Budget: Low → High</option>
            <option value="move_in">Earliest Move-in</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="w-full lg:w-auto px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Reset
            </button>
          )}
        </div>

        {/* Results Count Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 px-1">
          <span>
            Showing{" "}
            <strong className="text-slate-900 dark:text-white">
              {filtered.length === 0 ? 0 : startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, filtered.length)}
            </strong>{" "}
            of <strong className="text-slate-900 dark:text-white">{filtered.length}</strong> room seekers
            {maxBudgetFilter > 0 && ` (Budget ≤ ${fmtINR(maxBudgetFilter)})`}
          </span>
          {totalPages > 1 && (
            <span className="font-semibold">
              Page {safePage} of {totalPages}
            </span>
          )}
        </div>
      </div>

      {/* Seekers Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-2 text-sm text-slate-500 dark:text-slate-400">
          <p>No active seekers match these filters yet.</p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="text-xs font-bold px-4 py-2 rounded-xl bg-teal-600 text-white hover:bg-teal-700 transition"
            >
              Reset All Filters
            </button>
          )}
        </div>
      ) : (
        <>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {paginatedSeekers.map((s) => (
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
                {s.city && (
                  <span className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-semibold">
                    📍 {s.city}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{roomLabel(s.room_type)}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{genderLabel(s.gender)}</span>
                {s.preferred_areas.map((slug) => (
                  <span key={slug} className="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-700 text-white font-semibold">
                    #{slug}
                  </span>
                ))}
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{s.about}</p>

              <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2 items-center">
                {user && user.id === s.user_id ? (
                  <Link
                    href="/chat"
                    className="flex-1 text-center text-xs font-bold py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                  >
                    💬 Open My Chat Inbox
                  </Link>
                ) : (
                  <Link
                    href={`/chat?seeker=${encodeURIComponent(s.user_id)}&kind=room_seeker&title=${encodeURIComponent(`Room Seeker: ${s.full_name} (${fmtINR(s.max_budget)}/mo)`)}`}
                    className="flex-1 text-center text-xs font-bold py-2.5 px-3 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:brightness-110 shadow-sm transition"
                  >
                    🛡️ Chat Securely In-App
                  </Link>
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

        {/* Pagination Controls (25 profiles per page) */}
        {totalPages > 1 && (
          <nav
            aria-label="Room seekers pagination"
            className="flex flex-wrap items-center justify-center gap-1.5 pt-2"
          >
            <button
              type="button"
              onClick={() => goToPage(safePage - 1)}
              disabled={safePage <= 1}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold disabled:opacity-40 hover:border-teal-500 transition"
            >
              ← Prev
            </button>
            {getPageNumbers(safePage, totalPages).map((item, idx) =>
              item === "..." ? (
                <span key={`dots-${idx}`} className="px-2 text-xs text-slate-400">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => goToPage(item)}
                  className={`min-w-[36px] px-3 py-2 rounded-xl text-xs font-bold border transition ${
                    item === safePage
                      ? "bg-teal-600 border-teal-600 text-white shadow-sm"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-500"
                  }`}
                >
                  {item}
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => goToPage(safePage + 1)}
              disabled={safePage >= totalPages}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold disabled:opacity-40 hover:border-teal-500 transition"
            >
              Next →
            </button>
          </nav>
        )}
        </>
      )}
      </>
      )}
    </div>
  );
}
