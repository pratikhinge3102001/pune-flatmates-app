"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AppShell";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import {
  formatServicePrice,
  getServiceCategory,
  SERVICE_CATEGORIES,
  SERVICE_CATEGORY_GROUPS,
  type PricingUnit,
  type ServiceSeeker,
} from "@/lib/services";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

const PAGE_SIZE = 25;

export function ServiceSeekersTab({
  onCountChange,
}: {
  onCountChange?: (count: number) => void;
}) {
  const { user, userEmail, isAdmin, isBanned, authReady } = useAuth();
  const listTopRef = useRef<HTMLDivElement | null>(null);
  const [items, setItems] = useState<ServiceSeeker[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Filters & Pagination for service providers
  const [filterCategory, setFilterCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const [form, setForm] = useState({
    full_name: "",
    service_category: "maid_housekeeping",
    custom_service_name: "",
    area: "",
    budget: "",
    pricing_unit: "per_visit" as PricingUnit,
    needed_by: "",
    details: "",
    phone: "",
    whatsapp: "",
    email: "",
  });

  async function loadServiceSeekers() {
    if (!isSupabaseConfigured() || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("service_seekers")
      .select("*, profiles!user_id(verified)")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (!error && data) {
      const rows = data as ServiceSeeker[];
      setItems(rows);
      onCountChange?.(rows.length);
    }
    setForm((prev) => ({
      ...prev,
      email: prev.email || userEmail || "",
    }));
    setLoading(false);
  }

  useEffect(() => {
    if (!authReady || !user) return;
    loadServiceSeekers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    if (!user || isBanned) return;

    const isCustom = form.service_category === "custom" || form.service_category === "other_service";
    if (form.service_category === "custom" && form.custom_service_name.trim().length < 2) {
      setErr("Please enter the name of the custom service you need.");
      return;
    }

    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.from("service_seekers").insert({
      user_id: user.id,
      full_name: form.full_name.trim(),
      service_category: form.service_category,
      custom_service_name: isCustom ? form.custom_service_name.trim() || null : null,
      area: form.area.trim(),
      budget:
        form.pricing_unit === "varies" || !form.budget.trim()
          ? null
          : Math.max(0, Number(form.budget) || 0),
      pricing_unit: form.pricing_unit,
      needed_by: form.needed_by || null,
      details: form.details.trim(),
      phone: null,
      whatsapp: null,
      email: null,
      is_active: true,
    });
    setSaving(false);

    if (error) {
      setErr(error.message);
      return;
    }

    setMsg("Your service requirement is live! Local providers can now message you privately via Secure In-App Chat.");
    setShowForm(false);
    setForm((prev) => ({
      ...prev,
      custom_service_name: "",
      budget: "",
      needed_by: "",
      details: "",
    }));
    loadServiceSeekers();
  }

  async function handleDelete(id: string) {
    if (!user || isBanned) return;
    if (!window.confirm("Delete this service requirement? This cannot be undone.")) return;
    const supabase = createClient();
    const { error } = await supabase.from("service_seekers").delete().eq("id", id);
    if (error) {
      setErr(error.message);
      return;
    }
    setMsg("Service requirement removed.");
    loadServiceSeekers();
  }

  const filtered = items.filter((s) => {
    if (filterCategory !== "all" && s.service_category !== filterCategory) return false;
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const catLabel =
        s.service_category === "custom"
          ? s.custom_service_name || "Custom Service"
          : getServiceCategory(s.service_category).label;
      const hay = [s.full_name, catLabel, s.custom_service_name, s.area, s.details]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  useEffect(() => {
    setPage(1);
  }, [filterCategory, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedItems = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  function goToPage(next: number) {
    setPage(Math.max(1, Math.min(totalPages, next)));
    listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const isCustomSelected =
    form.service_category === "custom" || form.service_category === "other_service";

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-teal-900 to-emerald-900 text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">Service Seekers Directory</h2>
          <p className="text-xs text-teal-100/85 mt-1">
            Need a maid, cook, technician, or a custom service not listed yet? Post your requirement so local providers can contact you directly.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="shrink-0 px-4 py-2.5 rounded-xl bg-white text-slate-900 font-bold text-xs hover:bg-teal-50 transition shadow"
        >
          {showForm ? "Close Form" : "+ Post Service Requirement"}
        </button>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200">
          {msg}
        </div>
      )}

      {/* Post Service Requirement Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm grid sm:grid-cols-2 gap-3 text-sm animate-slide-up"
        >
          <div className="sm:col-span-2">
            <h3 className="font-bold text-base">Post a Service Requirement</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Can&apos;t find the service you need on the app? Select <strong>Custom / Other Service (Not Listed)</strong> and type what you&apos;re looking for.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Your Name *</label>
            <input
              required
              minLength={2}
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="e.g., Priya Nair"
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Service Needed *</label>
            <select
              value={form.service_category}
              onChange={(e) => setForm({ ...form, service_category: e.target.value })}
              className="w-full border rounded-xl px-3 py-2"
            >
              <option value="custom">✨ Custom / Unlisted Service (Type your own)</option>
              {SERVICE_CATEGORY_GROUPS.map((grp) => (
                <optgroup key={grp} label={grp}>
                  {SERVICE_CATEGORIES.filter((c) => c.group === grp).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {isCustomSelected && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">
                Specify Service Needed {form.service_category === "custom" ? "*" : "(Optional)"}
              </label>
              <input
                required={form.service_category === "custom"}
                minLength={2}
                value={form.custom_service_name}
                onChange={(e) => setForm({ ...form, custom_service_name: e.target.value })}
                placeholder="e.g., Sofa Cleaning, Pet Groomer, Home Tutor, Car Wash, Tiffin Delivery..."
                className="w-full border border-teal-400 dark:border-teal-700 rounded-xl px-3 py-2"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1">Area / Locality *</label>
            <input
              required
              minLength={2}
              value={form.area}
              onChange={(e) => setForm({ ...form, area: e.target.value })}
              placeholder="e.g., Wakad, Baner, Koregaon Park"
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Needed By (Optional)</label>
            <input
              type="date"
              value={form.needed_by}
              onChange={(e) => setForm({ ...form, needed_by: e.target.value })}
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Expected Budget (₹, Optional)</label>
            <input
              type="number"
              min={0}
              disabled={form.pricing_unit === "varies"}
              value={form.pricing_unit === "varies" ? "" : form.budget}
              onChange={(e) => setForm({ ...form, budget: e.target.value })}
              placeholder="e.g., 2500"
              className="w-full border rounded-xl px-3 py-2 disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Budget Type</label>
            <select
              value={form.pricing_unit}
              onChange={(e) => setForm({ ...form, pricing_unit: e.target.value as PricingUnit })}
              className="w-full border rounded-xl px-3 py-2"
            >
              <option value="per_visit">Per Visit</option>
              <option value="per_hour">Per Hour</option>
              <option value="monthly">Monthly</option>
              <option value="varies">Flexible / Negotiable</option>
            </select>
          </div>

          <div className="sm:col-span-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
            🛡️ <strong>Privacy First:</strong> No mobile number or email needed — service providers message you privately via <strong>Secure In-App Chat</strong>.
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Requirement Details *</label>
            <textarea
              required
              minLength={10}
              rows={3}
              value={form.details}
              onChange={(e) => setForm({ ...form, details: e.target.value })}
              placeholder="Timings preferred, frequency (daily/one-time), work details, society name..."
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>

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
              {saving ? "Posting..." : "Publish Service Requirement"}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div ref={listTopRef} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 grid grid-cols-1 sm:flex sm:flex-wrap gap-2 items-center shadow-sm scroll-mt-20">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search service, custom request, or area..."
          className="w-full sm:flex-1 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium min-w-0 sm:min-w-[190px] focus:outline-none focus:ring-2 focus:ring-teal-500"
        />
        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="w-full sm:w-auto border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs md:text-sm font-medium"
        >
          <option value="all">All Services</option>
          <option value="custom">✨ Custom / Unlisted Requests</option>
          {SERVICE_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.label}
            </option>
          ))}
        </select>
      </div>

      {/* Service Seekers Grid */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-48 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No service requirements match these filters yet.
          </p>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="text-xs font-semibold px-4 py-2 rounded-xl bg-teal-600 text-white hover:bg-teal-700 transition"
          >
            + Post Service Requirement
          </button>
        </div>
      ) : (
        <>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 px-1">
          <span>
            Showing{" "}
            <strong className="text-slate-900 dark:text-white">
              {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, filtered.length)}
            </strong>{" "}
            of <strong className="text-slate-900 dark:text-white">{filtered.length}</strong> service requests
          </span>
          {totalPages > 1 && (
            <span className="font-semibold">
              Page {safePage} of {totalPages}
            </span>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {paginatedItems.map((s) => {
            const isCustom = s.service_category === "custom";
            const cat = getServiceCategory(s.service_category);
            const serviceLabel = isCustom
              ? s.custom_service_name || "Custom Service"
              : s.custom_service_name
                ? `${cat.label}: ${s.custom_service_name}`
                : cat.label;
            const canDelete = Boolean(user && (user.id === s.user_id || isAdmin));

            return (
              <article
                key={s.id}
                className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm hover:shadow-lg transition-all flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-base text-slate-900 dark:text-white truncate">
                        {s.full_name}
                      </h3>
                      {s.profiles?.verified && <VerifiedBadge />}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {s.needed_by ? `Needed by: ${s.needed_by}` : "Needed ASAP"}
                    </div>
                  </div>
                  <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 shrink-0">
                    {formatServicePrice(s.budget, s.pricing_unit)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-bold ${
                      isCustom
                        ? "bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-300"
                        : "bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300"
                    }`}
                  >
                    {isCustom ? "✨ Custom: " : `${cat.icon} `}
                    {serviceLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-900 dark:bg-slate-700 text-white font-semibold">
                    📍 {s.area}
                  </span>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {s.details}
                </p>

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
                      href={`/chat?seeker=${encodeURIComponent(s.user_id)}&kind=service_seeker&title=${encodeURIComponent(`Service Seeker: ${serviceLabel} (${s.area})`)}`}
                      className="flex-1 text-center text-xs font-bold py-2.5 px-3 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:brightness-110 shadow-sm transition"
                    >
                      🛡️ Chat Securely In-App
                    </Link>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(s.id)}
                      className="text-xs font-semibold text-red-600 hover:underline px-2 py-1"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        {totalPages > 1 && (
          <nav
            aria-label="Service seekers pagination"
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
            <span className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Page {safePage} of {totalPages}
            </span>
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
    </div>
  );
}
