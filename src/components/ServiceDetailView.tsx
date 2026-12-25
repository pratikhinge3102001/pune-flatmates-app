"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AppShell";
import { LocationMap } from "@/components/LocationMap";
import { ShareButton } from "@/components/ShareButton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { resolveCoords } from "@/lib/format";
import {
  areaSlugToName,
  formatServiceFullAddress,
  formatServicePrice,
  formatServicePublicAddress,
  getServiceCategory,
  googleMapsUrl,
  SERVICE_SAFETY_WARNING,
  serviceGenderLabel,
  serviceModeLabel,
  type ServiceContactRequest,
  type ServiceProvider,
  type ServiceReview,
} from "@/lib/services";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export function ServiceDetailView({
  initialService,
  isModal = false,
  onClose,
  onSelectService,
}: {
  initialService: ServiceProvider;
  isModal?: boolean;
  onClose?: () => void;
  onSelectService?: (svc: ServiceProvider) => void;
}) {
  const { user, isAdmin, authReady } = useAuth();
  const [service, setService] = useState<ServiceProvider>(initialService);
  const [myReq, setMyReq] = useState<ServiceContactRequest | null>(null);
  const [reviews, setReviews] = useState<ServiceReview[]>([]);
  const [similarServices, setSimilarServices] = useState<ServiceProvider[]>([]);
  const [canSee, setCanSee] = useState<boolean>(true);
  const [reqMsg, setReqMsg] = useState("");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [hasReviewed, setHasReviewed] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiOpenerBusy, setAiOpenerBusy] = useState(false);
  const [aiOpenerText, setAiOpenerText] = useState("");
  const [aiOpenerCopied, setAiOpenerCopied] = useState(false);

  async function generateServiceOpener() {
    if (!user) return;
    setAiOpenerBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/ai/write-intro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "service",
          title: service.business_name,
          category: cat.label,
          area: (service.areas_served || []).slice(0, 2).map(areaSlugToName).join(", ") || service.city,
        }),
      });
      const json = await res.json();
      if (!res.ok) setErr(json.error || "Could not generate inquiry message.");
      else if (json.message) setAiOpenerText(json.message);
    } catch {
      setErr("Could not reach AI Writer.");
    } finally {
      setAiOpenerBusy(false);
    }
  }

  const cat = getServiceCategory(service.category);
  const primaryChannelSlug = service.areas_served?.[0] || "baner";
  const hasCoords = Boolean(service.lat && service.lng) || Boolean(service.areas_served?.length);
  const [resolvedLat, resolvedLng] = resolveCoords({
    latitude: service.lat,
    longitude: service.lng,
    channel_slug: primaryChannelSlug,
  });

  async function loadExtras() {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    const [{ data: fresh }, { data: revData }, { data: simData }] = await Promise.all([
      supabase
        .from("service_providers_public")
        .select("*")
        .eq("id", initialService.id)
        .maybeSingle(),
      supabase
        .from("service_reviews")
        .select("*, profiles(full_name, verified)")
        .eq("service_id", initialService.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("service_providers_public")
        .select("*")
        .eq("status", "live")
        .eq("category", initialService.category)
        .neq("id", initialService.id)
        .order("is_verified", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    const current = (fresh as ServiceProvider | null) || initialService;
    setService(current);
    const revRows = (revData || []) as ServiceReview[];
    setReviews(revRows);

    // Prioritize similar services in the same area/locality, then with phone numbers
    const myAreas = new Set((current.areas_served || []).map((a) => a.toLowerCase()));
    const rankedSimilar = ((simData || []) as ServiceProvider[])
      .sort((a, b) => {
        const aMatch = (a.areas_served || []).some((x) => myAreas.has(x.toLowerCase())) ? 1 : 0;
        const bMatch = (b.areas_served || []).some((x) => myAreas.has(x.toLowerCase())) ? 1 : 0;
        if (bMatch !== aMatch) return bMatch - aMatch;
        const aPhone = a.phone || a.whatsapp ? 1 : 0;
        const bPhone = b.phone || b.whatsapp ? 1 : 0;
        return bPhone - aPhone;
      })
      .slice(0, 4);
    setSimilarServices(rankedSimilar);

    // Services full address & contact details are open publicly (no login required)
    setCanSee(true);

    if (!user) {
      return;
    }

    const mineRev = revRows.find((r) => r.reviewer_id === user.id);
    if (mineRev) {
      setHasReviewed(true);
      setRating(mineRev.rating);
      setComment(mineRev.comment || "");
    }
    return;
  }

  useEffect(() => {
    if (!authReady) return;
    loadExtras();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialService.id, authReady, user, isAdmin]);

  async function sendContactRequest(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setFeedback("");
    setBusy(true);
    const res = await fetch(`/api/services/${service.id}/request-contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: reqMsg }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setErr(json.error || "Could not send request.");
      return;
    }
    setFeedback("Contact request sent! The provider will approve before sharing their number.");
    setMyReq({
      id: "pending",
      service_id: service.id,
      requester_id: user?.id || "",
      message: reqMsg.trim(),
      status: "pending",
      created_at: new Date().toISOString(),
    });
    setReqMsg("");
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setFeedback("");
    setBusy(true);
    const res = await fetch(`/api/services/${service.id}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating, comment }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setErr(json.error || "Could not save review.");
      return;
    }
    setFeedback(hasReviewed ? "Your review was updated!" : "Thank you for your review!");
    setHasReviewed(true);
    loadExtras();
  }

  async function deleteReview(reviewId: string) {
    if (!window.confirm("Delete this review?")) return;
    const supabase = createClient();
    const { error } = await supabase.from("service_reviews").delete().eq("id", reviewId);
    if (error) {
      setErr(error.message);
      return;
    }
    setFeedback("Review deleted.");
    loadExtras();
  }

  async function reportService(defaultReason?: string) {
    setErr("");
    setFeedback("");
    const reason = window.prompt(
      defaultReason
        ? "Enter your owner contact / claim or removal note:"
        : "Why are you reporting this service? (e.g., Fake number, Overcharging, No response)",
      defaultReason || ""
    );
    if (!reason || reason.trim().length < 3) return;
    const res = await fetch(`/api/services/${service.id}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErr(json.error || "Could not submit report.");
    } else {
      setFeedback(
        defaultReason
          ? "Claim/removal request logged for Admin review."
          : "Report logged. 2+ reports automatically pause the listing for Admin review."
      );
    }
  }

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : service.avg_rating && Number(service.avg_rating) > 0
        ? Number(service.avg_rating).toFixed(1)
        : null;
  const reviewCount = reviews.length || service.review_count || 0;
  const isOwner = Boolean(user && user.id === service.owner_id);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3.5 break-words">
        <div className="flex items-start justify-between gap-2.5">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/70">
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
              </span>
              {service.is_verified && <VerifiedBadge />}
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {serviceModeLabel(service.service_mode)}
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-snug break-words">
              {service.business_name}
            </h1>
            <div className="flex items-center gap-3 flex-wrap pt-0.5">
              <span className="text-base sm:text-lg font-extrabold text-teal-700 dark:text-teal-300">
                {formatServicePrice(service.starting_price, service.pricing_unit)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {avgRating ? `★ ${avgRating} (${reviewCount} reviews)` : "No reviews yet"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <ShareButton
              title={service.business_name}
              text={`${cat.label} in ${(service.areas_served || []).slice(0, 2).map(areaSlugToName).join(", ") || service.city}: ${service.business_name}`}
              path={`/services/${service.id}`}
            />
            {isModal && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="w-8 h-8 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold"
              >
                ×
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {service.timings && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              🕒 {service.timings}
            </span>
          )}
          {service.experience_years != null && service.experience_years > 0 && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              🏅 {service.experience_years}+ yrs exp
            </span>
          )}
          {service.gender_tag !== "any" && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              👤 {serviceGenderLabel(service.gender_tag)}
            </span>
          )}
          {service.languages && service.languages.length > 0 && (
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              🗣️ {service.languages.join(", ")}
            </span>
          )}
        </div>

        {service.areas_served && service.areas_served.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {service.areas_served.map((slug) => (
              <span
                key={slug}
                className="px-2.5 py-0.5 rounded-full bg-slate-900 dark:bg-slate-700 text-white font-semibold"
              >
                #{areaSlugToName(slug)}
              </span>
            ))}
          </div>
        )}

        <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
          {service.description}
        </p>

        <div className="text-xs sm:text-sm bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl">
          <strong>Location / Area:</strong>{" "}
          {canSee && service.address_line1
            ? formatServiceFullAddress(service)
            : formatServicePublicAddress(service)}
          {!canSee && (
            <span className="ml-2 text-xs text-teal-700 dark:text-teal-400 font-semibold">
              🔒 Sign in to view full address
            </span>
          )}
        </div>

        <div className="text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 p-2.5 rounded-xl">
          ⚠️ {SERVICE_SAFETY_WARNING}
        </div>

        {/* Contact Section */}
        {canSee ? (
          <div className="space-y-2.5 pt-1">
            {service.phone || service.whatsapp || service.email ? (
              <div className="grid sm:grid-cols-3 gap-2">
                {service.phone && (
                  <a
                    href={`tel:${service.phone}`}
                    className="text-center text-sm font-semibold py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition truncate"
                  >
                    📞 {service.phone}
                  </a>
                )}
                {service.whatsapp && (
                  <a
                    href={`https://wa.me/${service.whatsapp.replace(/\D/g, "")}${aiOpenerText ? `?text=${encodeURIComponent(aiOpenerText)}` : ""}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-center text-sm font-semibold py-2.5 px-3 rounded-xl bg-green-600 text-white hover:bg-green-700 transition truncate"
                  >
                    💬 {service.whatsapp}
                  </a>
                )}
                {service.email && (
                  <a
                    href={`mailto:${service.email}`}
                    className="text-center text-sm font-semibold py-2.5 px-3 rounded-xl bg-teal-600 text-white hover:bg-teal-700 transition truncate"
                  >
                    ✉️ {service.email}
                  </a>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No phone, WhatsApp or email listed for this service yet.
              </p>
            )}

            {/* AI Inquiry / WhatsApp Opener (Logged-in users only) */}
            <div className="rounded-xl border border-teal-200/70 dark:border-teal-900/70 bg-teal-50/40 dark:bg-teal-950/20 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-teal-900 dark:text-teal-200">
                  ✍️ AI Inquiry Message Writer
                </span>
                {!user ? (
                  <Link
                    href={`/login?next=/services/${service.id}`}
                    className="text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:underline"
                  >
                    🔒 Sign in to draft message
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={aiOpenerBusy}
                    onClick={generateServiceOpener}
                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50 transition"
                  >
                    {aiOpenerBusy ? "Drafting..." : aiOpenerText ? "Regenerate" : "✨ Draft Message"}
                  </button>
                )}
              </div>
              {aiOpenerText && (
                <div className="space-y-1.5">
                  <p className="text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2 text-slate-700 dark:text-slate-200">
                    {aiOpenerText}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(aiOpenerText);
                        setAiOpenerCopied(true);
                        setTimeout(() => setAiOpenerCopied(false), 1800);
                      }}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {aiOpenerCopied ? "✓ Copied!" : "📋 Copy Message"}
                    </button>
                    {service.whatsapp && (
                      <a
                        href={`https://wa.me/${service.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(aiOpenerText)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-green-600 text-white hover:bg-green-700"
                      >
                        Send on WhatsApp →
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : !user ? (
          <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs text-teal-900 dark:text-teal-200 font-medium">
              Sign in to view this provider&apos;s full address, phone number &amp; email.
            </span>
            <Link
              href={`/login?next=/services/${service.id}`}
              className="text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition"
            >
              Sign In
            </Link>
          </div>
        ) : myReq?.status === "pending" ? (
          <div className="text-xs bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200 p-3 rounded-xl font-medium">
            Your contact request is pending approval by the provider.
          </div>
        ) : myReq?.status === "declined" ? (
          <div className="text-xs bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 p-3 rounded-xl">
            Your previous contact request was declined by the provider.
          </div>
        ) : (
          <form onSubmit={sendContactRequest} className="space-y-2 pt-1">
            <textarea
              required
              minLength={5}
              value={reqMsg}
              onChange={(e) => setReqMsg(e.target.value)}
              rows={2}
              placeholder="Briefly describe what you need & your locality (e.g., 2BHK daily cleaning in Wakad, morning slot)..."
              className="w-full border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-110 text-white font-semibold py-2.5 rounded-xl text-sm disabled:opacity-60 transition"
            >
              {busy ? "Sending..." : "🔒 Request Contact Details"}
            </button>
          </form>
        )}

        <div className="pt-1 flex items-center justify-between gap-2 flex-wrap text-xs">
          {isModal ? (
            <Link
              href={`/services/${service.id}`}
              className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
            >
              Open full page →
            </Link>
          ) : (
            <Link
              href="/services"
              className="font-semibold text-slate-600 dark:text-slate-400 hover:underline"
            >
              ← Back to Services
            </Link>
          )}
          <button
            type="button"
            onClick={() => reportService()}
            className="text-red-700 dark:text-red-400 hover:underline font-medium"
          >
            ⚑ Report Listing
          </button>
        </div>

        {feedback && (
          <p className="text-xs text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/50 p-2.5 rounded-xl">
            {feedback}
          </p>
        )}
        {err && (
          <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 p-2.5 rounded-xl">
            {err}
          </p>
        )}
      </div>

      {/* Inline OpenStreetMap + Google Maps Deep Link */}
      {hasCoords && (
        <div className="space-y-2">
          <LocationMap
            title={service.business_name}
            address={
              canSee && service.address_line1
                ? formatServiceFullAddress(service)
                : formatServicePublicAddress(service)
            }
            channelSlug={primaryChannelSlug}
            latitude={service.lat}
            longitude={service.lng}
            compact={isModal}
          />
          <div className="flex justify-end">
            <a
              href={googleMapsUrl(resolvedLat, resolvedLng)}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
            >
              Open in Google Maps ↗
            </a>
          </div>
        </div>
      )}

      {/* Reviews Section */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-sm">
            Reviews {reviewCount > 0 ? `(${reviewCount})` : ""}
          </h2>
          {avgRating && (
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300">
              ★ {avgRating} / 5
            </span>
          )}
        </div>

        {user && !isOwner && service.status === "live" && (
          <form
            onSubmit={submitReview}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold">
                {hasReviewed ? "Update your review" : "Rate this provider"}
              </span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className={`text-lg leading-none transition ${
                      star <= rating ? "text-amber-400" : "text-slate-300 dark:text-slate-600"
                    }`}
                    aria-label={`Rate ${star} stars`}
                  >
                    ★
                  </button>
                ))}
              </div>
            </div>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              placeholder="Share punctuality, quality of work, pricing transparency (optional)..."
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs bg-white dark:bg-slate-900"
            />
            <button
              type="submit"
              disabled={busy}
              className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-60 transition"
            >
              {hasReviewed ? "Update Review" : "Submit Review"}
            </button>
          </form>
        )}

        {reviews.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No reviews yet. Be the first resident to review!
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {reviews.map((rev) => (
              <div key={rev.id} className="py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <span>{rev.profiles?.full_name || "Resident"}</span>
                    {rev.profiles?.verified && <VerifiedBadge />}
                  </div>
                  <span className="text-xs font-bold text-amber-500">
                    {"★".repeat(rev.rating)}
                    <span className="text-slate-300 dark:text-slate-700">
                      {"★".repeat(5 - rev.rating)}
                    </span>
                  </span>
                </div>
                {rev.comment && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">{rev.comment}</p>
                )}
                <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                  <span>{new Date(rev.created_at).toLocaleDateString()}</span>
                  {(isAdmin || (user && user.id === rev.reviewer_id)) && (
                    <button
                      type="button"
                      onClick={() => deleteReview(rev.id)}
                      className="text-red-600 dark:text-red-400 hover:underline font-semibold"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Similar Services Nearby */}
      {similarServices.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold">
              {cat.icon} Similar {cat.label} Nearby
            </h2>
            <Link
              href="/services"
              className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
            >
              See all →
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {similarServices.map((sim) => {
              const areaText = (sim.areas_served || []).slice(0, 2).map(areaSlugToName).join(", ") || sim.city;
              const inner = (
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-teal-500 bg-slate-50/70 dark:bg-slate-800/50 transition text-left space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-bold text-xs text-slate-900 dark:text-white line-clamp-1">
                      {sim.business_name}
                    </span>
                    {sim.is_verified && <VerifiedBadge />}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                    📍 {areaText}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                    <span className="font-bold text-teal-700 dark:text-teal-300">
                      {formatServicePrice(sim.starting_price, sim.pricing_unit)}
                    </span>
                    {sim.phone && (
                      <span className="text-slate-600 dark:text-slate-300 font-semibold truncate">
                        📞 {sim.phone}
                      </span>
                    )}
                  </div>
                </div>
              );
              return onSelectService ? (
                <button
                  key={sim.id}
                  type="button"
                  onClick={() => onSelectService(sim)}
                  className="w-full"
                >
                  {inner}
                </button>
              ) : (
                <Link key={sim.id} href={`/services/${sim.id}`} className="block">
                  {inner}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
