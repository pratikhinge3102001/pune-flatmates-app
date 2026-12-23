"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AppShell";
import { CHANNELS } from "@/lib/constants";
import {
  SERVICE_CATEGORIES,
  SERVICE_LANGUAGES,
  type PricingUnit,
  type ServiceGenderTag,
  type ServiceMode,
  type ServiceProvider,
} from "@/lib/services";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export function ServicePostForm({ editServiceId }: { editServiceId: string | null }) {
  const router = useRouter();
  const { user, authReady } = useAuth();
  const [loadingExisting, setLoadingExisting] = useState(Boolean(editServiceId));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const [form, setForm] = useState({
    category: "maid_housekeeping",
    business_name: "",
    description: "",
    service_mode: "home_visit" as ServiceMode,
    areas_served: ["wakad"] as string[],
    starting_price: "300",
    pricing_unit: "per_visit" as PricingUnit,
    timings: "9 AM – 8 PM, Mon–Sat",
    experience_years: "",
    languages: ["Marathi", "Hindi"] as string[],
    gender_tag: "any" as ServiceGenderTag,
    address_line1: "",
    landmark: "",
    pincode: "",
    city: "Pune",
    state: "Maharashtra",
    phone: "",
    whatsapp: "",
    hide_contact: true,
  });

  useEffect(() => {
    if (!authReady || !user || !editServiceId || !isSupabaseConfigured()) {
      setLoadingExisting(false);
      return;
    }
    const supabase = createClient();
    supabase
      .from("service_providers")
      .select("*")
      .eq("id", editServiceId)
      .eq("owner_id", user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error || !data) {
          setErr("Service not found or you do not have permission to edit it.");
          setLoadingExisting(false);
          return;
        }
        const row = data as ServiceProvider;
        setForm({
          category: row.category,
          business_name: row.business_name,
          description: row.description,
          service_mode: row.service_mode,
          areas_served: row.areas_served || [],
          starting_price: row.starting_price != null ? String(row.starting_price) : "",
          pricing_unit: row.pricing_unit,
          timings: row.timings || "",
          experience_years: row.experience_years != null ? String(row.experience_years) : "",
          languages: row.languages || [],
          gender_tag: row.gender_tag || "any",
          address_line1: row.address_line1 || "",
          landmark: row.landmark || "",
          pincode: row.pincode || "",
          city: row.city || "Pune",
          state: row.state || "Maharashtra",
          phone: row.phone || "",
          whatsapp: row.whatsapp || "",
          hide_contact: row.hide_contact,
        });
        setLoadingExisting(false);
      });
  }, [authReady, user, editServiceId]);

  function toggleItem(field: "areas_served" | "languages", value: string) {
    setForm((prev) => {
      const current = prev[field];
      const next = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];
      return { ...prev, [field]: next };
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");

    if (!isSupabaseConfigured()) {
      setErr("Configure Supabase in .env.local first.");
      return;
    }
    if (!user) {
      router.push("/login?next=/publish?type=service");
      return;
    }
    if (!form.phone.trim() && !form.whatsapp.trim()) {
      setErr("Please enter at least a Phone or WhatsApp number.");
      return;
    }
    if (form.areas_served.length === 0) {
      setErr("Please select at least one locality served.");
      return;
    }
    if (form.service_mode !== "home_visit" && !form.address_line1.trim()) {
      setErr("Shop / Studio address is required when service mode includes Shop.");
      return;
    }

    setSaving(true);
    const supabase = createClient();
    const payload = {
      category: form.category,
      business_name: form.business_name.trim(),
      description: form.description.trim(),
      service_mode: form.service_mode,
      areas_served: form.areas_served,
      starting_price:
        form.pricing_unit === "varies" || !form.starting_price.trim()
          ? null
          : Math.max(0, Number(form.starting_price) || 0),
      pricing_unit: form.pricing_unit,
      timings: form.timings.trim() || null,
      experience_years: form.experience_years.trim()
        ? Math.max(0, Number(form.experience_years) || 0)
        : null,
      languages: form.languages,
      gender_tag: form.gender_tag,
      address_line1: form.address_line1.trim() || null,
      landmark: form.landmark.trim() || null,
      pincode: form.pincode.trim() || null,
      city: form.city.trim() || "Pune",
      state: form.state.trim() || "Maharashtra",
      phone: form.phone.trim() || null,
      whatsapp: form.whatsapp.trim() || null,
      hide_contact: form.hide_contact,
      status: "pending_review",
    };

    if (editServiceId) {
      const { error } = await supabase
        .from("service_providers")
        .update(payload)
        .eq("id", editServiceId)
        .eq("owner_id", user.id);
      setSaving(false);
      if (error) {
        setErr(error.message);
        return;
      }
    } else {
      const { error } = await supabase.from("service_providers").insert({
        ...payload,
        owner_id: user.id,
      });
      setSaving(false);
      if (error) {
        setErr(error.message);
        return;
      }
    }

    router.push("/my-listings");
  }

  async function handleDeleteService() {
    if (!user || !editServiceId) return;
    if (!window.confirm("Permanently delete this service listing? This cannot be undone.")) return;
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("service_providers")
      .delete()
      .eq("id", editServiceId)
      .eq("owner_id", user.id);
    setSaving(false);
    if (error) {
      setErr(error.message);
      return;
    }
    router.push("/my-listings");
  }

  if (loadingExisting) {
    return <p className="text-sm text-slate-500">Loading service...</p>;
  }

  const requiresAddress = form.service_mode === "shop" || form.service_mode === "both";

  return (
    <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-3 text-sm">
      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold mb-1">Service Category *</label>
        <select
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          className="w-full border rounded-lg px-3 py-2"
        >
          {(["Daily Help", "Repairs & Home", "Personal Care & Local"] as const).map((grp) => (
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

      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold mb-1">Business / Provider Name *</label>
        <input
          required
          minLength={3}
          value={form.business_name}
          onChange={(e) => setForm({ ...form, business_name: e.target.value })}
          placeholder="e.g., Sunita Home Cook & Tiffin, Sai RO Water Purifier Care"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Service Mode *</label>
        <select
          value={form.service_mode}
          onChange={(e) => setForm({ ...form, service_mode: e.target.value as ServiceMode })}
          className="w-full border rounded-lg px-3 py-2"
        >
          <option value="home_visit">Home Visit</option>
          <option value="shop">Shop / Studio</option>
          <option value="both">Both (Home Visit &amp; Shop)</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Gender Tag</label>
        <select
          value={form.gender_tag}
          onChange={(e) => setForm({ ...form, gender_tag: e.target.value as ServiceGenderTag })}
          className="w-full border rounded-lg px-3 py-2"
        >
          <option value="any">Any</option>
          <option value="female">Female (Maid / Cook / Beauty Parlour)</option>
          <option value="male">Male (Barber / Technician)</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Starting Price (₹)</label>
        <input
          type="number"
          min={0}
          disabled={form.pricing_unit === "varies"}
          value={form.pricing_unit === "varies" ? "" : form.starting_price}
          onChange={(e) => setForm({ ...form, starting_price: e.target.value })}
          placeholder="e.g., 299"
          className="w-full border rounded-lg px-3 py-2 disabled:opacity-50"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Pricing Unit</label>
        <select
          value={form.pricing_unit}
          onChange={(e) => setForm({ ...form, pricing_unit: e.target.value as PricingUnit })}
          className="w-full border rounded-lg px-3 py-2"
        >
          <option value="per_visit">Per Visit</option>
          <option value="per_hour">Per Hour</option>
          <option value="monthly">Monthly</option>
          <option value="varies">Price Varies</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Timings</label>
        <input
          value={form.timings}
          onChange={(e) => setForm({ ...form, timings: e.target.value })}
          placeholder="9 AM – 8 PM, Mon–Sat"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Experience (Years)</label>
        <input
          type="number"
          min={0}
          max={60}
          value={form.experience_years}
          onChange={(e) => setForm({ ...form, experience_years: e.target.value })}
          placeholder="e.g., 5"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold mb-1.5">Areas / Localities Served *</label>
        <div className="flex flex-wrap gap-1.5">
          {CHANNELS.map((c) => {
            const active = form.areas_served.includes(c.slug);
            return (
              <button
                key={c.slug}
                type="button"
                onClick={() => toggleItem("areas_served", c.slug)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                  active
                    ? "bg-teal-600 text-white border-teal-600"
                    : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                }`}
              >
                {c.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold mb-1.5">Languages Spoken</label>
        <div className="flex flex-wrap gap-1.5">
          {SERVICE_LANGUAGES.map((lang) => {
            const active = form.languages.includes(lang);
            return (
              <button
                key={lang}
                type="button"
                onClick={() => toggleItem("languages", lang)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                  active
                    ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100"
                    : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                }`}
              >
                {lang}
              </button>
            );
          })}
        </div>
      </div>

      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold mb-1">
          Shop / Street Address {requiresAddress ? "*" : "(Optional for Home Visit)"}
        </label>
        <input
          required={requiresAddress}
          value={form.address_line1}
          onChange={(e) => setForm({ ...form, address_line1: e.target.value })}
          placeholder="Shop No. / Building / Street"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Landmark</label>
        <input
          value={form.landmark}
          onChange={(e) => setForm({ ...form, landmark: e.target.value })}
          placeholder="Near Wakad Chowk"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Pincode</label>
        <input
          pattern="[0-9]{6}"
          maxLength={6}
          value={form.pincode}
          onChange={(e) => setForm({ ...form, pincode: e.target.value })}
          placeholder="411057"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Phone *</label>
        <input
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          placeholder="+91..."
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">WhatsApp (Optional)</label>
        <input
          value={form.whatsapp}
          onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
          placeholder="+91..."
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold mb-1">Service Description *</label>
        <textarea
          required
          minLength={10}
          rows={3}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="Describe services offered, specializations, rate details, availability..."
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <label className="sm:col-span-2 flex items-center gap-2 text-xs font-semibold text-teal-800 dark:text-teal-300">
        <input
          type="checkbox"
          checked={form.hide_contact}
          onChange={(e) => setForm({ ...form, hide_contact: e.target.checked })}
          className="accent-teal-600"
        />
        🔒 Keep phone, WhatsApp &amp; exact address private until I approve requests (uncheck for public shops like salons/tailors)
      </label>

      {err && (
        <p className="sm:col-span-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 p-2.5 rounded-lg">
          {err}
        </p>
      )}

      <div className="sm:col-span-2 pt-2 flex flex-wrap gap-2 items-center">
        <button
          disabled={saving}
          type="submit"
          className="bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-110 text-white font-semibold px-5 py-2.5 rounded-xl disabled:opacity-60 transition"
        >
          {saving
            ? "Saving..."
            : editServiceId
              ? "Save & Resubmit Service"
              : "Submit Service for Approval"}
        </button>
        {editServiceId && (
          <>
            <button
              type="button"
              disabled={saving}
              onClick={handleDeleteService}
              className="px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-sm font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 transition disabled:opacity-60"
            >
              Delete Service
            </button>
            <Link
              href="/my-listings"
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </Link>
          </>
        )}
      </div>
    </form>
  );
}
