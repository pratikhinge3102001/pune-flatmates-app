"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AppShell";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { fmtListingRent } from "@/lib/format";
import {
  formatServicePrice,
  getServiceCategory,
  type ServiceContactRequest,
  type ServiceProvider,
} from "@/lib/services";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { ContactRequest, Listing } from "@/lib/types";

interface OwnerContactRequest extends ContactRequest {
  profiles?: { full_name: string; email: string; verified?: boolean } | null;
}

export default function MyListingsPage() {
  const { user, isVerified, authReady } = useAuth();
  const [activeTab, setActiveTab] = useState<"stays" | "services">("stays");
  const [listings, setListings] = useState<Listing[]>([]);
  const [requests, setRequests] = useState<OwnerContactRequest[]>([]);
  const [myServices, setMyServices] = useState<ServiceProvider[]>([]);
  const [serviceRequests, setServiceRequests] = useState<ServiceContactRequest[]>([]);
  const [loading, setLoading] = useState(true);

  async function load(userId: string) {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = createClient();
    const [{ data: mine }, { data: svcMine }] = await Promise.all([
      supabase
        .from("listings")
        .select("*")
        .eq("owner_id", userId)
        .order("id", { ascending: false }),
      supabase
        .from("service_providers")
        .select("*")
        .eq("owner_id", userId)
        .order("created_at", { ascending: false }),
    ]);

    const rows = (mine || []) as Listing[];
    const svcRows = (svcMine || []) as ServiceProvider[];
    setListings(rows);
    setMyServices(svcRows);

    if (rows.length) {
      const { data: reqs } = await supabase
        .from("contact_requests")
        .select("*, profiles(full_name, email, verified)")
        .in(
          "listing_id",
          rows.map((r) => r.id)
        )
        .order("created_at", { ascending: false });
      setRequests((reqs || []) as OwnerContactRequest[]);
    } else {
      setRequests([]);
    }

    if (svcRows.length) {
      const { data: sReqs } = await supabase
        .from("service_contact_requests")
        .select("*, profiles(full_name, email, verified), service_providers(id, business_name, category)")
        .in(
          "service_id",
          svcRows.map((s) => s.id)
        )
        .order("created_at", { ascending: false });
      setServiceRequests((sReqs || []) as ServiceContactRequest[]);
    } else {
      setServiceRequests([]);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLoading(false);
      return;
    }
    load(user.id);
  }, [authReady, user]);

  async function markFilled(id: number) {
    if (!user) return;
    const supabase = createClient();
    await supabase.from("listings").update({ status: "filled" }).eq("id", id);
    load(user.id);
  }

  async function deleteListing(id: number, title: string) {
    if (!user) return;
    if (!window.confirm(`Permanently delete listing "${title}"? This cannot be undone.`)) return;
    const supabase = createClient();
    const { data: photos } = await supabase
      .from("listing_photos")
      .select("storage_path")
      .eq("listing_id", id);
    const paths = (photos || []).map((p: { storage_path: string }) => p.storage_path).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from("listing-photos").remove(paths);
    }
    await supabase.from("listings").delete().eq("id", id).eq("owner_id", user.id);
    load(user.id);
  }

  async function decide(reqId: number, status: "approved" | "declined") {
    if (!user) return;
    const supabase = createClient();
    await supabase.from("contact_requests").update({ status }).eq("id", reqId);
    load(user.id);
  }

  async function hideService(serviceId: string) {
    if (!user) return;
    const supabase = createClient();
    await supabase.from("service_providers").update({ status: "hidden" }).eq("id", serviceId);
    load(user.id);
  }

  async function deleteService(serviceId: string, name: string) {
    if (!user) return;
    if (!window.confirm(`Permanently delete service "${name}"? This cannot be undone.`)) return;
    const supabase = createClient();
    await supabase
      .from("service_providers")
      .delete()
      .eq("id", serviceId)
      .eq("owner_id", user.id);
    load(user.id);
  }

  async function decideServiceRequest(reqId: string, status: "approved" | "declined") {
    if (!user) return;
    const supabase = createClient();
    await supabase.from("service_contact_requests").update({ status }).eq("id", reqId);
    load(user.id);
  }

  if (!authReady || loading) {
    return <p className="text-sm text-slate-500">Loading your listings...</p>;
  }

  if (!user) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm max-w-md space-y-3">
        <h1 className="text-lg font-bold">Sign in to view your listings</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Track your posted rooms and approve or decline incoming contact requests.
        </p>
        <Link
          href="/login?next=/my-listings"
          className="inline-block bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold px-4 py-2 rounded-xl"
        >
          Sign In / Sign Up
        </Link>
      </div>
    );
  }

  const pendingStayReqs = requests.filter((r) => r.status === "pending").length;
  const pendingSvcReqs = serviceRequests.filter((r) => r.status === "pending").length;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-xl font-bold">My Posts &amp; Requests</h1>
          {isVerified && <VerifiedBadge />}
        </div>
        <Link
          href={activeTab === "services" ? "/publish?type=service" : "/publish"}
          className="text-xs font-semibold px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:brightness-110 transition"
        >
          {activeTab === "services" ? "+ List a Service" : "+ Post Flat / PG"}
        </Link>
      </div>

      {/* Clean 2-Tab Switcher: Flats & PGs vs Services */}
      <div className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-800/90 text-xs sm:text-sm font-bold">
        <button
          type="button"
          onClick={() => setActiveTab("stays")}
          className={`px-3 sm:px-4 py-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            activeTab === "stays"
              ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <span>🏠</span>
          <span>Flats &amp; PGs ({listings.length})</span>
          {pendingStayReqs > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500 text-white">
              {pendingStayReqs}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("services")}
          className={`px-3 sm:px-4 py-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            activeTab === "services"
              ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          }`}
        >
          <span>🛠️</span>
          <span>My Services ({myServices.length})</span>
          {pendingSvcReqs > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500 text-white">
              {pendingSvcReqs}
            </span>
          )}
        </button>
      </div>

      {activeTab === "stays" ? (
      <div className="space-y-4">
      {requests.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 mb-5 shadow-sm">
          <h2 className="font-bold text-sm mb-2">Incoming Contact Requests</h2>
          <div className="divide-y dark:divide-slate-800">
            {requests.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-xs font-bold flex items-center gap-1.5 flex-wrap">
                    <span>Listing #{r.listing_id} &bull; {r.profiles?.full_name || "Seeker"} ({r.profiles?.email || "email hidden"})</span>
                    {r.profiles?.verified && <VerifiedBadge />}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">&ldquo;{r.intro_message}&rdquo;</div>
                </div>
                {r.status === "pending" ? (
                  <div className="flex gap-2">
                    <button onClick={() => decide(r.id, "approved")} className="text-xs font-semibold px-3 py-1 rounded-lg bg-green-600 text-white hover:bg-green-700 transition">Approve &amp; Share</button>
                    <button onClick={() => decide(r.id, "declined")} className="text-xs font-semibold px-3 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 transition">Decline</button>
                  </div>
                ) : (
                  <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{r.status}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3">
        {listings.map((l) => (
          <div key={l.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap shadow-sm hover:shadow-md transition">
            <div>
              <div className="flex gap-2 items-center mb-1 flex-wrap">
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{l.status}</span>
                <span className="text-xs font-semibold">#{l.channel_slug}</span>
                <span className="text-xs font-bold">{fmtListingRent(l.rent, l.listing_category)}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-semibold">
                  {l.vacancies ?? 1} {(l.vacancies ?? 1) === 1 ? "Vacancy" : "Vacancies"}
                </span>
                {l.available_from && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    From {l.available_from}
                  </span>
                )}
              </div>
              <div className="font-bold text-sm">{l.title}</div>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <Link
                href={`/publish?edit=${l.id}`}
                className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                Edit
              </Link>
              {l.status !== "filled" && (
                <button onClick={() => markFilled(l.id)} className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white hover:opacity-90 transition">
                  Mark Filled
                </button>
              )}
              <button
                type="button"
                onClick={() => deleteListing(l.id, l.title)}
                className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
        {listings.length === 0 && <p className="text-sm text-slate-500">No flats or PGs submitted yet.</p>}
      </div>
      </div>
      ) : (
      /* My Services Tab */
      <section className="space-y-4">

        {serviceRequests.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
            <h3 className="font-bold text-sm mb-2">Incoming Service Contact Requests</h3>
            <div className="divide-y dark:divide-slate-800">
              {serviceRequests.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <div className="text-xs font-bold flex items-center gap-1.5 flex-wrap">
                      <span>
                        {r.service_providers?.business_name || "Service"} &bull;{" "}
                        {r.profiles?.full_name || "Resident"} ({r.profiles?.email || "email hidden"})
                      </span>
                      {r.profiles?.verified && <VerifiedBadge />}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">&ldquo;{r.message}&rdquo;</div>
                  </div>
                  {r.status === "pending" ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => decideServiceRequest(r.id, "approved")}
                        className="text-xs font-semibold px-3 py-1 rounded-lg bg-green-600 text-white hover:bg-green-700 transition"
                      >
                        Approve &amp; Share
                      </button>
                      <button
                        type="button"
                        onClick={() => decideServiceRequest(r.id, "declined")}
                        className="text-xs font-semibold px-3 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 transition"
                      >
                        Decline
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                      {r.status}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3">
          {myServices.map((s) => {
            const cat = getServiceCategory(s.category);
            return (
              <div
                key={s.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap shadow-sm hover:shadow-md transition"
              >
                <div>
                  <div className="flex gap-2 items-center mb-1 flex-wrap">
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                        s.status === "live"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                          : s.status === "hidden"
                            ? "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            : "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                      }`}
                    >
                      {s.status}
                    </span>
                    <span className="text-xs font-semibold">
                      {cat.icon} {cat.label}
                    </span>
                    <span className="text-xs font-bold text-teal-700 dark:text-teal-300">
                      {formatServicePrice(s.starting_price, s.pricing_unit)}
                    </span>
                    {s.is_verified && <VerifiedBadge />}
                  </div>
                  <div className="font-bold text-sm">{s.business_name}</div>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <Link
                    href={`/publish?type=service&editService=${s.id}`}
                    className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                  >
                    Edit
                  </Link>
                  {s.status !== "hidden" && (
                    <button
                      type="button"
                      onClick={() => hideService(s.id)}
                      className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white hover:opacity-90 transition"
                    >
                      Hide
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteService(s.id, s.business_name)}
                    className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
          {myServices.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              You have not listed any local services yet.
            </p>
          )}
        </div>
      </section>
      )}
    </div>
  );
}
