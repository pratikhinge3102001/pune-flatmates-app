"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AppShell";
import { JobPostForm } from "@/components/JobPostForm";
import { ServicePostForm } from "@/components/ServicePostForm";
import {
  CHANNELS,
  PG_MEAL_OPTIONS,
  PG_OCCUPANT_OPTIONS,
  PG_RULES_LIST,
  PG_SERVICES_LIST,
  PG_SHARING_OPTIONS,
} from "@/lib/constants";
import { resolveChannelSlug } from "@/lib/format";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Listing, ListingCategory, ListingPhoto, PgRoomOption } from "@/lib/types";

const MAX_PHOTOS = 5;

async function compressImageToJpeg(file: File, maxWidth = 1200, quality = 0.78): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const width = Math.round(img.width * scale);
      const height = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas not supported"));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Failed to compress image"));
        },
        "image/jpeg",
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Could not read image: ${file.name}`));
    };
    img.src = objectUrl;
  });
}

function PublishForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editIdParam = searchParams.get("edit");
  const editId = editIdParam ? Number(editIdParam) : null;
  const editServiceId = searchParams.get("editService");
  const typeParam = searchParams.get("type");
  const [postKind, setPostKind] = useState<"room_pg" | "service" | "job">(
    typeParam === "job"
      ? "job"
      : typeParam === "service" || editServiceId
        ? "service"
        : "room_pg"
  );

  const { user, isBanned, authReady } = useAuth();
  const [loadingListing, setLoadingListing] = useState(Boolean(editId));
  const [form, setForm] = useState({
    title: "",
    listing_category: "flat" as ListingCategory,
    area_name: "",
    channel_slug: "wakad",
    room_type: "private",
    gender_pref: "any",
    furnishing: "semi_furnished",
    rent: 14000,
    deposit: 28000,
    vacancies: 1,
    available_from: new Date().toISOString().split("T")[0],
    pg_sharing: "double",
    pg_occupant: "any",
    pg_food_included: true,
    pg_meals: ["breakfast", "dinner"] as string[],
    pg_services: ["wifi", "housekeeping", "geyser"] as string[],
    pg_rules: ["no_smoking"] as string[],
    pg_gate_closing: "No Curfew",
    pg_room_options: [{ sharing: "double", rent: 9000, deposit: 15000 }] as PgRoomOption[],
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
  const [existingPhotos, setExistingPhotos] = useState<ListingPhoto[]>([]);
  const [removedPhotos, setRemovedPhotos] = useState<ListingPhoto[]>([]);
  const [photos, setPhotos] = useState<{ file: File; preview: string }[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [showAiPaste, setShowAiPaste] = useState(false);
  const [aiRawText, setAiRawText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState("");
  const [polishBusy, setPolishBusy] = useState(false);

  async function handlePolishWithAi() {
    if (!user) return;
    setErr("");
    setAiNotice("");
    setPolishBusy(true);
    try {
      const res = await fetch("/api/ai/polish-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "room",
          title: form.title,
          description: form.description,
          area: form.area_name || "Pune",
          category: form.listing_category,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || "Could not polish text with AI.");
      } else {
        setForm((prev) => ({
          ...prev,
          title: json.title || prev.title,
          description: json.description || prev.description,
        }));
        setAiNotice("Polished title & description with AI! Review before submitting.");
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
        body: JSON.stringify({
          rawText: aiRawText,
          targetType: form.listing_category,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || "AI auto-fill failed — please fill the form manually.");
      } else if (json.data) {
        const d = json.data;
        setForm((prev) => ({
          ...prev,
          listing_category: d.listing_category === "pg" ? "pg" : "flat",
          title: d.title || prev.title,
          area_name: d.area_name || prev.area_name,
          room_type: d.room_type || prev.room_type,
          gender_pref: d.gender_pref || prev.gender_pref,
          furnishing: d.furnishing || prev.furnishing,
          rent: Number(d.rent) || prev.rent,
          deposit: Number(d.deposit) || prev.deposit,
          vacancies: Number(d.vacancies) || prev.vacancies,
          is_broker: typeof d.is_broker === "boolean" ? d.is_broker : prev.is_broker,
          pg_sharing: d.pg_sharing || prev.pg_sharing,
          pg_food_included: typeof d.pg_food_included === "boolean" ? d.pg_food_included : prev.pg_food_included,
          pg_room_options:
            d.listing_category === "pg"
              ? [{ sharing: d.pg_sharing || "double", rent: Number(d.rent) || 9000, deposit: Number(d.deposit) || 15000 }]
              : prev.pg_room_options,
          address_line1: d.address_line1 || prev.address_line1,
          landmark: d.landmark || prev.landmark,
          pincode: d.pincode || prev.pincode,
          city: d.city || prev.city,
          phone: d.phone || prev.phone,
          whatsapp: d.whatsapp || prev.whatsapp,
          description: d.description || prev.description,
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

  useEffect(() => {
    return () => {
      photos.forEach((p) => URL.revokeObjectURL(p.preview));
    };
  }, [photos]);

  useEffect(() => {
    if (!authReady) return;
    if (!user || !editId || !isSupabaseConfigured()) {
      setLoadingListing(false);
      return;
    }
    const supabase = createClient();
    supabase
      .from("listings")
      .select("*, listing_photos(*)")
      .eq("id", editId)
      .eq("owner_id", user.id)
      .maybeSingle()
      .then(({ data: existing, error }) => {
        if (error || !existing) {
          setErr("Listing not found or you do not have permission to edit it.");
          setLoadingListing(false);
          return;
        }
        const row = existing as Listing;
        setForm({
          title: row.title,
          listing_category: row.listing_category || "flat",
          area_name:
            row.area_name ||
            CHANNELS.find((c) => c.slug === row.channel_slug)?.name ||
            row.channel_slug,
          channel_slug: row.channel_slug,
          room_type: row.room_type,
          gender_pref: row.gender_pref,
          furnishing: row.furnishing,
          rent: row.rent,
          deposit: row.deposit,
          vacancies: row.vacancies ?? 1,
          available_from: row.available_from || new Date().toISOString().split("T")[0],
          pg_sharing: row.pg_sharing || "double",
          pg_occupant: row.pg_occupant || "any",
          pg_food_included: Boolean(row.pg_food_included),
          pg_meals: row.pg_meals || [],
          pg_services: row.pg_services || [],
          pg_rules: row.pg_rules || [],
          pg_gate_closing: row.pg_gate_closing || "No Curfew",
          pg_room_options:
            row.pg_room_options && row.pg_room_options.length > 0
              ? row.pg_room_options
              : [{ sharing: row.pg_sharing || "double", rent: row.rent, deposit: row.deposit }],
          is_broker: row.is_broker,
          hide_contact: row.hide_contact,
          address_line1: row.address_line1,
          address_line2: row.address_line2 || "",
          landmark: row.landmark,
          pincode: row.pincode,
          city: row.city,
          state: row.state,
          country: row.country,
          phone: row.phone || "",
          whatsapp: row.whatsapp || "",
          email: row.email || "",
          description: row.description,
        });
        setExistingPhotos(row.listing_photos || []);
        setLoadingListing(false);
      });
  }, [authReady, user, editId]);

  const totalPhotosCount = existingPhotos.length + photos.length;

  function toggleArrayField(field: "pg_meals" | "pg_services" | "pg_rules", value: string) {
    setForm((prev) => {
      const current = prev[field];
      const next = current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value];
      return { ...prev, [field]: next };
    });
  }

  function addPgOption() {
    setForm((prev) => ({
      ...prev,
      pg_room_options: [...prev.pg_room_options, { sharing: "triple", rent: 7500, deposit: 12000 }],
    }));
  }

  function updatePgOption(index: number, patch: Partial<PgRoomOption>) {
    setForm((prev) => ({
      ...prev,
      pg_room_options: prev.pg_room_options.map((opt, idx) =>
        idx === index ? { ...opt, ...patch } : opt
      ),
    }));
  }

  function removePgOption(index: number) {
    setForm((prev) => ({
      ...prev,
      pg_room_options: prev.pg_room_options.filter((_, idx) => idx !== index),
    }));
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files || []);
    if (!selected.length) return;
    const remaining = MAX_PHOTOS - totalPhotosCount;
    const next = selected.slice(0, Math.max(0, remaining)).map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));
    setPhotos((prev) => [...prev, ...next]);
    e.target.value = "";
  }

  function removePhoto(index: number) {
    setPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== index);
    });
  }

  function removeExistingPhoto(photo: ListingPhoto) {
    setExistingPhotos((prev) => prev.filter((p) => p.id !== photo.id));
    setRemovedPhotos((prev) => [...prev, photo]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!isSupabaseConfigured()) {
      setErr("Configure Supabase in .env.local first.");
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setLoading(false);
      router.push(editId ? `/login?next=/publish?edit=${editId}` : "/login?next=/publish");
      return;
    }

    const isPg = form.listing_category === "pg";
    const areaName = form.area_name.trim() || "Pune";
    const sanitizedPgOptions = isPg
      ? form.pg_room_options.map((opt) => ({
          sharing: opt.sharing || "double",
          rent: Math.max(1000, Number(opt.rent) || 1000),
          deposit: Math.max(0, Number(opt.deposit) || 0),
        }))
      : [];
    const primaryPgOption =
      sanitizedPgOptions.length > 0
        ? [...sanitizedPgOptions].sort((a, b) => a.rent - b.rent)[0]
        : null;

    const payload = {
      ...form,
      area_name: areaName,
      channel_slug: resolveChannelSlug(areaName),
      room_type: isPg
        ? (primaryPgOption?.sharing === "single" ? "private" : "shared")
        : form.room_type,
      furnishing: isPg ? "fully_furnished" : form.furnishing,
      pg_sharing: isPg ? (primaryPgOption?.sharing || form.pg_sharing) : null,
      pg_occupant: isPg ? form.pg_occupant : null,
      pg_food_included: isPg ? form.pg_food_included : false,
      pg_meals: isPg && form.pg_food_included ? form.pg_meals : [],
      pg_services: isPg ? form.pg_services : [],
      pg_rules: isPg ? form.pg_rules : [],
      pg_gate_closing: isPg ? form.pg_gate_closing.trim() || null : null,
      pg_room_options: sanitizedPgOptions,
      address_line2: form.address_line2 || null,
      phone: form.phone || null,
      whatsapp: form.whatsapp || null,
      email: form.email || null,
      rent: isPg && primaryPgOption ? primaryPgOption.rent : Number(form.rent),
      deposit: isPg && primaryPgOption ? primaryPgOption.deposit : Number(form.deposit),
      vacancies: Math.max(1, Number(form.vacancies) || 1),
      status: "pending_review",
    };

    let listingId = editId;

    if (editId) {
      const { error: updateError } = await supabase
        .from("listings")
        .update(payload)
        .eq("id", editId)
        .eq("owner_id", user.id);

      if (updateError) {
        setLoading(false);
        setErr(updateError.message);
        return;
      }

      if (removedPhotos.length > 0) {
        const idsToDelete = removedPhotos.map((p) => p.id);
        const pathsToDelete = removedPhotos.map((p) => p.storage_path).filter(Boolean);
        await supabase.from("listing_photos").delete().in("id", idsToDelete);
        if (pathsToDelete.length > 0) {
          await supabase.storage.from("listing-photos").remove(pathsToDelete);
        }
      }
    } else {
      const { data: inserted, error } = await supabase
        .from("listings")
        .insert({
          ...payload,
          owner_id: user.id,
        })
        .select("id")
        .single();

      if (error || !inserted) {
        setLoading(false);
        setErr(error?.message || "Failed to create listing.");
        return;
      }
      listingId = inserted.id;
    }

    if (photos.length > 0 && listingId) {
      const photoRows: { listing_id: number; storage_path: string; public_url: string; sort_order: number }[] = [];
      const baseOrder = existingPhotos.length;
      for (let i = 0; i < photos.length; i++) {
        try {
          const compressed = await compressImageToJpeg(photos[i].file);
          const storagePath = `${user.id}/${listingId}/${Date.now()}-${i}.jpg`;
          const { error: uploadError } = await supabase.storage
            .from("listing-photos")
            .upload(storagePath, compressed, { contentType: "image/jpeg", upsert: false });

          if (uploadError) {
            setLoading(false);
            setErr(`Listing saved (#${listingId}), but photo upload failed: ${uploadError.message}`);
            return;
          }

          const { data: urlData } = supabase.storage.from("listing-photos").getPublicUrl(storagePath);
          photoRows.push({
            listing_id: listingId,
            storage_path: storagePath,
            public_url: urlData.publicUrl,
            sort_order: baseOrder + i,
          });
        } catch (uploadErr) {
          setLoading(false);
          setErr(
            `Listing saved (#${listingId}), but photo processing failed: ${
              uploadErr instanceof Error ? uploadErr.message : "Unknown error"
            }`
          );
          return;
        }
      }

      const { error: photoDbError } = await supabase.from("listing_photos").insert(photoRows);
      if (photoDbError) {
        setLoading(false);
        setErr(`Photos uploaded, but saving photo links failed: ${photoDbError.message}`);
        return;
      }
    }

    // Fire non-blocking AI scam & privacy pre-moderation before Admin review
    if (listingId) {
      fetch("/api/ai/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "room", id: listingId }),
      }).catch(() => {});
    }

    setLoading(false);
    router.push("/my-listings");
  }

  async function handleDeleteListing() {
    if (!user || !editId) return;
    if (!window.confirm(`Permanently delete listing #${editId}? This cannot be undone.`)) return;
    setLoading(true);
    const supabase = createClient();
    const paths = existingPhotos.map((p) => p.storage_path).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from("listing-photos").remove(paths);
    }
    const { error } = await supabase
      .from("listings")
      .delete()
      .eq("id", editId)
      .eq("owner_id", user.id);
    setLoading(false);
    if (error) {
      setErr(error.message);
      return;
    }
    router.push("/my-listings");
  }

  if (!authReady || loadingListing) {
    return <p className="text-sm text-slate-500">Loading...</p>;
  }

  if (!user) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm max-w-md space-y-3">
        <h1 className="text-lg font-bold">Sign in to post a listing</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Please sign in first so your listing is linked to your account.
        </p>
        <Link
          href="/login?next=/publish"
          className="inline-block bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold px-4 py-2 rounded-xl"
        >
          Sign In / Sign Up
        </Link>
      </div>
    );
  }

  if (isBanned) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-2xl p-6 shadow-sm max-w-md space-y-2">
        <h1 className="text-lg font-bold text-red-700 dark:text-red-400">Account Disabled</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Your account has been disabled by an administrator and cannot post or edit listings.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 md:p-6 shadow-sm max-w-3xl">
        {/* Single Clean 4-Way Post Type Selector */}
        {!editId && !editServiceId && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-800/90 rounded-2xl mb-5 text-[11px] sm:text-sm font-bold">
            <button
              type="button"
              onClick={() => {
                setPostKind("room_pg");
                setForm((prev) => ({ ...prev, listing_category: "flat" }));
              }}
              className={`py-2 px-1.5 sm:py-2.5 sm:px-2 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-center ${
                postKind === "room_pg" && form.listing_category === "flat"
                  ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <span>🏢</span>
              <span>Flat / Room</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPostKind("room_pg");
                setForm((prev) => ({ ...prev, listing_category: "pg" }));
              }}
              className={`py-2 px-1.5 sm:py-2.5 sm:px-2 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-center ${
                postKind === "room_pg" && form.listing_category === "pg"
                  ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <span>🛏️</span>
              <span>PG / Hostel</span>
            </button>
            <button
              type="button"
              onClick={() => setPostKind("service")}
              className={`py-2 px-1.5 sm:py-2.5 sm:px-2 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-center ${
                postKind === "service"
                  ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <span>🛠️</span>
              <span>Local Service</span>
            </button>
            <button
              type="button"
              onClick={() => setPostKind("job")}
              className={`py-2 px-1.5 sm:py-2.5 sm:px-2 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-center ${
                postKind === "job"
                  ? "bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <span>💼</span>
              <span>Pune Job</span>
            </button>
          </div>
        )}

        {postKind === "job" ? (
          <div>
            <h1 className="text-lg font-bold mb-1">Post a Pune / PCMC Job</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Share a job opening or internship in Pune, PCMC, or Remote. Enters Pending Review before going live.
            </p>
            <JobPostForm />
          </div>
        ) : postKind === "service" ? (
          <div>
            <h1 className="text-lg font-bold mb-1">
              {editServiceId ? "Edit Local Service" : "List a Local Service"}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {editServiceId
                ? "Updating a live service resets its status to Pending Review so Admin can re-verify changes."
                : "Submit a hyperlocal service (maid, cook, plumber, electrician, salon, etc.). Enters Pending Review before going live."}
            </p>
            <ServicePostForm editServiceId={editServiceId} />
          </div>
        ) : (
        <>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h1 className="text-lg font-bold">
              {editId
                ? `Edit Listing #${editId}`
                : form.listing_category === "pg"
                  ? "Post a PG / Hostel"
                  : "Post a Flat / Room"}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {editId
                ? "Updating a listing resets its status to Pending Review so Admin can re-verify changes."
                : "Enters Pending Review. Once Admin approves, it posts to the web feed & Telegram (without exposing your phone or flat number)."}
            </p>
          </div>
        </div>

        {/* Collapsible AI Paste-to-Post Auto-Fill */}
        <div className="mb-4 rounded-xl border border-teal-200/80 dark:border-teal-900/70 bg-teal-50/40 dark:bg-teal-950/20 p-3 space-y-2">
          <button
            type="button"
            onClick={() => setShowAiPaste((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs font-bold text-teal-800 dark:text-teal-300"
          >
            <span>✨ Paste WhatsApp / Telegram text to auto-fill</span>
            <span>{showAiPaste ? "Hide ▴" : "Open ▾"}</span>
          </button>
          {showAiPaste && (
            <div className="space-y-2 pt-1">
              <textarea
                rows={3}
                value={aiRawText}
                onChange={(e) => setAiRawText(e.target.value)}
                placeholder="Paste a WhatsApp or Telegram room/PG message here (phone numbers are automatically stripped from the public description)..."
                className="w-full border rounded-lg px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={aiBusy || aiRawText.trim().length < 10}
                onClick={handleAiAutoFill}
                className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold disabled:opacity-50 transition"
              >
                {aiBusy ? "Extracting..." : "✨ Auto-Fill Form"}
              </button>
            </div>
          )}
          {aiNotice && (
            <p className="text-xs font-semibold text-teal-800 dark:text-teal-300">
              ✅ {aiNotice}
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-3 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">
              {form.listing_category === "pg" ? "PG / Hostel Name & Headline *" : "Title *"}
            </label>
            <input
              required
              minLength={5}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full border rounded-lg px-3 py-2"
              placeholder={
                form.listing_category === "pg"
                  ? "e.g., Greenwood Luxury PG — Near Wakad Chowk (Meals & Wi-Fi Included)"
                  : "Master Bedroom in 3BHK — Near Balewadi High St"
              }
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Locality / Area *</label>
            <input
              required
              value={form.area_name}
              onChange={(e) => setForm({ ...form, area_name: e.target.value })}
              className="w-full border rounded-lg px-3 py-2"
              placeholder="e.g., Wakad, Koregaon Park, Bavdhan"
            />
          </div>
          {form.listing_category === "flat" ? (
            <div>
              <label className="block text-xs font-semibold mb-1">Room Type</label>
              <select value={form.room_type} onChange={(e) => setForm({ ...form, room_type: e.target.value })} className="w-full border rounded-lg px-3 py-2">
                <option value="private">Private Room</option>
                <option value="master">Master Bedroom</option>
                <option value="shared">Shared Room</option>
                <option value="full_flat">Full Flat</option>
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold mb-1">Suitable For</label>
              <select value={form.pg_occupant} onChange={(e) => setForm({ ...form, pg_occupant: e.target.value })} className="w-full border rounded-lg px-3 py-2">
                {PG_OCCUPANT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>{opt.label}</option>
                ))}
              </select>
            </div>
          )}
          {form.listing_category === "flat" ? (
            <>
              <div>
                <label className="block text-xs font-semibold mb-1">Rent (₹/mo) *</label>
                <input type="number" required min={1000} value={form.rent} onChange={(e) => setForm({ ...form, rent: Number(e.target.value) })} className="w-full border rounded-lg px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Deposit (₹)</label>
                <input type="number" min={0} value={form.deposit} onChange={(e) => setForm({ ...form, deposit: Number(e.target.value) })} className="w-full border rounded-lg px-3 py-2" />
              </div>
            </>
          ) : (
            <div className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-xs font-bold">Sharing, Rent &amp; Deposit Combinations *</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Add all available sharing plans (e.g., Single, Double, Triple) with their rent &amp; deposit.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={addPgOption}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-teal-600 text-white hover:bg-teal-700 transition"
                >
                  + Add Sharing Option
                </button>
              </div>
              <div className="space-y-2">
                {form.pg_room_options.map((opt, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold mb-1">Sharing Type</label>
                      <select
                        value={opt.sharing}
                        onChange={(e) => updatePgOption(idx, { sharing: e.target.value })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        {PG_SHARING_OPTIONS.map((s) => (
                          <option key={s.id} value={s.id}>{s.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold mb-1">Rent (₹/mo) *</label>
                      <input
                        type="number"
                        required
                        min={1000}
                        value={opt.rent}
                        onChange={(e) => updatePgOption(idx, { rent: Number(e.target.value) })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold mb-1">Deposit (₹) *</label>
                      <input
                        type="number"
                        required
                        min={0}
                        value={opt.deposit}
                        onChange={(e) => updatePgOption(idx, { deposit: Number(e.target.value) })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      {form.pg_room_options.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removePgOption(idx)}
                          className="text-xs font-semibold text-red-600 hover:underline px-2 py-1.5"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold mb-1">Vacancies *</label>
            <input type="number" required min={1} max={20} value={form.vacancies} onChange={(e) => setForm({ ...form, vacancies: Number(e.target.value) })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Available From *</label>
            <input type="date" required value={form.available_from} onChange={(e) => setForm({ ...form, available_from: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Gender Pref</label>
            <select value={form.gender_pref} onChange={(e) => setForm({ ...form, gender_pref: e.target.value })} className="w-full border rounded-lg px-3 py-2">
              <option value="any">Any Gender</option>
              <option value="male">Male Only</option>
              <option value="female">Female Only</option>
            </select>
          </div>
          {form.listing_category === "flat" && (
            <div>
              <label className="block text-xs font-semibold mb-1">Furnishing</label>
              <select value={form.furnishing} onChange={(e) => setForm({ ...form, furnishing: e.target.value })} className="w-full border rounded-lg px-3 py-2">
                <option value="fully_furnished">Fully Furnished</option>
                <option value="semi_furnished">Semi-Furnished</option>
                <option value="unfurnished">Unfurnished</option>
              </select>
            </div>
          )}

          {form.listing_category === "pg" && (
            <div className="sm:col-span-2 rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/50 dark:bg-teal-950/20 p-4 space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Gate Closing / Curfew Time</label>
                  <input
                    value={form.pg_gate_closing}
                    onChange={(e) => setForm({ ...form, pg_gate_closing: e.target.value })}
                    className="w-full border rounded-lg px-3 py-2 bg-white dark:bg-slate-900"
                    placeholder="e.g., No Curfew, 10:30 PM, 11:00 PM"
                  />
                </div>
                <div className="flex flex-col justify-center">
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.pg_food_included}
                      onChange={(e) => setForm({ ...form, pg_food_included: e.target.checked })}
                      className="accent-teal-600"
                    />
                    <span>🍽️ Food / Meals Included in Rent</span>
                  </label>
                  {form.pg_food_included && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {PG_MEAL_OPTIONS.map((meal) => {
                        const active = form.pg_meals.includes(meal.id);
                        return (
                          <button
                            key={meal.id}
                            type="button"
                            onClick={() => toggleArrayField("pg_meals", meal.id)}
                            className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                              active
                                ? "bg-teal-600 text-white border-teal-600"
                                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {meal.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">PG Services &amp; Amenities</label>
                <div className="flex flex-wrap gap-1.5">
                  {PG_SERVICES_LIST.map((srv) => {
                    const active = form.pg_services.includes(srv.id);
                    return (
                      <button
                        key={srv.id}
                        type="button"
                        onClick={() => toggleArrayField("pg_services", srv.id)}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 ${
                          active
                            ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                            : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        }`}
                      >
                        <span>{srv.icon}</span>
                        <span>{srv.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">PG House Rules</label>
                <div className="flex flex-wrap gap-1.5">
                  {PG_RULES_LIST.map((rule) => {
                    const active = form.pg_rules.includes(rule.id);
                    return (
                      <button
                        key={rule.id}
                        type="button"
                        onClick={() => toggleArrayField("pg_rules", rule.id)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                          active
                            ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100"
                            : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {rule.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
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
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-semibold">Description *</label>
              {user && (
                <button
                  type="button"
                  disabled={polishBusy || (!form.title.trim() && !form.description.trim())}
                  onClick={handlePolishWithAi}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 hover:bg-teal-100 disabled:opacity-50 transition"
                >
                  {polishBusy ? "Polishing..." : "🪄 Polish Title & Description with AI"}
                </button>
              )}
            </div>
            <textarea required minLength={10} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Room / Flat Photos (up to {MAX_PHOTOS}, auto-compressed)</label>
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={totalPhotosCount >= MAX_PHOTOS}
              onChange={handleFileChange}
              className="w-full border rounded-xl px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 dark:border-slate-700 file:mr-3 file:py-1 file:px-3 file:rounded-md file:border-0 file:bg-teal-600 file:text-white file:font-semibold"
            />
            {(existingPhotos.length > 0 || photos.length > 0) && (
              <div className="mt-2 grid grid-cols-3 sm:grid-cols-5 gap-2">
                {existingPhotos.map((p) => (
                  <div key={p.id} className="relative rounded-lg overflow-hidden border border-slate-200 aspect-square bg-slate-100">
                    <img src={p.public_url} alt="Listing photo" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removeExistingPhoto(p)}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white text-xs flex items-center justify-center"
                      aria-label="Remove existing photo"
                    >
                      ×
                    </button>
                  </div>
                ))}
                {photos.map((p, idx) => (
                  <div key={p.preview} className="relative rounded-lg overflow-hidden border border-slate-200 aspect-square bg-slate-100">
                    <img src={p.preview} alt={`Preview ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removePhoto(idx)}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white text-xs flex items-center justify-center"
                      aria-label="Remove photo"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <label className="sm:col-span-2 flex items-center gap-2 text-xs">
            <input type="checkbox" checked={form.is_broker} onChange={(e) => setForm({ ...form, is_broker: e.target.checked })} />
            Brokerage applicable
          </label>
          {form.listing_category === "flat" ? (
            <label className="sm:col-span-2 flex items-center gap-2 text-xs font-semibold text-teal-800 dark:text-teal-300">
              <input type="checkbox" checked={form.hide_contact} onChange={(e) => setForm({ ...form, hide_contact: e.target.checked })} />
              🔒 Keep my phone, WhatsApp &amp; exact flat number private until I approve seekers (Recommended)
            </label>
          ) : (
            <p className="sm:col-span-2 text-xs text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-xl px-3 py-2">
              ℹ️ For PG listings, phone, WhatsApp, email &amp; full address are shown directly to all logged-in users.
            </p>
          )}
          {err && <p className="sm:col-span-2 text-xs text-red-700 bg-red-50 p-2 rounded">{err}</p>}
          <div className="sm:col-span-2 pt-2 flex flex-wrap gap-2 items-center">
            <button disabled={loading} type="submit" className="bg-teal-600 hover:bg-teal-700 text-white font-semibold px-5 py-2.5 rounded-lg disabled:opacity-60">
              {loading ? "Saving..." : editId ? "Save & Resubmit for Approval" : "Submit for Admin Approval"}
            </button>
            {editId && (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleDeleteListing}
                  className="px-4 py-2.5 rounded-xl border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-sm font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 transition disabled:opacity-60"
                >
                  Delete Listing
                </button>
                <Link href="/my-listings" className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition">
                  Cancel
                </Link>
              </>
            )}
          </div>
        </form>
        </>
        )}
      </div>
  );
}

export default function PublishPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Loading...</p>}>
      <PublishForm />
    </Suspense>
  );
}
