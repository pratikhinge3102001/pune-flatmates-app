"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AppShell";
import { CHANNELS } from "@/lib/constants";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Listing, ListingPhoto } from "@/lib/types";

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

  const { user, isBanned, authReady } = useAuth();
  const [loadingListing, setLoadingListing] = useState(Boolean(editId));
  const [form, setForm] = useState({
    title: "",
    channel_slug: "wakad",
    room_type: "private",
    gender_pref: "any",
    furnishing: "semi_furnished",
    rent: 14000,
    deposit: 28000,
    vacancies: 1,
    available_from: new Date().toISOString().split("T")[0],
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
          channel_slug: row.channel_slug,
          room_type: row.room_type,
          gender_pref: row.gender_pref,
          furnishing: row.furnishing,
          rent: row.rent,
          deposit: row.deposit,
          vacancies: row.vacancies ?? 1,
          available_from: row.available_from || new Date().toISOString().split("T")[0],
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

    let listingId = editId;

    if (editId) {
      const { error: updateError } = await supabase
        .from("listings")
        .update({
          ...form,
          address_line2: form.address_line2 || null,
          phone: form.phone || null,
          whatsapp: form.whatsapp || null,
          email: form.email || null,
          rent: Number(form.rent),
          deposit: Number(form.deposit),
          vacancies: Math.max(1, Number(form.vacancies) || 1),
          status: "pending_review",
        })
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
          ...form,
          address_line2: form.address_line2 || null,
          phone: form.phone || null,
          whatsapp: form.whatsapp || null,
          email: form.email || null,
          owner_id: user.id,
          rent: Number(form.rent),
          deposit: Number(form.deposit),
          vacancies: Math.max(1, Number(form.vacancies) || 1),
          status: "pending_review",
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

    setLoading(false);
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
        <h1 className="text-lg font-bold mb-1">
          {editId ? `Edit Listing #${editId}` : "Post a Room / Flatmate"}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          {editId
            ? "Updating a listing resets its status to Pending Review so Admin can re-verify changes."
            : "Enters Pending Review. Once Admin approves, it posts to the web feed & Telegram (without exposing your phone or flat number)."}
        </p>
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
          <label className="sm:col-span-2 flex items-center gap-2 text-xs font-semibold text-teal-800">
            <input type="checkbox" checked={form.hide_contact} onChange={(e) => setForm({ ...form, hide_contact: e.target.checked })} />
            🔒 Keep my phone, WhatsApp &amp; exact flat number private until I approve seekers (Recommended)
          </label>
          {err && <p className="sm:col-span-2 text-xs text-red-700 bg-red-50 p-2 rounded">{err}</p>}
          <div className="sm:col-span-2 pt-2 flex gap-2">
            <button disabled={loading} type="submit" className="bg-teal-600 hover:bg-teal-700 text-white font-semibold px-5 py-2.5 rounded-lg disabled:opacity-60">
              {loading ? "Saving..." : editId ? "Save & Resubmit for Approval" : "Submit for Admin Approval"}
            </button>
            {editId && (
              <Link href="/my-listings" className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition">
                Cancel
              </Link>
            )}
          </div>
        </form>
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
