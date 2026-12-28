"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AiRiskBadge } from "@/components/AiRiskBadge";
import { useAuth } from "@/components/AppShell";
import { PaginationBar } from "@/components/PaginationBar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { CHANNELS } from "@/lib/constants";
import { fmtListingDeposit, fmtListingRent, formatFullAddress, furnishLabel, genderLabel, roomLabel } from "@/lib/format";
import {
  areaSlugToName,
  formatServicePrice,
  getServiceCategory,
  SERVICE_CATEGORIES,
  serviceModeLabel,
  type ServiceProvider,
  type ServiceReport,
} from "@/lib/services";

const ADMIN_PAGE_SIZE = 25;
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

type AdminDetailItem =
  | { kind: "listing"; data: Listing }
  | { kind: "service"; data: ServiceProvider }
  | { kind: "report"; data: ServiceReport }
  | { kind: "request"; data: AdminContactRequest }
  | { kind: "user"; data: AdminUserRow };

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
  const [userRoleFilter, setUserRoleFilter] = useState("all");
  const [userVerifiedFilter, setUserVerifiedFilter] = useState("all");
  const [userStatusFilter, setUserStatusFilter] = useState("all");
  const [userPage, setUserPage] = useState(1);

  // Pending listings filters & pagination
  const [pendingSearch, setPendingSearch] = useState("");
  const [pendingCatFilter, setPendingCatFilter] = useState("all");
  const [pendingCityFilter, setPendingCityFilter] = useState("all");
  const [pendingRiskFilter, setPendingRiskFilter] = useState("all");
  const [pendingPage, setPendingPage] = useState(1);

  // All other listings filters & pagination
  const [otherSearch, setOtherSearch] = useState("");
  const [otherStatusFilter, setOtherStatusFilter] = useState("all");
  const [otherCatFilter, setOtherCatFilter] = useState("all");
  const [otherCityFilter, setOtherCityFilter] = useState("all");
  const [otherRoomFilter, setOtherRoomFilter] = useState("all");
  const [otherGenderFilter, setOtherGenderFilter] = useState("all");
  const [otherFurnFilter, setOtherFurnFilter] = useState("all");
  const [otherSort, setOtherSort] = useState<"newest" | "rent_asc" | "rent_desc" | "vacancies_desc">("newest");
  const [otherPage, setOtherPage] = useState(1);

  // Services filters & pagination
  const [svcSearch, setSvcSearch] = useState("");
  const [svcStatusFilter, setSvcStatusFilter] = useState("all");
  const [svcCatFilter, setSvcCatFilter] = useState("all");
  const [svcVerifiedFilter, setSvcVerifiedFilter] = useState("all");
  const [svcPage, setSvcPage] = useState(1);

  // Contact requests filters & pagination
  const [reqStatusFilter, setReqStatusFilter] = useState("all");
  const [reqSearch, setReqSearch] = useState("");
  const [reqPage, setReqPage] = useState(1);

  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [aiCheckKey, setAiCheckKey] = useState<string | null>(null);
  const [detailModal, setDetailModal] = useState<AdminDetailItem | null>(null);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [selectedPendingIds, setSelectedPendingIds] = useState<number[]>([]);
  const [selectedOtherIds, setSelectedOtherIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  async function bulkApproveVerifyServices(ids: string[], label: string) {
    if (ids.length === 0) return;
    if (!window.confirm(`Approve & Verify ${ids.length} ${label}? They will immediately go LIVE with Verified badges.`)) return;
    setBulkBusy(true);
    setMsg(`Approving & verifying ${ids.length} service(s)...`);
    const supabase = createClient();
    const { error } = await supabase
      .from("service_providers")
      .update({ status: "live", is_verified: true })
      .in("id", ids);
    setBulkBusy(false);
    if (error) {
      setMsg(`Bulk approve failed: ${error.message}`);
    } else {
      setMsg(`Approved & verified ${ids.length} service(s)!`);
      setSelectedServiceIds([]);
      load();
    }
  }

  async function bulkDeleteServices(ids: string[], label: string) {
    if (ids.length === 0) return;
    if (!window.confirm(`Permanently DELETE ${ids.length} ${label}? This cannot be undone.`)) return;
    setBulkBusy(true);
    setMsg(`Deleting ${ids.length} service(s)...`);
    const supabase = createClient();
    const { error } = await supabase
      .from("service_providers")
      .delete()
      .in("id", ids);
    setBulkBusy(false);
    if (error) {
      setMsg(`Bulk delete failed: ${error.message}`);
    } else {
      setMsg(`Deleted ${ids.length} service(s).`);
      setSelectedServiceIds([]);
      load();
    }
  }

  async function bulkPublishListings(ids: number[], label: string) {
    if (ids.length === 0) return;
    if (!window.confirm(`Approve & Publish ${ids.length} ${label}? They will immediately go LIVE on the site.`)) return;
    setBulkBusy(true);
    setMsg(`Publishing ${ids.length} listing(s)...`);
    const supabase = createClient();
    const { error } = await supabase
      .from("listings")
      .update({
        status: "published",
        approved_by: user?.id ?? null,
        approved_at: new Date().toISOString(),
        rejection_reason: null,
      })
      .in("id", ids);
    setBulkBusy(false);
    if (error) {
      setMsg(`Bulk publish failed: ${error.message}`);
    } else {
      setMsg(`Approved & published ${ids.length} listing(s)!`);
      setSelectedPendingIds([]);
      load();
    }
  }

  async function bulkDeleteListings(ids: number[], label: string, clearTarget: "pending" | "other") {
    if (ids.length === 0) return;
    if (!window.confirm(`Permanently DELETE ${ids.length} ${label}? This cannot be undone.`)) return;
    setBulkBusy(true);
    setMsg(`Deleting ${ids.length} listing(s)...`);
    const supabase = createClient();
    const { error } = await supabase
      .from("listings")
      .delete()
      .in("id", ids);
    setBulkBusy(false);
    if (error) {
      setMsg(`Bulk delete failed: ${error.message}`);
    } else {
      setMsg(`Deleted ${ids.length} listing(s).`);
      if (clearTarget === "pending") setSelectedPendingIds([]);
      else setSelectedOtherIds([]);
      load();
    }
  }

  // Admin Rooms/PGs/Flatmates Auto-Drafter state
  const [roomImportMode, setRoomImportMode] = useState<"osm_pgs" | "geoapify_pgs" | "foursquare_pgs" | "tg_draft" | "bulk_paste" | "tg_seekers">("osm_pgs");
  const [pgLocality, setPgLocality] = useState("Wakad");
  const [pgCustomQuery, setPgCustomQuery] = useState("");
  const [pgRadius, setPgRadius] = useState(3000);
  const [pgLimit, setPgLimit] = useState(25);
  const [tgDraftChannel, setTgDraftChannel] = useState("");
  const [tgDraftLimit, setTgDraftLimit] = useState(15);
  const [bulkPasteText, setBulkPasteText] = useState("");
  const [seekerLeads, setSeekerLeads] = useState<
    {
      postId: string;
      channel: string;
      sourceUrl: string;
      areaName: string;
      budget: string | null;
      gender: string | null;
      snippet: string;
      suggestedReply: string;
    }[]
  >([]);
  const [copiedLeadId, setCopiedLeadId] = useState<string | null>(null);
  const [roomImportBusy, setRoomImportBusy] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("ps-admin-tg-channels");
      if (saved) setTgDraftChannel(saved);
    } catch {
      // ignore
    }
  }, []);

  async function handleRoomAutoImport(e: React.FormEvent) {
    e.preventDefault();
    setRoomImportBusy(true);
    try {
      let endpoint = "/api/admin/import/osm-pgs";
      let payload: Record<string, unknown> = {};
      if (roomImportMode === "osm_pgs") {
        setMsg(`Fetching OpenStreetMap PGs & Hostels in ${pgLocality}...`);
        endpoint = "/api/admin/import/osm-pgs";
        payload = {
          locality: pgLocality,
          custom_query: pgCustomQuery.trim() || undefined,
          radius_meters: pgRadius,
          limit: pgLimit,
          reverse_geocode: osmReverseGeo,
        };
      } else if (roomImportMode === "geoapify_pgs") {
        setMsg(`Fetching Geoapify PGs & Hostels in ${pgLocality}...`);
        endpoint = "/api/admin/import/geoapify";
        payload = {
          locality: pgLocality,
          category: "pg",
          target: "pg",
          radius_meters: pgRadius,
          limit: pgLimit,
          reverse_geocode: osmReverseGeo,
        };
      } else if (roomImportMode === "foursquare_pgs") {
        setMsg(`Fetching Foursquare PGs & Hostels (with phone numbers) in ${pgLocality}...`);
        endpoint = "/api/admin/import/foursquare";
        payload = {
          locality: pgLocality,
          category: "pg",
          custom_query: pgCustomQuery.trim() || undefined,
          target: "pg",
          radius_meters: pgRadius,
          limit: pgLimit,
          reverse_geocode: osmReverseGeo,
        };
      } else if (roomImportMode === "tg_draft") {
        try {
          localStorage.setItem("ps-admin-tg-channels", tgDraftChannel);
        } catch {
          // ignore
        }
        setMsg("Syncing public Telegram channel(s) into Pending Review...");
        endpoint = "/api/admin/import/telegram-rooms";
        payload = { channel: tgDraftChannel, limit: tgDraftLimit };
      } else if (roomImportMode === "tg_seekers") {
        try {
          localStorage.setItem("ps-admin-tg-channels", tgDraftChannel);
        } catch {
          // ignore
        }
        setMsg("Scanning public Telegram channel(s) for room seeker leads...");
        endpoint = "/api/admin/import/telegram-seekers";
        payload = { channel: tgDraftChannel, limit: Math.max(20, tgDraftLimit) };
      } else {
        setMsg("Parsing & drafting multiple flat/PG posts into Pending Review...");
        endpoint = "/api/admin/import/bulk-paste";
        payload = { raw_text: bulkPasteText };
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg(json.error || "Import failed.");
      } else if (roomImportMode === "tg_seekers") {
        setSeekerLeads(json.leads || []);
        setMsg(`Found ${json.count || 0} seeker lead(s) across ${(json.channels || []).length} channel(s). Copy a reply below to invite them to PuneSettle!`);
      } else {
        setMsg(
          `Import done: fetched ${json.fetched}, inserted ${json.inserted} pending draft(s), skipped ${json.skipped_duplicates} duplicate(s)${
            json.failed ? `, failed ${json.failed}` : ""
          }${json.reverse_geocoded ? `, reverse-geocoded ${json.reverse_geocoded}` : ""}${
            json.first_error ? ` (${json.first_error})` : ""
          }.`
        );
        if (roomImportMode === "bulk_paste") setBulkPasteText("");
        load();
      }
    } catch {
      setMsg("Room/PG import request failed.");
    } finally {
      setRoomImportBusy(false);
    }
  }

  // Admin Services Places Importer state (OSM + Geoapify + Foursquare + Overture Maps)
  const [svcSource, setSvcSource] = useState<"osm" | "geoapify" | "foursquare" | "overture">("osm");
  const [osmLocality, setOsmLocality] = useState("Wakad");
  const [osmCategory, setOsmCategory] = useState("hospital_clinic");
  const [osmCustomQuery, setOsmCustomQuery] = useState("");
  const [osmRadius, setOsmRadius] = useState(2000);
  const [osmLimit, setOsmLimit] = useState(20);
  const [osmReverseGeo, setOsmReverseGeo] = useState(false);
  const [overturePayload, setOverturePayload] = useState("");
  const [overtureTarget, setOvertureTarget] = useState<"auto" | "service" | "pg" | "flat">("auto");
  const [osmBusy, setOsmBusy] = useState(false);

  async function handleOsmImport(e: React.FormEvent) {
    e.preventDefault();
    setOsmBusy(true);
    try {
      let endpoint = "/api/admin/import/osm";
      let body: Record<string, unknown> = {};

      if (svcSource === "osm") {
        setMsg(`Fetching OpenStreetMap places for ${osmLocality}...`);
        endpoint = "/api/admin/import/osm";
        body = {
          locality: osmLocality,
          category: osmCategory,
          custom_query: osmCategory === "custom" ? osmCustomQuery.trim() : undefined,
          radius_meters: osmRadius,
          limit: osmLimit,
          reverse_geocode: osmReverseGeo,
        };
      } else if (svcSource === "geoapify") {
        setMsg(`Fetching Geoapify places for ${osmLocality}...`);
        endpoint = "/api/admin/import/geoapify";
        body = {
          locality: osmLocality,
          category: osmCategory,
          target: "service",
          radius_meters: osmRadius,
          limit: osmLimit,
          reverse_geocode: osmReverseGeo,
        };
      } else if (svcSource === "foursquare") {
        setMsg(`Fetching Foursquare places (with phones & emails) for ${osmLocality}...`);
        endpoint = "/api/admin/import/foursquare";
        body = {
          locality: osmLocality,
          category: osmCategory,
          custom_query: osmCategory === "custom" ? osmCustomQuery.trim() : undefined,
          target: "service",
          radius_meters: osmRadius,
          limit: osmLimit,
          reverse_geocode: osmReverseGeo,
        };
      } else {
        setMsg("Importing Overture Maps JSON/GeoJSON records...");
        endpoint = "/api/admin/import/overture";
        body = {
          locality: osmLocality,
          target: overtureTarget,
          records: overturePayload,
          reverse_geocode: osmReverseGeo,
        };
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg(json.error || "Import failed.");
      } else {
        setMsg(
          `Import done (${json.source || svcSource}): fetched ${json.fetched}, inserted ${json.inserted} pending draft(s), skipped ${json.skipped_duplicates} duplicate(s)${
            json.failed ? `, failed ${json.failed}` : ""
          }${json.first_error ? ` (${json.first_error})` : ""}${
            json.reverse_geocoded ? `, reverse-geocoded ${json.reverse_geocoded}` : ""
          }.`
        );
        if (svcSource === "overture") setOverturePayload("");
        load();
      }
    } catch {
      setMsg("Import request failed.");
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
          .limit(1000),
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

  useEffect(() => {
    setPendingPage(1);
  }, [pendingSearch, pendingCatFilter, pendingCityFilter, pendingRiskFilter]);

  useEffect(() => {
    setOtherPage(1);
  }, [otherSearch, otherStatusFilter, otherCatFilter, otherCityFilter, otherRoomFilter, otherGenderFilter, otherFurnFilter, otherSort]);

  useEffect(() => {
    setSvcPage(1);
  }, [svcSearch, svcStatusFilter, svcCatFilter, svcVerifiedFilter]);

  useEffect(() => {
    setReqPage(1);
  }, [reqStatusFilter, reqSearch]);

  useEffect(() => {
    setUserPage(1);
  }, [userSearch, userRoleFilter, userVerifiedFilter, userStatusFilter]);

  const pendingCities = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of pending) {
      const c = (l.city || "Pune").trim();
      map.set(c, (map.get(c) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [pending]);

  const otherCities = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of allListings) {
      const c = (l.city || "Pune").trim();
      map.set(c, (map.get(c) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [allListings]);

  const filteredPending = useMemo(() => {
    const q = pendingSearch.trim().toLowerCase();
    return pending.filter((l) => {
      if (pendingCatFilter !== "all" && (l.listing_category || "flat") !== pendingCatFilter) return false;
      if (pendingCityFilter !== "all" && (l.city || "Pune").toLowerCase() !== pendingCityFilter.toLowerCase()) return false;
      if (pendingRiskFilter !== "all" && (l.ai_risk_level || "low") !== pendingRiskFilter) return false;
      if (q) {
        const hay = `${l.id} ${l.title} ${l.area_name || ""} ${l.channel_slug} ${l.city} ${l.address_line1 || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pending, pendingSearch, pendingCatFilter, pendingCityFilter, pendingRiskFilter]);

  const filteredOther = useMemo(() => {
    const q = otherSearch.trim().toLowerCase();
    const list = allListings.filter((l) => {
      if (otherStatusFilter !== "all" && l.status !== otherStatusFilter) return false;
      if (otherCatFilter !== "all" && (l.listing_category || "flat") !== otherCatFilter) return false;
      if (otherCityFilter !== "all" && (l.city || "Pune").toLowerCase() !== otherCityFilter.toLowerCase()) return false;
      if (otherRoomFilter !== "all" && l.room_type !== otherRoomFilter) return false;
      if (otherGenderFilter !== "all" && l.gender_pref !== otherGenderFilter) return false;
      if (otherFurnFilter !== "all" && l.furnishing !== otherFurnFilter) return false;
      if (q) {
        const hay = `${l.id} ${l.title} ${l.area_name || ""} ${l.channel_slug} ${l.city} ${l.address_line1 || ""} ${l.landmark || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorted = [...list];
    if (otherSort === "rent_asc") sorted.sort((a, b) => (a.rent || 0) - (b.rent || 0));
    else if (otherSort === "rent_desc") sorted.sort((a, b) => (b.rent || 0) - (a.rent || 0));
    else if (otherSort === "vacancies_desc") sorted.sort((a, b) => (b.vacancies || 1) - (a.vacancies || 1));
    return sorted;
  }, [allListings, otherSearch, otherStatusFilter, otherCatFilter, otherCityFilter, otherRoomFilter, otherGenderFilter, otherFurnFilter, otherSort]);

  const filteredServices = useMemo(() => {
    const q = svcSearch.trim().toLowerCase();
    return servicesList.filter((s) => {
      if (svcStatusFilter !== "all" && s.status !== svcStatusFilter) return false;
      if (svcCatFilter !== "all" && s.category !== svcCatFilter) return false;
      if (svcVerifiedFilter === "verified" && !s.is_verified) return false;
      if (svcVerifiedFilter === "unverified" && s.is_verified) return false;
      if (q) {
        const hay = `${s.business_name} ${s.category} ${s.city || ""} ${(s.areas_served || []).join(" ")} ${s.phone || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [servicesList, svcSearch, svcStatusFilter, svcCatFilter, svcVerifiedFilter]);

  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return contactRequests.filter((r) => {
      if (reqStatusFilter !== "all" && r.status !== reqStatusFilter) return false;
      if (q) {
        const hay = `${r.listing_id} ${r.listings?.title || ""} ${r.profiles?.full_name || ""} ${r.profiles?.email || ""} ${r.intro_message || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contactRequests, reqStatusFilter, reqSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList.filter((u) => {
      if (userRoleFilter !== "all" && u.role !== userRoleFilter) return false;
      if (userVerifiedFilter === "verified" && !u.verified) return false;
      if (userVerifiedFilter === "unverified" && u.verified) return false;
      if (userStatusFilter === "active" && u.is_banned) return false;
      if (userStatusFilter === "disabled" && !u.is_banned) return false;
      if (q) {
        return u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
      }
      return true;
    });
  }, [usersList, userSearch, userRoleFilter, userVerifiedFilter, userStatusFilter]);

  const pendingTotalPages = Math.max(1, Math.ceil(filteredPending.length / ADMIN_PAGE_SIZE));
  const pagedPending = filteredPending.slice((pendingPage - 1) * ADMIN_PAGE_SIZE, pendingPage * ADMIN_PAGE_SIZE);

  const otherTotalPages = Math.max(1, Math.ceil(filteredOther.length / ADMIN_PAGE_SIZE));
  const pagedOther = filteredOther.slice((otherPage - 1) * ADMIN_PAGE_SIZE, otherPage * ADMIN_PAGE_SIZE);

  const svcTotalPages = Math.max(1, Math.ceil(filteredServices.length / ADMIN_PAGE_SIZE));
  const pagedServices = filteredServices.slice((svcPage - 1) * ADMIN_PAGE_SIZE, svcPage * ADMIN_PAGE_SIZE);

  const reqTotalPages = Math.max(1, Math.ceil(filteredRequests.length / ADMIN_PAGE_SIZE));
  const pagedRequests = filteredRequests.slice((reqPage - 1) * ADMIN_PAGE_SIZE, reqPage * ADMIN_PAGE_SIZE);

  const userTotalPages = Math.max(1, Math.ceil(filteredUsers.length / ADMIN_PAGE_SIZE));
  const pagedUsers = filteredUsers.slice((userPage - 1) * ADMIN_PAGE_SIZE, userPage * ADMIN_PAGE_SIZE);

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
        <div className="w-full sm:w-auto grid grid-cols-2 gap-1 sm:inline-flex p-1 rounded-xl bg-slate-200/80 dark:bg-slate-800 text-xs font-bold">
          <button
            type="button"
            onClick={() => setAdminTab("rooms")}
            className={`px-4 py-2 rounded-lg transition text-center ${
              adminTab === "rooms"
                ? "bg-white dark:bg-slate-700 text-teal-700 dark:text-teal-300 shadow-sm"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            🏠 Flats &amp; PGs ({pending.length})
          </button>
          <button
            type="button"
            onClick={() => setAdminTab("services")}
            className={`px-4 py-2 rounded-lg transition text-center ${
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
          {/* Multi-Source Public Places & Services Importer */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-sm space-y-3">
            <div>
              <h2 className="text-base font-bold">🗺️ Import Public Shops &amp; Services (Admin Only)</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Fetch public shops, hospitals, banks &amp; local services (with phone/email when available) into <strong>Pending Review</strong>.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold w-fit">
              <button
                type="button"
                onClick={() => setSvcSource("osm")}
                className={`px-3 py-1.5 rounded-lg transition ${svcSource === "osm" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
              >
                🗺️ OpenStreetMap
              </button>
              <button
                type="button"
                onClick={() => setSvcSource("geoapify")}
                className={`px-3 py-1.5 rounded-lg transition ${svcSource === "geoapify" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
              >
                📍 Geoapify (3k/day)
              </button>
              <button
                type="button"
                onClick={() => setSvcSource("foursquare")}
                className={`px-3 py-1.5 rounded-lg transition ${svcSource === "foursquare" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
              >
                🔷 Foursquare (Phones)
              </button>
              <button
                type="button"
                onClick={() => setSvcSource("overture")}
                className={`px-3 py-1.5 rounded-lg transition ${svcSource === "overture" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
              >
                🌍 Overture Maps (JSON)
              </button>
            </div>

            {svcSource === "overture" ? (
              <form onSubmit={handleOsmImport} className="space-y-2.5 text-xs">
                <p className="text-slate-500 dark:text-slate-400">
                  Run <code>node scripts/import-overture-pune.mjs --phones-only --limit 100</code> locally to stream Overture Maps (Meta + Microsoft + TomTom open data with phones &amp; socials) directly here, OR paste an Overture JSON / GeoJSON / NDJSON export below:
                </p>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1">Default Locality</label>
                    <input
                      value={osmLocality}
                      onChange={(e) => setOsmLocality(e.target.value)}
                      placeholder="Pune"
                      className="w-full border rounded-lg px-2.5 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Import Target</label>
                    <select
                      value={overtureTarget}
                      onChange={(e) => setOvertureTarget(e.target.value as "auto" | "service" | "pg" | "flat")}
                      className="w-full border rounded-lg px-2.5 py-2"
                    >
                      <option value="auto">Auto-detect (Services &amp; PGs)</option>
                      <option value="service">Force Local Services</option>
                      <option value="pg">Force PG / Hostel Listings</option>
                      <option value="flat">Force Flat / Apartment Listings</option>
                    </select>
                  </div>
                </div>
                <textarea
                  required
                  rows={4}
                  value={overturePayload}
                  onChange={(e) => setOverturePayload(e.target.value)}
                  placeholder='Paste Overture JSON array, GeoJSON FeatureCollection, or NDJSON...'
                  className="w-full border rounded-lg px-2.5 py-2 font-mono text-[11px]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={osmReverseGeo}
                      onChange={(e) => setOsmReverseGeo(e.target.checked)}
                      className="accent-teal-600"
                    />
                    <span>Fill missing street/pincode via Nominatim reverse-geocode (1 req/s, max 10)</span>
                  </label>
                  <button
                    type="submit"
                    disabled={osmBusy || !overturePayload.trim()}
                    className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold disabled:opacity-60 transition"
                  >
                    {osmBusy ? "Importing..." : "Import Overture Drafts"}
                  </button>
                </div>
              </form>
            ) : (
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
                  <optgroup label="Daily Help (Maids, Cooks &amp; Tiffins)">
                    <option value="maid_housekeeping">🧹 Maid / Housekeeping</option>
                    <option value="cook_home_chef">🍳 Cook / Home Chef</option>
                    <option value="tiffin_mess">🍱 Tiffin / Mess Service</option>
                  </optgroup>
                  <optgroup label="Healthcare &amp; Banks">
                    <option value="hospital_clinic">🏥 Hospital / Clinic</option>
                    <option value="pharmacy">💊 Medical / Pharmacy</option>
                    <option value="bank_atm">🏦 Bank / ATM</option>
                  </optgroup>
                  <optgroup label="Daily Essentials &amp; Food">
                    <option value="grocery_supermarket">🛒 Grocery / Supermarket</option>
                    <option value="restaurant_cafe">🍽️ Restaurant / Cafe / Mess</option>
                    <option value="bakery_dairy">🥐 Bakery / Dairy / Sweets</option>
                  </optgroup>
                  <optgroup label="Fitness, Education &amp; Local Stores">
                    <option value="gym_fitness">🏋️ Gym / Fitness</option>
                    <option value="school_coaching">🎓 School / Coaching / Library</option>
                    <option value="hardware_electronics">🔌 Hardware / Electronics</option>
                    <option value="auto_bike_repair">🏍️ Bike / Car Repair &amp; Fuel</option>
                    <option value="courier_print">📦 Courier / Print / Stationery</option>
                    <option value="clothing_footwear">👕 Clothing / Footwear / Optical</option>
                    <option value="pet_care">🐾 Pet Shop / Vet</option>
                  </optgroup>
                  <optgroup label="Personal Care &amp; Home Services">
                    <option value="salon_barber">💇 Salon / Barber</option>
                    <option value="beauty_parlour">💅 Beauty Parlour</option>
                    <option value="tailor">🧵 Tailor</option>
                    <option value="laundry_ironing">🧺 Laundry / Ironing</option>
                    <option value="carpenter">🪚 Carpenter</option>
                    <option value="plumber">🔧 Plumber</option>
                    <option value="electrician">⚡ Electrician</option>
                    <option value="ac_appliance_repair">❄️ AC / Appliance Repair</option>
                  </optgroup>
                  <optgroup label="Any Store / Custom Search">
                    <option value="shop">🛍️ All Local Shops</option>
                    <option value="all_places">📍 All Shops &amp; Amenities</option>
                    <option value="custom">🔎 Custom Keyword (Search Anything)</option>
                  </optgroup>
                </select>
              </div>
              {osmCategory === "custom" && (
                <div className="sm:col-span-4">
                  <label className="block font-semibold mb-1">Custom OSM Search Keyword *</label>
                  <input
                    required
                    value={osmCustomQuery}
                    onChange={(e) => setOsmCustomQuery(e.target.value)}
                    placeholder="Type anything: e.g., HDFC bank, dentist, petrol pump, diagnostic, jewellery, mobile repair, temple..."
                    className="w-full border rounded-lg px-2.5 py-2"
                  />
                </div>
              )}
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
                <label className="block font-semibold mb-1">Max Results (up to 500)</label>
                <input
                  type="number"
                  min={1}
                  max={500}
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
                  {osmBusy ? "Importing..." : `Fetch ${svcSource.toUpperCase()} Drafts`}
                </button>
              </div>
            </form>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Services Queue &amp; Directory ({servicesList.length})</h2>
              {servicesList.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {pendingServicesCount > 0 && (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() =>
                        bulkApproveVerifyServices(
                          servicesList.filter((s) => s.status === "pending_review").map((s) => s.id),
                          "pending service(s)"
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 transition"
                    >
                      ✅ Approve &amp; Verify All Pending ({pendingServicesCount})
                    </button>
                  )}
                  {selectedServiceIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => bulkApproveVerifyServices(selectedServiceIds, "selected service(s)")}
                        className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold disabled:opacity-50 transition"
                      >
                        ✓ Approve &amp; Verify Selected ({selectedServiceIds.length})
                      </button>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => bulkDeleteServices(selectedServiceIds, "selected service(s)")}
                        className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50 transition"
                      >
                        🗑️ Delete Selected ({selectedServiceIds.length})
                      </button>
                    </>
                  )}
                  {pendingServicesCount > 0 && (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() =>
                        bulkDeleteServices(
                          servicesList.filter((s) => s.status === "pending_review").map((s) => s.id),
                          "pending service(s)"
                        )
                      }
                      className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 transition"
                    >
                      🗑️ Delete All Pending ({pendingServicesCount})
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() =>
                      bulkDeleteServices(
                        servicesList.map((s) => s.id),
                        "service(s) (ALL)"
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-red-400 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 transition"
                  >
                    🗑️ Delete All ({servicesList.length})
                  </button>
                </div>
              )}
            </div>
            {servicesList.length === 0 ? (
              <p className="text-sm text-slate-500">No local services submitted yet.</p>
            ) : (
              <div className="space-y-3">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-wrap gap-2 items-center shadow-sm">
                  <input
                    value={svcSearch}
                    onChange={(e) => setSvcSearch(e.target.value)}
                    placeholder="Search service name, area, city, phone..."
                    className="flex-1 min-w-[180px] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs"
                  />
                  <select
                    value={svcStatusFilter}
                    onChange={(e) => setSvcStatusFilter(e.target.value)}
                    className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending_review">Pending Review</option>
                    <option value="live">Live</option>
                    <option value="hidden">Hidden</option>
                  </select>
                  <select
                    value={svcCatFilter}
                    onChange={(e) => setSvcCatFilter(e.target.value)}
                    className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
                  >
                    <option value="all">All Categories</option>
                    {SERVICE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>{c.icon} {c.label}</option>
                    ))}
                  </select>
                  <select
                    value={svcVerifiedFilter}
                    onChange={(e) => setSvcVerifiedFilter(e.target.value)}
                    className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
                  >
                    <option value="all">Verified: Any</option>
                    <option value="verified">Verified Only</option>
                    <option value="unverified">Unverified Only</option>
                  </select>
                  {(svcSearch || svcStatusFilter !== "all" || svcCatFilter !== "all" || svcVerifiedFilter !== "all") && (
                    <button
                      type="button"
                      onClick={() => {
                        setSvcSearch("");
                        setSvcStatusFilter("all");
                        setSvcCatFilter("all");
                        setSvcVerifiedFilter("all");
                      }}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Reset
                    </button>
                  )}
                </div>

                {filteredServices.length === 0 ? (
                  <p className="text-sm text-slate-500">No services match these filters.</p>
                ) : (
              <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-3 px-3 w-8">
                        <input
                          type="checkbox"
                          aria-label="Select all services on this page"
                          checked={pagedServices.length > 0 && pagedServices.every((s) => selectedServiceIds.includes(s.id))}
                          onChange={(e) => {
                            const pageIds = pagedServices.map((s) => s.id);
                            setSelectedServiceIds((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, ...pageIds]))
                                : prev.filter((id) => !pageIds.includes(id))
                            );
                          }}
                          className="accent-teal-600"
                        />
                      </th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Service &amp; Category</th>
                      <th className="py-3 px-3">Areas &amp; Price</th>
                      <th className="py-3 px-3">AI Risk</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedServices.map((s) => {
                      const cat = getServiceCategory(s.category);
                      const checked = selectedServiceIds.includes(s.id);
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top">
                          <td className="py-3 px-3">
                            <input
                              type="checkbox"
                              aria-label={`Select ${s.business_name}`}
                              checked={checked}
                              onChange={(e) =>
                                setSelectedServiceIds((prev) =>
                                  e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                                )
                              }
                              className="accent-teal-600 mt-0.5"
                            />
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="flex flex-col gap-1 items-start">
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
                          </td>
                          <td className="py-3 px-3 min-w-[200px]">
                            <div className="font-bold text-slate-900 dark:text-white">{s.business_name}</div>
                            <div className="text-slate-500 dark:text-slate-400">
                              {cat.icon} {cat.label} &bull; {serviceModeLabel(s.service_mode)}
                            </div>
                          </td>
                          <td className="py-3 px-3 min-w-[160px]">
                            <div className="font-semibold text-teal-700 dark:text-teal-300">
                              {formatServicePrice(s.starting_price, s.pricing_unit)}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 line-clamp-2">
                              {(s.areas_served || []).map(areaSlugToName).join(", ") || s.city}
                            </div>
                          </td>
                          <td className="py-3 px-3 min-w-[150px]">
                            <AiRiskBadge
                              level={s.ai_risk_level}
                              reasons={s.ai_risk_reasons}
                              busy={aiCheckKey === `service:${s.id}`}
                              onRerun={() => rerunAiCheck("service", s.id)}
                            />
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1.5 justify-end">
                              <button
                                type="button"
                                onClick={() => setDetailModal({ kind: "service", data: s })}
                                className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-teal-300 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition"
                              >
                                View Details
                              </button>
                              {s.status !== "live" && (
                                <button
                                  type="button"
                                  onClick={() => moderateService(s.id, "approve")}
                                  className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-green-600 text-white hover:bg-green-700 transition"
                                >
                                  ✓ Approve
                                </button>
                              )}
                              {s.status === "pending_review" && (
                                <button
                                  type="button"
                                  onClick={() => moderateService(s.id, "reject")}
                                  className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 transition"
                                >
                                  Reject
                                </button>
                              )}
                              {s.status === "live" && (
                                <button
                                  type="button"
                                  onClick={() => moderateService(s.id, "hide")}
                                  className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-700 text-white hover:bg-slate-800 transition"
                                >
                                  Hide
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => moderateService(s.id, "toggle_verify", !s.is_verified)}
                                className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                              >
                                {s.is_verified ? "Unverify" : "Verify"}
                              </button>
                              <button
                                type="button"
                                onClick={() => moderateService(s.id, "delete")}
                                className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
                )}
                <PaginationBar
                  page={Math.min(svcPage, svcTotalPages)}
                  totalPages={svcTotalPages}
                  totalItems={filteredServices.length}
                  pageSize={ADMIN_PAGE_SIZE}
                  onPageChange={setSvcPage}
                  label="services"
                  scrollToTop={false}
                />
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold">Service Reports Queue ({serviceReports.length})</h2>
            {serviceReports.length === 0 ? (
              <p className="text-sm text-slate-500">No service reports yet.</p>
            ) : (
              <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-3 px-3">Service</th>
                      <th className="py-3 px-3">Reason</th>
                      <th className="py-3 px-3">Reported By</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {serviceReports.map((rep) => (
                      <tr key={rep.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-3 font-bold">
                          ⚑ {rep.service_providers?.business_name || rep.service_id}
                        </td>
                        <td className="py-3 px-3 text-red-700 dark:text-red-300 font-semibold max-w-[240px] truncate">
                          {rep.reason}
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                          {rep.profiles?.full_name || "Member"}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-slate-400">
                          {new Date(rep.created_at).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex gap-1.5 justify-end">
                            <button
                              type="button"
                              onClick={() => setDetailModal({ kind: "report", data: rep })}
                              className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-teal-300 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition"
                            >
                              View Details
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteServiceReportAdmin(rep.id)}
                              className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                            >
                              Delete Report
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
      <>
      {/* Admin-Only PGs, Flats & Flatmates Auto-Drafter (OSM + Telegram) */}
      <section className="mb-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 md:p-5 shadow-sm space-y-3">
        <div>
          <h2 className="text-base font-bold">🏠 Import PGs, Flats &amp; Flatmates (Admin Only)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pulls public PGs/Hostels (OpenStreetMap) or public Telegram channels strictly into <strong>Pending Review</strong> with AI scam checks &amp; deduplication.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold w-fit">
          <button
            type="button"
            onClick={() => setRoomImportMode("osm_pgs")}
            className={`px-3 py-1.5 rounded-lg transition ${roomImportMode === "osm_pgs" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
          >
            🗺️ OSM PGs &amp; Hostels
          </button>
          <button
            type="button"
            onClick={() => setRoomImportMode("geoapify_pgs")}
            className={`px-3 py-1.5 rounded-lg transition ${roomImportMode === "geoapify_pgs" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
          >
            📍 Geoapify PGs
          </button>
          <button
            type="button"
            onClick={() => setRoomImportMode("foursquare_pgs")}
            className={`px-3 py-1.5 rounded-lg transition ${roomImportMode === "foursquare_pgs" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
          >
            🔷 Foursquare PGs (Phones)
          </button>
          <button
            type="button"
            onClick={() => setRoomImportMode("tg_draft")}
            className={`px-3 py-1.5 rounded-lg transition ${roomImportMode === "tg_draft" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
          >
            ✈️ Telegram Bulk Sync
          </button>
          <button
            type="button"
            onClick={() => setRoomImportMode("bulk_paste")}
            className={`px-3 py-1.5 rounded-lg transition ${roomImportMode === "bulk_paste" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
          >
            📋 Bulk Multi-Post Paste
          </button>
          <button
            type="button"
            onClick={() => setRoomImportMode("tg_seekers")}
            className={`px-3 py-1.5 rounded-lg transition ${roomImportMode === "tg_seekers" ? "bg-white dark:bg-slate-700 shadow-sm text-slate-900 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}
          >
            🎯 Seeker Leads (TG)
          </button>
        </div>

        <form onSubmit={handleRoomAutoImport} className="grid sm:grid-cols-4 gap-2.5 text-xs items-end">
          {(roomImportMode === "osm_pgs" || roomImportMode === "geoapify_pgs" || roomImportMode === "foursquare_pgs") && (
            <>
              <div>
                <label className="block font-semibold mb-1">Pune / PCMC Locality</label>
                <input
                  required
                  value={pgLocality}
                  onChange={(e) => setPgLocality(e.target.value)}
                  placeholder="e.g., Wakad, Hinjewadi, Baner"
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Keyword (Optional)</label>
                <input
                  value={pgCustomQuery}
                  onChange={(e) => setPgCustomQuery(e.target.value)}
                  placeholder="Blank = all PGs/Hostels (or e.g. girls hostel)"
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Radius (m)</label>
                <input
                  type="number"
                  min={300}
                  max={5000}
                  value={pgRadius}
                  onChange={(e) => setPgRadius(Number(e.target.value))}
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Max Results (up to 500)</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={pgLimit}
                  onChange={(e) => setPgLimit(Number(e.target.value))}
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
            </>
          )}

          {(roomImportMode === "tg_draft" || roomImportMode === "tg_seekers") && (
            <>
              <div className="sm:col-span-3">
                <label className="block font-semibold mb-1">
                  Public Telegram Channels <span className="font-normal text-slate-400">(1 or up to 10 separated by commas or new lines — auto-saved)</span>
                </label>
                <textarea
                  required
                  rows={2}
                  value={tgDraftChannel}
                  onChange={(e) => setTgDraftChannel(e.target.value)}
                  placeholder={"pune_flatmates\nflatmates_pune\nhttps://t.me/s/hinjewadi_rooms"}
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Max Posts / Channel</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={tgDraftLimit}
                  onChange={(e) => setTgDraftLimit(Number(e.target.value))}
                  className="w-full border rounded-lg px-2.5 py-2"
                />
              </div>
            </>
          )}

          {roomImportMode === "bulk_paste" && (
            <div className="sm:col-span-4">
              <label className="block font-semibold mb-1">
                Paste Multiple Flat / PG Posts (up to 30 at once)
              </label>
              <textarea
                required
                rows={6}
                value={bulkPasteText}
                onChange={(e) => setBulkPasteText(e.target.value)}
                placeholder={"Paste 5–30 WhatsApp/Telegram flatmate messages separated by --- on a new line (or raw WhatsApp chat copy-paste).\n---\n1 room available in 3BHK Wakad, Rent 13k, Deposit 25k, Male, No broker, Contact 98xxxxxxxx\n---\nFemale flatmate needed in Kharadi near EON IT Park, Master bedroom 15k..."}
                className="w-full border rounded-lg px-2.5 py-2"
              />
            </div>
          )}

          <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
            {roomImportMode !== "tg_draft" && roomImportMode !== "bulk_paste" && roomImportMode !== "tg_seekers" ? (
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={osmReverseGeo}
                  onChange={(e) => setOsmReverseGeo(e.target.checked)}
                  className="accent-teal-600"
                />
                <span>Fill missing street/pincode via Nominatim reverse-geocode (1 req/s, max 10)</span>
              </label>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={roomImportBusy}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold disabled:opacity-50 transition"
            >
              {roomImportBusy
                ? "Running..."
                : roomImportMode === "tg_seekers"
                  ? "Find Seeker Leads"
                  : "Fetch & Save Pending Drafts"}
            </button>
          </div>
        </form>

        {roomImportMode === "tg_seekers" && seekerLeads.length > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Found {seekerLeads.length} Seeker Lead(s) — reply on Telegram with your matching IndiaSettle area link:
            </div>
            <div className="grid gap-2.5 max-h-96 overflow-y-auto pr-1">
              {seekerLeads.map((lead) => (
                <div
                  key={lead.postId}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-bold">
                        📍 {lead.areaName}
                      </span>
                      {lead.budget && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-semibold">
                          💰 {lead.budget}
                        </span>
                      )}
                      {lead.gender && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 font-semibold">
                          {lead.gender}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">@{lead.channel}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={lead.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                      >
                        Open Post ↗
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(lead.suggestedReply);
                          setCopiedLeadId(lead.postId);
                          setTimeout(() => setCopiedLeadId(null), 2000);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold transition"
                      >
                        {copiedLeadId === lead.postId ? "✓ Copied Reply!" : "📋 Copy Reply"}
                      </button>
                    </div>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 whitespace-pre-line line-clamp-3">
                    {lead.snippet}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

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
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h2 className="text-lg font-bold">Pending Approval Queue ({pending.length})</h2>
        {pending.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => bulkPublishListings(pending.map((l) => l.id), "pending listing(s)")}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 transition"
            >
              ✅ Approve &amp; Publish All Pending ({pending.length})
            </button>
            {selectedPendingIds.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => bulkPublishListings(selectedPendingIds, "selected listing(s)")}
                  className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold disabled:opacity-50 transition"
                >
                  ✓ Publish Selected ({selectedPendingIds.length})
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => bulkDeleteListings(selectedPendingIds, "selected pending listing(s)", "pending")}
                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50 transition"
                >
                  🗑️ Delete Selected ({selectedPendingIds.length})
                </button>
              </>
            )}
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => bulkDeleteListings(pending.map((l) => l.id), "pending listing(s) (ALL)", "pending")}
              className="px-3 py-1.5 rounded-lg border border-red-400 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 transition"
            >
              🗑️ Delete All Pending ({pending.length})
            </button>
          </div>
        )}
      </div>
      {pending.length === 0 ? (
        <p className="text-sm text-slate-500">Approval queue is empty.</p>
      ) : (
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-wrap gap-2 items-center shadow-sm">
            <input
              value={pendingSearch}
              onChange={(e) => setPendingSearch(e.target.value)}
              placeholder="Search pending ID, title, area, city..."
              className="flex-1 min-w-[180px] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs"
            />
            <select
              value={pendingCatFilter}
              onChange={(e) => setPendingCatFilter(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Types</option>
              <option value="flat">🏢 Flats</option>
              <option value="pg">🛏️ PGs</option>
            </select>
            <select
              value={pendingCityFilter}
              onChange={(e) => setPendingCityFilter(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Cities</option>
              {pendingCities.map(([city, cnt]) => (
                <option key={city} value={city}>{city} ({cnt})</option>
              ))}
            </select>
            <select
              value={pendingRiskFilter}
              onChange={(e) => setPendingRiskFilter(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="all">AI Risk: Any</option>
              <option value="high">High Risk</option>
              <option value="medium">Medium Risk</option>
              <option value="low">Low Risk</option>
            </select>
            {(pendingSearch || pendingCatFilter !== "all" || pendingCityFilter !== "all" || pendingRiskFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setPendingSearch("");
                  setPendingCatFilter("all");
                  setPendingCityFilter("all");
                  setPendingRiskFilter("all");
                }}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Reset
              </button>
            )}
          </div>

          {filteredPending.length === 0 ? (
            <p className="text-sm text-slate-500">No pending listings match these filters.</p>
          ) : (
        <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-3 w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all pending listings on this page"
                    checked={pagedPending.length > 0 && pagedPending.every((l) => selectedPendingIds.includes(l.id))}
                    onChange={(e) => {
                      const pageIds = pagedPending.map((l) => l.id);
                      setSelectedPendingIds((prev) =>
                        e.target.checked
                          ? Array.from(new Set([...prev, ...pageIds]))
                          : prev.filter((id) => !pageIds.includes(id))
                      );
                    }}
                    className="accent-teal-600"
                  />
                </th>
                <th className="py-3 px-3">ID &amp; Listing</th>
                <th className="py-3 px-3">Area &amp; Type</th>
                <th className="py-3 px-3">Rent / Deposit</th>
                <th className="py-3 px-3">AI Risk</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedPending.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top">
                  <td className="py-3 px-3">
                    <input
                      type="checkbox"
                      aria-label={`Select listing #${l.id}`}
                      checked={selectedPendingIds.includes(l.id)}
                      onChange={(e) =>
                        setSelectedPendingIds((prev) =>
                          e.target.checked ? [...prev, l.id] : prev.filter((id) => id !== l.id)
                        )
                      }
                      className="accent-teal-600 mt-0.5"
                    />
                  </td>
                  <td className="py-3 px-3 min-w-[200px]">
                    <div className="font-bold text-slate-900 dark:text-white">#{l.id} {l.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {l.vacancies ?? 1} {(l.vacancies ?? 1) === 1 ? "Vacancy" : "Vacancies"} &bull; {l.is_broker ? "Broker" : "No Broker"}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-semibold">#{l.area_name || l.channel_slug}</div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {l.listing_category === "pg" ? "🛏️ PG" : roomLabel(l.room_type)} &bull; {genderLabel(l.gender_pref)}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-bold">{fmtListingRent(l.rent, l.listing_category)}</div>
                    <div className="text-slate-500 dark:text-slate-400">Dep: {fmtListingDeposit(l.deposit, l.listing_category)}</div>
                  </td>
                  <td className="py-3 px-3 min-w-[150px]">
                    <AiRiskBadge
                      level={l.ai_risk_level}
                      reasons={l.ai_risk_reasons}
                      busy={aiCheckKey === `room:${l.id}`}
                      onRerun={() => rerunAiCheck("room", l.id)}
                    />
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex flex-wrap gap-1.5 justify-end">
                      <button
                        type="button"
                        onClick={() => setDetailModal({ kind: "listing", data: l })}
                        className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-teal-300 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition"
                      >
                        View Details
                      </button>
                      <button onClick={() => approve(l.id)} className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-green-600 text-white hover:bg-green-700 transition">
                        ✓ Approve &amp; Post TG
                      </button>
                      <button onClick={() => reject(l.id)} className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 transition">
                        Reject
                      </button>
                      <button onClick={() => deleteListingAdmin(l)} className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition">
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          )}
          <PaginationBar
            page={Math.min(pendingPage, pendingTotalPages)}
            totalPages={pendingTotalPages}
            totalItems={filteredPending.length}
            pageSize={ADMIN_PAGE_SIZE}
            onPageChange={setPendingPage}
            label="pending listings"
            scrollToTop={false}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 mt-8 mb-1">
        <div>
          <h2 className="text-lg font-bold">All Other Flat &amp; PG Listings ({allListings.length})</h2>
          <p className="text-xs text-slate-500">Published, filled, or rejected listings — inspect or delete any listing permanently.</p>
        </div>
        {allListings.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-xs">
            {selectedOtherIds.length > 0 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => bulkDeleteListings(selectedOtherIds, "selected listing(s)", "other")}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50 transition"
              >
                🗑️ Delete Selected ({selectedOtherIds.length})
              </button>
            )}
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => bulkDeleteListings(allListings.map((l) => l.id), "listing(s) (ALL)", "other")}
              className="px-3 py-1.5 rounded-lg border border-red-400 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 transition"
            >
              🗑️ Delete All ({allListings.length})
            </button>
          </div>
        )}
      </div>
      {allListings.length === 0 ? (
        <p className="text-sm text-slate-500">No published or archived listings yet.</p>
      ) : (
        <div className="space-y-3 mt-2">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-wrap gap-2 items-center shadow-sm">
            <input
              value={otherSearch}
              onChange={(e) => setOtherSearch(e.target.value)}
              placeholder="Search ID, title, society, area, city..."
              className="flex-1 min-w-[180px] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs"
            />
            <select
              value={otherStatusFilter}
              onChange={(e) => setOtherStatusFilter(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="published">Published</option>
              <option value="filled">Filled</option>
              <option value="rejected">Rejected</option>
            </select>
            <select
              value={otherCatFilter}
              onChange={(e) => setOtherCatFilter(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="all">Flats &amp; PGs</option>
              <option value="flat">🏢 Flats Only</option>
              <option value="pg">🛏️ PGs Only</option>
            </select>
            <select
              value={otherCityFilter}
              onChange={(e) => setOtherCityFilter(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Cities ({allListings.length})</option>
              {otherCities.map(([city, cnt]) => (
                <option key={city} value={city}>{city} ({cnt})</option>
              ))}
            </select>
            <select
              value={otherRoomFilter}
              onChange={(e) => setOtherRoomFilter(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="all">Any Room</option>
              <option value="private">Private</option>
              <option value="master">Master</option>
              <option value="shared">Shared</option>
              <option value="full_flat">Full Flat</option>
            </select>
            <select
              value={otherGenderFilter}
              onChange={(e) => setOtherGenderFilter(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="all">Any Gender</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="any">Open to Any</option>
            </select>
            <select
              value={otherFurnFilter}
              onChange={(e) => setOtherFurnFilter(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="all">Any Furnishing</option>
              <option value="fully_furnished">Fully Furnished</option>
              <option value="semi_furnished">Semi-Furnished</option>
              <option value="unfurnished">Unfurnished</option>
            </select>
            <select
              value={otherSort}
              onChange={(e) => setOtherSort(e.target.value as "newest" | "rent_asc" | "rent_desc" | "vacancies_desc")}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="newest">Sort: Newest</option>
              <option value="rent_asc">Rent: Low → High</option>
              <option value="rent_desc">Rent: High → Low</option>
              <option value="vacancies_desc">Most Vacancies</option>
            </select>
            {(otherSearch || otherStatusFilter !== "all" || otherCatFilter !== "all" || otherCityFilter !== "all" || otherRoomFilter !== "all" || otherGenderFilter !== "all" || otherFurnFilter !== "all" || otherSort !== "newest") && (
              <button
                type="button"
                onClick={() => {
                  setOtherSearch("");
                  setOtherStatusFilter("all");
                  setOtherCatFilter("all");
                  setOtherCityFilter("all");
                  setOtherRoomFilter("all");
                  setOtherGenderFilter("all");
                  setOtherFurnFilter("all");
                  setOtherSort("newest");
                }}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Reset
              </button>
            )}
          </div>

          {filteredOther.length === 0 ? (
            <p className="text-sm text-slate-500">No listings match these filters.</p>
          ) : (
        <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-3 w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all listings on this page"
                    checked={pagedOther.length > 0 && pagedOther.every((l) => selectedOtherIds.includes(l.id))}
                    onChange={(e) => {
                      const pageIds = pagedOther.map((l) => l.id);
                      setSelectedOtherIds((prev) =>
                        e.target.checked
                          ? Array.from(new Set([...prev, ...pageIds]))
                          : prev.filter((id) => !pageIds.includes(id))
                      );
                    }}
                    className="accent-teal-600"
                  />
                </th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">ID &amp; Title</th>
                <th className="py-3 px-3">Area &amp; Details</th>
                <th className="py-3 px-3">Rent</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedOther.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-3">
                    <input
                      type="checkbox"
                      aria-label={`Select listing #${l.id}`}
                      checked={selectedOtherIds.includes(l.id)}
                      onChange={(e) =>
                        setSelectedOtherIds((prev) =>
                          e.target.checked ? [...prev, l.id] : prev.filter((id) => id !== l.id)
                        )
                      }
                      className="accent-teal-600"
                    />
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="uppercase font-bold px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800">
                      {l.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-bold text-slate-900 dark:text-white min-w-[200px]">
                    #{l.id} {l.title}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                    <div className="font-semibold">#{l.area_name || l.channel_slug} • {l.city}</div>
                    <div className="text-[11px] text-slate-500">
                      {roomLabel(l.room_type)} • {genderLabel(l.gender_pref)} • {furnishLabel(l.furnishing)} • {l.vacancies ?? 1} vac
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap font-bold">
                    {fmtListingRent(l.rent, l.listing_category)}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex gap-1.5 justify-end">
                      <button
                        type="button"
                        onClick={() => setDetailModal({ kind: "listing", data: l })}
                        className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-teal-300 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition"
                      >
                        View Details
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteListingAdmin(l)}
                        className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          )}
          <PaginationBar
            page={Math.min(otherPage, otherTotalPages)}
            totalPages={otherTotalPages}
            totalItems={filteredOther.length}
            pageSize={ADMIN_PAGE_SIZE}
            onPageChange={setOtherPage}
            label="listings"
            scrollToTop={false}
          />
        </div>
      )}

      <h2 className="text-lg font-bold mt-8 mb-1">Contact &amp; Address Requests ({contactRequests.length})</h2>
      <p className="text-xs text-slate-500 mb-3">All seeker requests for owner phone numbers and exact addresses.</p>
      {contactRequests.length === 0 ? (
        <p className="text-sm text-slate-500">No contact requests yet.</p>
      ) : (
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-wrap gap-2 items-center shadow-sm">
            <input
              value={reqSearch}
              onChange={(e) => setReqSearch(e.target.value)}
              placeholder="Search listing, requester name, email..."
              className="flex-1 min-w-[180px] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs"
            />
            <select
              value={reqStatusFilter}
              onChange={(e) => setReqStatusFilter(e.target.value)}
              className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="declined">Declined</option>
            </select>
          </div>
          {filteredRequests.length === 0 ? (
            <p className="text-sm text-slate-500">No contact requests match these filters.</p>
          ) : (
        <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Listing</th>
                <th className="py-3 px-3">Requested By</th>
                <th className="py-3 px-3">Intro</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedRequests.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top">
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className={`uppercase font-bold px-2 py-0.5 rounded-full text-[10px] ${r.status === "approved" ? "bg-green-100 text-green-800 dark:bg-green-950/70 dark:text-green-300" : r.status === "declined" ? "bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"}`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 min-w-[160px]">
                    <div className="font-bold">#{r.listing_id}</div>
                    <div className="text-slate-600 dark:text-slate-300 line-clamp-1">{r.listings?.title || "—"}</div>
                  </td>
                  <td className="py-3 px-3 min-w-[150px]">
                    <div className="font-semibold">{r.profiles?.full_name || "Member"}</div>
                    <div className="text-slate-500 dark:text-slate-400 truncate max-w-[180px]">{r.profiles?.email || r.requester_id}</div>
                  </td>
                  <td className="py-3 px-3 max-w-[200px] truncate text-slate-600 dark:text-slate-400">
                    &ldquo;{r.intro_message}&rdquo;
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex flex-wrap gap-1.5 justify-end">
                      <button
                        type="button"
                        onClick={() => setDetailModal({ kind: "request", data: r })}
                        className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-teal-300 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition"
                      >
                        View Details
                      </button>
                      {r.status === "pending" && (
                        <>
                          <button onClick={() => decideRequest(r.id, "approved")} className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-green-600 text-white hover:bg-green-700 transition">
                            Approve &amp; Share
                          </button>
                          <button onClick={() => decideRequest(r.id, "declined")} className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 transition">
                            Decline
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteContactRequestAdmin(r.id)}
                        className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          )}
          <PaginationBar
            page={Math.min(reqPage, reqTotalPages)}
            totalPages={reqTotalPages}
            totalItems={filteredRequests.length}
            pageSize={ADMIN_PAGE_SIZE}
            onPageChange={setReqPage}
            label="contact requests"
            scrollToTop={false}
          />
        </div>
      )}

      {/* Users Management */}
      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h2 className="text-lg font-bold">Users ({usersList.length})</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            View registered users, toggle verified badge, or disable/enable accounts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 items-center w-full sm:w-auto">
          <input
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search by name or email..."
            className="border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs flex-1 sm:w-52"
          />
          <select
            value={userRoleFilter}
            onChange={(e) => setUserRoleFilter(e.target.value)}
            className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Roles</option>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
          <select
            value={userVerifiedFilter}
            onChange={(e) => setUserVerifiedFilter(e.target.value)}
            className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
          >
            <option value="all">Verified: Any</option>
            <option value="verified">Verified</option>
            <option value="unverified">Unverified</option>
          </select>
          <select
            value={userStatusFilter}
            onChange={(e) => setUserStatusFilter(e.target.value)}
            className="border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs"
          >
            <option value="all">Status: Any</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>
      </div>
      {usersList.length === 0 ? (
        <p className="text-sm text-slate-500">No users found.</p>
      ) : filteredUsers.length === 0 ? (
        <p className="text-sm text-slate-500">No users match these filters.</p>
      ) : (
        <div className="space-y-3">
        <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-3">User</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Verified</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Joined</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedUsers.map((u) => {
                  const isSelf = user?.id === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3 min-w-[180px]">
                        <div className="font-bold text-slate-900 dark:text-white">{u.full_name}</div>
                        <div className="text-slate-500 dark:text-slate-400">{u.email}</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${u.role === "admin" ? "bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300" : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {u.verified ? (
                          <VerifiedBadge />
                        ) : (
                          <span className="text-slate-400">Unverified</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${u.is_banned ? "bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"}`}>
                          {u.is_banned ? "Disabled" : "Active"}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-500 dark:text-slate-400">
                        {new Date(u.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1.5 justify-end">
                          <button
                            type="button"
                            onClick={() => setDetailModal({ kind: "user", data: u })}
                            className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-teal-300 dark:border-teal-800 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 transition"
                          >
                            View Details
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleUserVerified(u)}
                            className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                          >
                            {u.verified ? "Unverify" : "Verify"}
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => toggleUserBanned(u)}
                            className={`text-xs font-semibold px-2.5 py-1 rounded-lg text-white transition disabled:opacity-40 ${
                              u.is_banned
                                ? "bg-emerald-600 hover:bg-emerald-700"
                                : "bg-red-600 hover:bg-red-700"
                            }`}
                          >
                            {u.is_banned ? "Enable User" : "Disable User"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={Math.min(userPage, userTotalPages)}
          totalPages={userTotalPages}
          totalItems={filteredUsers.length}
          pageSize={ADMIN_PAGE_SIZE}
          onPageChange={setUserPage}
          label="users"
          scrollToTop={false}
        />
        </div>
      )}
      </>
      )}

      {/* Admin View Details Modal (portaled to document.body so it always centers in the viewport) */}
      {detailModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDetailModal(null);
            }}
          >
            <div className="w-full max-w-2xl max-h-[85dvh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-xs">
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 sm:px-5 sm:py-3.5">
              <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white min-w-0 break-words leading-snug">
                {detailModal.kind === "listing"
                  ? `Listing #${detailModal.data.id} — ${detailModal.data.title}`
                  : detailModal.kind === "service"
                    ? `Service — ${detailModal.data.business_name}`
                    : detailModal.kind === "report"
                      ? `Service Report`
                      : detailModal.kind === "request"
                        ? `Contact Request #${detailModal.data.id}`
                        : `User — ${detailModal.data.full_name}`}
              </h3>
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                aria-label="Close details"
                className="w-8 h-8 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ×
              </button>
            </div>

            <div className="overflow-y-auto p-4 sm:p-5 space-y-4 break-words">

            {detailModal.kind === "listing" && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold uppercase">{detailModal.data.status}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{roomLabel(detailModal.data.room_type)}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{genderLabel(detailModal.data.gender_pref)}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{furnishLabel(detailModal.data.furnishing)}</span>
                  <span className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-semibold">
                    {fmtListingRent(detailModal.data.rent, detailModal.data.listing_category)} (Dep: {fmtListingDeposit(detailModal.data.deposit, detailModal.data.listing_category)})
                  </span>
                  {detailModal.data.available_from && (
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">From: {detailModal.data.available_from}</span>
                  )}
                </div>
                <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">{detailModal.data.description}</p>
                {detailModal.data.listing_photos && detailModal.data.listing_photos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {detailModal.data.listing_photos.map((photo) => (
                      <a key={photo.id} href={photo.public_url} target="_blank" rel="noreferrer">
                        <img src={photo.public_url} alt={detailModal.data.title} className="w-24 h-20 object-cover rounded-lg border border-slate-200 dark:border-slate-700" />
                      </a>
                    ))}
                  </div>
                )}
                <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3 space-y-1">
                  <div><strong>Full Address:</strong> {formatFullAddress(detailModal.data)}</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {detailModal.data.phone && <span><strong>Phone:</strong> {detailModal.data.phone}</span>}
                    {detailModal.data.whatsapp && <span><strong>WhatsApp:</strong> {detailModal.data.whatsapp}</span>}
                    {detailModal.data.email && !detailModal.data.email.toLowerCase().endsWith("@punesettle.local") && !detailModal.data.email.toLowerCase().endsWith("@indiasettle.local") && (
                      <span><strong>Email:</strong> {detailModal.data.email}</span>
                    )}
                  </div>
                </div>
                <AiRiskBadge
                  level={detailModal.data.ai_risk_level}
                  reasons={detailModal.data.ai_risk_reasons}
                  busy={aiCheckKey === `room:${detailModal.data.id}`}
                  onRerun={() => rerunAiCheck("room", detailModal.data.id)}
                />
                <div className="pt-1">
                  <Link href={`/listings/${detailModal.data.id}`} className="font-semibold text-teal-700 dark:text-teal-400 hover:underline">
                    Open public listing page →
                  </Link>
                </div>
              </div>
            )}

            {detailModal.kind === "service" && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5 items-center">
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold uppercase">{detailModal.data.status}</span>
                  <span className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 font-semibold">
                    {getServiceCategory(detailModal.data.category).icon} {getServiceCategory(detailModal.data.category).label}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{serviceModeLabel(detailModal.data.service_mode)}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold">
                    {formatServicePrice(detailModal.data.starting_price, detailModal.data.pricing_unit)}
                  </span>
                  {detailModal.data.is_verified && <VerifiedBadge />}
                </div>
                <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">{detailModal.data.description}</p>
                <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3 space-y-1">
                  <div><strong>Areas Served:</strong> {(detailModal.data.areas_served || []).map(areaSlugToName).join(", ") || detailModal.data.city}</div>
                  {detailModal.data.address_line1 && <div><strong>Address:</strong> {detailModal.data.address_line1}</div>}
                  {detailModal.data.timings && <div><strong>Timings:</strong> {detailModal.data.timings}</div>}
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {detailModal.data.phone && <span><strong>Phone:</strong> {detailModal.data.phone}</span>}
                    {detailModal.data.whatsapp && <span><strong>WhatsApp:</strong> {detailModal.data.whatsapp}</span>}
                    {detailModal.data.email && !detailModal.data.email.toLowerCase().endsWith("@punesettle.local") && !detailModal.data.email.toLowerCase().endsWith("@indiasettle.local") && (
                      <span className="break-all"><strong>Email:</strong> {detailModal.data.email}</span>
                    )}
                    <span><strong>Privacy:</strong> {detailModal.data.hide_contact ? "Hidden until approved" : "Public shop"}</span>
                  </div>
                  {detailModal.data.source_ref && (
                    <div>
                      <strong>Source:</strong>{" "}
                      <a href={detailModal.data.source_ref} target="_blank" rel="noreferrer" className="text-teal-700 dark:text-teal-400 underline break-all">
                        {detailModal.data.source_ref}
                      </a>
                    </div>
                  )}
                </div>
                <AiRiskBadge
                  level={detailModal.data.ai_risk_level}
                  reasons={detailModal.data.ai_risk_reasons}
                  busy={aiCheckKey === `service:${detailModal.data.id}`}
                  onRerun={() => rerunAiCheck("service", detailModal.data.id)}
                />
                <div className="pt-1">
                  <Link href={`/services/${detailModal.data.id}`} className="font-semibold text-teal-700 dark:text-teal-400 hover:underline">
                    Open public service page →
                  </Link>
                </div>
              </div>
            )}

            {detailModal.kind === "report" && (
              <div className="space-y-2">
                <div><strong>Service:</strong> {detailModal.data.service_providers?.business_name || detailModal.data.service_id}</div>
                <div className="text-red-700 dark:text-red-300 font-semibold"><strong>Reason:</strong> {detailModal.data.reason}</div>
                <div><strong>Reported By:</strong> {detailModal.data.profiles?.full_name || "Member"} ({detailModal.data.profiles?.email || detailModal.data.reporter_id})</div>
                <div><strong>Date:</strong> {new Date(detailModal.data.created_at).toLocaleString()}</div>
              </div>
            )}

            {detailModal.kind === "request" && (
              <div className="space-y-2.5">
                <div><strong>Listing:</strong> #{detailModal.data.listing_id} {detailModal.data.listings?.title || ""}</div>
                <div><strong>Status:</strong> <span className="uppercase font-bold">{detailModal.data.status}</span></div>
                <div><strong>Requested By:</strong> {detailModal.data.profiles?.full_name || "Member"} ({detailModal.data.profiles?.email || detailModal.data.requester_id})</div>
                <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3">
                  <strong>Intro Message:</strong> &ldquo;{detailModal.data.intro_message}&rdquo;
                </div>
                {detailModal.data.listings && (
                  <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3 space-y-1">
                    <div><strong>Address:</strong> {formatFullAddress(detailModal.data.listings)}</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {detailModal.data.listings.phone && <span><strong>Phone:</strong> {detailModal.data.listings.phone}</span>}
                      {detailModal.data.listings.whatsapp && <span><strong>WhatsApp:</strong> {detailModal.data.listings.whatsapp}</span>}
                      {detailModal.data.listings.email && !detailModal.data.listings.email.toLowerCase().endsWith("@punesettle.local") && !detailModal.data.listings.email.toLowerCase().endsWith("@indiasettle.local") && (
                        <span><strong>Email:</strong> {detailModal.data.listings.email}</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {detailModal.kind === "user" && (
              <div className="space-y-2">
                <div><strong>Name:</strong> {detailModal.data.full_name}</div>
                <div className="break-all"><strong>Email:</strong> {detailModal.data.email}</div>
                <div className="break-all"><strong>User ID:</strong> <code>{detailModal.data.id}</code></div>
                <div><strong>Role:</strong> {detailModal.data.role}</div>
                <div><strong>Verified:</strong> {detailModal.data.verified ? "Yes" : "No"}</div>
                <div><strong>Account Status:</strong> {detailModal.data.is_banned ? "Disabled" : "Active"}</div>
                <div><strong>Joined:</strong> {new Date(detailModal.data.created_at).toLocaleString()}</div>
              </div>
            )}
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 sm:px-5 flex justify-end bg-slate-50 dark:bg-slate-900/90">
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white font-semibold text-xs hover:opacity-90 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}
    </>
  );
}
