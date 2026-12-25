"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AppShell";
import {
  areaSlugToName,
  SERVICE_CATEGORIES,
  SERVICE_CATEGORY_GROUPS,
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
  const [showAiPaste, setShowAiPaste] = useState(false);
  const [aiRawText, setAiRawText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState("");
  const [polishBusy, setPolishBusy] = useState(false);

  async function handlePolishService() {
    if (!user) return;
    setErr("");
    setAiNotice("");
    setPolishBusy(true);
    try {
      const res = await fetch("/api/ai/polish-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "service",
          title: form.business_name,
          description: form.description,
          area: form.areas_input || "Pune",
          category: form.category,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || "Could not polish text with AI.");
      } else {
        setForm((prev) => ({
          ...prev,
          business_name: json.title || prev.business_name,
          description: json.description || prev.description,
        }));
        setAiNotice("Polished service name & description with AI! Review before submitting.");
      }
    } catch {
      setErr("Could not reach AI Polisher.");
    } finally {
      setPolishBusy(false);
    }
  }

  async function handleAiAutoFill() {
    if (!aiRawText.trim()) return;
    setErr("");
    setAiNotice("");
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/parse-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText: aiRawText, targetType: "service" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || "AI auto-fill unavailable — please fill the form manually.");
      } else if (json.data) {
        const d = json.data;
        setForm((prev) => ({
          ...prev,
          category: d.category || prev.category,
          business_name: d.business_name || prev.business_name,
          description: d.description || prev.description,
          service_mode: d.service_mode || prev.service_mode,
          areas_input:
            Array.isArray(d.areas_served) && d.areas_served.length > 0
              ? d.areas_served.join(", ")
              : prev.areas_input,
          starting_price: d.starting_price != null ? String(d.starting_price) : prev.starting_price,
          pricing_unit: d.pricing_unit || prev.pricing_unit,
          timings: d.timings || prev.timings,
          experience_years: d.experience_years != null ? String(d.experience_years) : prev.experience_years,
          languages: Array.isArray(d.languages) && d.languages.length > 0 ? d.languages : prev.languages,
          gender_tag: d.gender_tag || prev.gender_tag,
          address_line1: d.address_line1 || prev.address_line1,
          landmark: d.landmark || prev.landmark,
          pincode: d.pincode || prev.pincode,
          phone: d.phone || prev.phone,
          whatsapp: d.whatsapp || prev.whatsapp,
        }));
        setAiNotice("Auto-filled! Review all details below before submitting.");
        setShowAiPaste(false);
      }
    } catch {
      setErr("Could not reach AI auto-fill — please fill manually.");
    } finally {
      setAiBusy(false);
    }
  }

  const [form, setForm] = useState({
    category: "maid_housekeeping",
    business_name: "",
    description: "",
    service_mode: "home_visit" as ServiceMode,
    areas_input: "",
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
    email: "",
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
          areas_input: (row.areas_served || []).map(areaSlugToName).join(", "),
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
          email: row.email || "",
          hide_contact: row.hide_contact,
        });
        setLoadingExisting(false);
      });
  }, [authReady, user, editServiceId]);

  function toggleLanguage(value: string) {
    setForm((prev) => {
      const current = prev.languages;
      const next = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];
      return { ...prev, languages: next };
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
    const parsedAreas = form.areas_input
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean);
    if (parsedAreas.length === 0) {
      setErr("Please enter at least one area or locality served (comma-separated for multiple).");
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
      areas_served: parsedAreas,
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
      email: form.email.trim() || null,
      hide_contact: form.hide_contact,
      status: "pending_review",
    };

    let savedId = editServiceId;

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
      const { data: inserted, error } = await supabase
        .from("service_providers")
        .insert({
          ...payload,
          owner_id: user.id,
        })
        .select("id")
        .single();
      setSaving(false);
      if (error) {
        setErr(error.message);
        return;
      }
      savedId = inserted?.id || null;
    }

    if (savedId) {
      fetch("/api/ai/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "service", id: savedId }),
      }).catch(() => {});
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
    <div className="space-y-4">
      <div className="rounded-xl border border-teal-200/80 dark:border-teal-900/70 bg-teal-50/40 dark:bg-teal-950/20 p-3 space-y-2">
        <button
          type="button"
          onClick={() => setShowAiPaste((prev) => !prev)}
          className="w-full flex items-center justify-between text-xs font-bold text-teal-800 dark:text-teal-300"
        >
          <span>✨ Paste WhatsApp / Telegram text to auto-fill service</span>
          <span>{showAiPaste ? "Hide ▴" : "Open ▾"}</span>
        </button>
        {showAiPaste && (
          <div className="space-y-2 pt-1">
            <textarea
              rows={3}
              value={aiRawText}
              onChange={(e) => setAiRawText(e.target.value)}
              placeholder="Paste a WhatsApp/Telegram message about a maid, cook, plumber, salon, etc..."
              className="w-full border rounded-lg px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={aiBusy || aiRawText.trim().length < 10}
              onClick={handleAiAutoFill}
              className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold disabled:opacity-50 transition"
            >
              {aiBusy ? "Extracting..." : "✨ Auto-Fill Service"}
            </button>
          </div>
        )}
        {aiNotice && (
          <p className="text-xs font-semibold text-teal-800 dark:text-teal-300">✅ {aiNotice}</p>
        )}
      </div>

      <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-3 text-sm">
      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold mb-1">Service Category *</label>
        <select
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          className="w-full border rounded-lg px-3 py-2"
        >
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
        <label className="block text-xs font-semibold mb-1">
          Areas / Localities Served * <span className="font-normal text-slate-500">(comma-separated for multiple)</span>
        </label>
        <input
          required
          value={form.areas_input}
          onChange={(e) => setForm({ ...form, areas_input: e.target.value })}
          placeholder="e.g., Wakad, Baner, Koregaon Park, Bavdhan"
          className="w-full border rounded-lg px-3 py-2"
        />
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
                onClick={() => toggleLanguage(lang)}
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
        <label className="block text-xs font-semibold mb-1">Email (Optional)</label>
        <input
          type="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          placeholder="shop@example.com"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div className="sm:col-span-2">
        <div className="flex items-center justify-between gap-2 mb-1">
          <label className="block text-xs font-semibold">Service Description *</label>
          {user && (
            <button
              type="button"
              disabled={polishBusy || (!form.business_name.trim() && !form.description.trim())}
              onClick={handlePolishService}
              className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 hover:bg-teal-100 disabled:opacity-50 transition"
            >
              {polishBusy ? "Polishing..." : "🪄 Polish with AI"}
            </button>
          )}
        </div>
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
    </div>
  );
}
