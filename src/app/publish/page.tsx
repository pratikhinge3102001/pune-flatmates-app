"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { CHANNELS } from "@/lib/constants";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export default function PublishPage() {
  const router = useRouter();
  const [authState, setAuthState] = useState<"checking" | "authed" | "guest">("checking");
  const [form, setForm] = useState({
    title: "",
    channel_slug: "wakad",
    room_type: "private",
    gender_pref: "any",
    furnishing: "semi_furnished",
    rent: 14000,
    deposit: 28000,
    is_broker: false,
    hide_contact: true,
    address_line1: "",
    address_line2: "",
    landmark: "",
    pincode: "",
    city: "Pune",
    state: "Maharashtra",
    country: "India",
    phone: "",
    whatsapp: "",
    email: "",
    description: "",
  });
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setAuthState("guest");
      return;
    }
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      setAuthState(data.user ? "authed" : "guest");
    });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!isSupabaseConfigured()) {
      setErr("Configure Supabase in .env.local first.");
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setLoading(false);
      router.push("/login");
      return;
    }

    const { error } = await supabase.from("listings").insert({
      ...form,
      owner_id: user.id,
      rent: Number(form.rent),
      deposit: Number(form.deposit),
      status: "pending_review",
    });
    setLoading(false);
    if (error) setErr(error.message);
    else router.push("/my-listings");
  }

  if (authState === "checking") {
    return (
      <AppShell>
        <p className="text-sm text-slate-500">Checking your session...</p>
      </AppShell>
    );
  }

  if (authState === "guest") {
    return (
      <AppShell>
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm max-w-md space-y-3">
          <h1 className="text-lg font-bold">Sign in to post a listing</h1>
          <p className="text-xs text-slate-600">
            Please sign in first so your listing is linked to your account.
          </p>
          <Link
            href="/login?next=/publish"
            className="inline-block bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold px-4 py-2 rounded-lg"
          >
            Sign In / Sign Up
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm max-w-3xl">
        <h1 className="text-lg font-bold mb-1">Post a Room / Flatmate</h1>
        <p className="text-xs text-slate-500 mb-4">Enters Pending Review. Once Admin approves, it posts to the web feed &amp; Telegram (without exposing your phone or flat number).</p>
        <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-3 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Title *</label>
            <input required minLength={5} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full border rounded-lg px-3 py-2" placeholder="Master Bedroom in 3BHK — Near Balewadi High St" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Locality / Area *</label>
            <select value={form.channel_slug} onChange={(e) => setForm({ ...form, channel_slug: e.target.value })} className="w-full border rounded-lg px-3 py-2">
              {CHANNELS.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Room Type</label>
            <select value={form.room_type} onChange={(e) => setForm({ ...form, room_type: e.target.value })} className="w-full border rounded-lg px-3 py-2">
              <option value="private">Private Room</option>
              <option value="master">Master Bedroom</option>
              <option value="shared">Shared Room</option>
              <option value="full_flat">Full Flat</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Rent (₹/mo) *</label>
            <input type="number" required min={1000} value={form.rent} onChange={(e) => setForm({ ...form, rent: Number(e.target.value) })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Deposit (₹)</label>
            <input type="number" min={0} value={form.deposit} onChange={(e) => setForm({ ...form, deposit: Number(e.target.value) })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Gender Pref</label>
            <select value={form.gender_pref} onChange={(e) => setForm({ ...form, gender_pref: e.target.value })} className="w-full border rounded-lg px-3 py-2">
              <option value="any">Any Gender</option>
              <option value="male">Male Only</option>
              <option value="female">Female Only</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Furnishing</label>
            <select value={form.furnishing} onChange={(e) => setForm({ ...form, furnishing: e.target.value })} className="w-full border rounded-lg px-3 py-2">
              <option value="fully_furnished">Fully Furnished</option>
              <option value="semi_furnished">Semi-Furnished</option>
              <option value="unfurnished">Unfurnished</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Address Line 1 *</label>
            <input required value={form.address_line1} onChange={(e) => setForm({ ...form, address_line1: e.target.value })} className="w-full border rounded-lg px-3 py-2" placeholder="Flat / Society / Building" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Address Line 2 (Optional)</label>
            <input value={form.address_line2} onChange={(e) => setForm({ ...form, address_line2: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Landmark *</label>
            <input required value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} className="w-full border rounded-lg px-3 py-2" placeholder="Near Infosys Circle" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Pincode *</label>
            <input required pattern="[0-9]{6}" maxLength={6} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} className="w-full border rounded-lg px-3 py-2" placeholder="411057" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">City *</label>
            <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">State *</label>
            <input required value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Country *</label>
            <input required value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Phone</label>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full border rounded-lg px-3 py-2" placeholder="+91..." />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">WhatsApp</label>
            <input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className="w-full border rounded-lg px-3 py-2" placeholder="+91..." />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Description *</label>
            <textarea required minLength={10} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <label className="sm:col-span-2 flex items-center gap-2 text-xs">
            <input type="checkbox" checked={form.is_broker} onChange={(e) => setForm({ ...form, is_broker: e.target.checked })} />
            Brokerage applicable
          </label>
          <label className="sm:col-span-2 flex items-center gap-2 text-xs font-semibold text-teal-800">
            <input type="checkbox" checked={form.hide_contact} onChange={(e) => setForm({ ...form, hide_contact: e.target.checked })} />
            🔒 Keep my phone, WhatsApp &amp; exact flat number private until I approve seekers (Recommended)
          </label>
          {err && <p className="sm:col-span-2 text-xs text-red-700 bg-red-50 p-2 rounded">{err}</p>}
          <div className="sm:col-span-2 pt-2">
            <button disabled={loading} type="submit" className="bg-teal-600 hover:bg-teal-700 text-white font-semibold px-5 py-2.5 rounded-lg disabled:opacity-60">
              {loading ? "Submitting..." : "Submit for Admin Approval"}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
