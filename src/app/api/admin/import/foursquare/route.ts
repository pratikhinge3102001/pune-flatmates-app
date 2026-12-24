import { NextResponse } from "next/server";
import { CHANNELS } from "@/lib/constants";
import { resolveChannelSlug } from "@/lib/format";
import { geocodeAddress, reverseGeocodeNominatim, sleepMs } from "@/lib/geocode";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

export const maxDuration = 60;

const FOURSQUARE_QUERY_MAP: Record<string, { categoryId: string; query: string }> = {
  maid_housekeeping: { categoryId: "maid_housekeeping", query: "maid housekeeping domestic help cleaning" },
  cook_home_chef: { categoryId: "cook_home_chef", query: "home cook chef cooking service" },
  tiffin_mess: { categoryId: "tiffin_mess", query: "tiffin mess dabba home food" },
  hospital_clinic: { categoryId: "hospital_clinic", query: "hospital clinic doctor" },
  pharmacy: { categoryId: "pharmacy", query: "pharmacy medical store" },
  bank_atm: { categoryId: "bank_atm", query: "bank ATM" },
  grocery_supermarket: { categoryId: "grocery_supermarket", query: "supermarket grocery store" },
  restaurant_cafe: { categoryId: "restaurant_cafe", query: "restaurant cafe" },
  bakery_dairy: { categoryId: "bakery_dairy", query: "bakery dairy sweets" },
  gym_fitness: { categoryId: "gym_fitness", query: "gym fitness center" },
  school_coaching: { categoryId: "school_coaching", query: "school coaching library" },
  hardware_electronics: { categoryId: "hardware_electronics", query: "hardware electronics store" },
  auto_bike_repair: { categoryId: "auto_bike_repair", query: "car bike repair service" },
  courier_print: { categoryId: "courier_print", query: "courier stationery xerox" },
  clothing_footwear: { categoryId: "clothing_footwear", query: "clothing footwear optical" },
  pet_care: { categoryId: "pet_care", query: "pet shop veterinary" },
  salon_barber: { categoryId: "salon_barber", query: "salon barber hair" },
  beauty_parlour: { categoryId: "beauty_parlour", query: "beauty parlour spa" },
  tailor: { categoryId: "tailor", query: "tailor boutique" },
  laundry_ironing: { categoryId: "laundry_ironing", query: "laundry dry cleaning" },
  carpenter: { categoryId: "carpenter", query: "carpenter furniture" },
  plumber: { categoryId: "plumber", query: "plumber hardware" },
  electrician: { categoryId: "electrician", query: "electrician electrical repair" },
  ac_appliance_repair: { categoryId: "ac_appliance_repair", query: "AC appliance repair" },
  shop: { categoryId: "other_service", query: "store shop" },
  all_places: { categoryId: "other_service", query: "shop service" },
  pg: { categoryId: "pg", query: "PG hostel paying guest coliving" },
};

interface FsqPlace {
  fsq_id?: string;
  fsq_place_id?: string;
  name?: string;
  tel?: string;
  email?: string;
  website?: string;
  hours?: { display?: string };
  location?: {
    address?: string;
    formatted_address?: string;
    locality?: string;
    neighborhood?: string[];
    postcode?: string;
    region?: string;
  };
  geocodes?: {
    main?: { latitude?: number; longitude?: number };
  };
  latitude?: number;
  longitude?: number;
}

function detectGenderFromName(name: string): "any" | "male" | "female" {
  const lower = name.toLowerCase();
  if (/\b(girls?|ladies|women|womens|female|mahila)\b/.test(lower)) return "female";
  if (/\b(boys?|gents?|mens?|male)\b/.test(lower)) return "male";
  return "any";
}

async function searchFoursquare(
  apiKey: string,
  params: URLSearchParams
): Promise<{ ok: boolean; status: number; results: FsqPlace[]; errorText?: string }> {
  // Try new Places API endpoint first (Bearer token), then fallback to v3 API (raw key)
  const attempts: { url: string; headers: Record<string, string> }[] = [
    {
      url: `https://places-api.foursquare.com/places/search?${params.toString()}`,
      headers: {
        Accept: "application/json",
        Authorization: apiKey.startsWith("Bearer ") ? apiKey : `Bearer ${apiKey}`,
        "X-Places-Api-Version": "2025-06-17",
      },
    },
    {
      url: `https://api.foursquare.com/v3/places/search?${params.toString()}`,
      headers: {
        Accept: "application/json",
        Authorization: apiKey.replace(/^Bearer\s+/i, ""),
      },
    },
  ];

  let lastStatus = 502;
  let lastErr = "Could not reach Foursquare Places API.";

  for (const attempt of attempts) {
    try {
      const res = await fetch(attempt.url, { headers: attempt.headers, cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { results?: FsqPlace[] };
        return { ok: true, status: res.status, results: json.results || [] };
      }
      lastStatus = res.status;
      lastErr = (await res.text()).slice(0, 180);
    } catch {
      // try next
    }
  }

  return { ok: false, status: lastStatus, results: [], errorText: lastErr };
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const apiKey = process.env.FOURSQUARE_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "FOURSQUARE_API_KEY is not configured. Get a free Places API key at https://foursquare.com/developers and add FOURSQUARE_API_KEY to Vercel & .env.local.",
      },
      { status: 400 }
    );
  }

  const body = await req.json();
  const locality = String(body?.locality || "").trim();
  const target = body?.target === "pg" ? "pg" : "service";
  const rawCat = String(body?.category || (target === "pg" ? "pg" : "hospital_clinic"))
    .trim()
    .toLowerCase();
  const customQuery = String(body?.custom_query || "").trim();
  const radiusMeters = Math.min(5000, Math.max(300, Number(body?.radius_meters) || 2500));
  const limit = Math.min(50, Math.max(1, Number(body?.limit) || 25));
  const reverseGeocode = Boolean(body?.reverse_geocode);

  const mapped = FOURSQUARE_QUERY_MAP[rawCat] || {
    categoryId: target === "pg" ? "pg" : "other_service",
    query: rawCat || "shop",
  };
  const searchQuery = customQuery || mapped.query;

  let lat = typeof body?.lat === "number" ? body.lat : Number(body?.lat);
  let lon = typeof body?.lon === "number" ? body.lon : Number(body?.lon);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    const ch = CHANNELS.find(
      (c) =>
        c.name.toLowerCase() === locality.toLowerCase() ||
        c.slug === locality.toLowerCase().replace(/\s+/g, "-") ||
        locality.toLowerCase().includes(c.name.toLowerCase())
    );
    if (ch) {
      lat = ch.lat;
      lon = ch.lng;
    } else if (locality.length >= 2) {
      const geo = await geocodeAddress(`${locality}, Pune, Maharashtra, India`);
      if (geo) {
        lat = geo.lat;
        lon = geo.lng;
      } else {
        return NextResponse.json({ error: `Could not locate "${locality}" in Pune/PCMC.` }, { status: 400 });
      }
    } else {
      return NextResponse.json({ error: "Please enter a Pune/PCMC locality name." }, { status: 400 });
    }
  }

  // Omit `fields` so Foursquare returns all free Pro fields (fsq_place_id, name, location, latitude, longitude, tel, email, website) without triggering Premium billing
  const params = new URLSearchParams({
    query: searchQuery,
    ll: `${lat.toFixed(5)},${lon.toFixed(5)}`,
    radius: String(radiusMeters),
    limit: String(limit),
  });

  const fsqRes = await searchFoursquare(apiKey, params);
  if (!fsqRes.ok) {
    return NextResponse.json(
      { error: `Foursquare API returned HTTP ${fsqRes.status}: ${fsqRes.errorText}` },
      { status: 502 }
    );
  }

  const places = fsqRes.results.filter((p) => Boolean(p.name?.trim()));

  let inserted = 0;
  let skippedDuplicates = 0;
  let failed = 0;
  let reverseGeocoded = 0;
  let firstError: string | null = null;

  if (target === "pg") {
    const { data: existingRows } = await auth.supabase
      .from("listings")
      .select("source_ref, title, area_name");
    const existingRefs = new Set<string>();
    const existingTitles = new Set<string>();
    for (const row of existingRows || []) {
      if (row.source_ref) existingRefs.add(String(row.source_ref));
      if (row.title) {
        existingTitles.add(
          `${String(row.title).trim().toLowerCase()}|${String(row.area_name || "").trim().toLowerCase()}`
        );
      }
    }

    for (const p of places) {
      const name = p.name!.trim();
      const suburb = (p.location?.neighborhood?.[0] || locality || p.location?.locality || "Pune").trim();
      const safeTitle = (name.length < 5 ? `${name} PG` : name).slice(0, 120);
      const id = p.fsq_place_id || p.fsq_id;
      const sourceRef = id ? `foursquare:${id}` : null;
      const titleKey = `${safeTitle.toLowerCase()}|${suburb.toLowerCase()}`;

      if ((sourceRef && existingRefs.has(sourceRef)) || existingTitles.has(titleKey)) {
        skippedDuplicates++;
        continue;
      }

      const phone = (p.tel || "").trim().slice(0, 30) || null;
      const email = (p.email || "").trim().slice(0, 100) || null;
      const pLat = p.latitude ?? p.geocodes?.main?.latitude ?? null;
      const pLon = p.longitude ?? p.geocodes?.main?.longitude ?? null;
      let resolvedSuburb = suburb;
      let street = (p.location?.address || p.location?.formatted_address || "").trim();
      let postcode = /^[0-9]{6}$/.test(p.location?.postcode || "") ? p.location!.postcode! : "";
      const genderPref = detectGenderFromName(name);

      if (reverseGeocode && reverseGeocoded < 10 && (!street || !postcode) && pLat != null && pLon != null) {
        if (reverseGeocoded > 0) await sleepMs(1_050);
        const rev = await reverseGeocodeNominatim(pLat, pLon);
        if (rev) {
          if (!street && rev.road) street = rev.road;
          if (!p.location?.neighborhood?.[0] && rev.suburb) resolvedSuburb = rev.suburb;
          if (!postcode && rev.postcode && /^[0-9]{6}$/.test(rev.postcode)) postcode = rev.postcode;
          reverseGeocoded++;
        }
      }

      const { error } = await auth.supabase.from("listings").insert({
        owner_id: auth.adminUserId,
        channel_slug: resolveChannelSlug(resolvedSuburb),
        area_name: resolvedSuburb,
        listing_category: "pg",
        title: safeTitle,
        description: `${safeTitle} — PG / Hostel in ${resolvedSuburb}, ${p.location?.locality || "Pune"}.${p.website ? ` Website: ${p.website}` : ""}`,
        room_type: "shared",
        gender_pref: genderPref,
        furnishing: "semi_furnished",
        rent: 0,
        deposit: 0,
        vacancies: 1,
        pg_sharing: "Double Sharing",
        pg_occupant: genderPref === "female" ? "Female" : genderPref === "male" ? "Male" : "Both",
        pg_food_included: false,
        pg_meals: [],
        pg_services: ["Wi-Fi"],
        pg_rules: [],
        pg_room_options: [],
        is_broker: false,
        hide_contact: false,
        address_line1: (street || `${safeTitle}, ${resolvedSuburb}`).slice(0, 160),
        landmark: resolvedSuburb.slice(0, 100),
        pincode: postcode || "411057",
        city: (p.location?.locality || "Pune").trim(),
        state: (p.location?.region || "Maharashtra").trim(),
        country: "India",
        latitude: pLat,
        longitude: pLon,
        phone,
        whatsapp: null,
        email: email || (!phone ? "admin@punesettle.local" : null),
        status: "pending_review",
        ai_risk_level: "low",
        ai_risk_reasons: ["Imported from Foursquare — verify rent & availability before approving."],
        ai_checked_at: new Date().toISOString(),
        source_type: "admin_import",
        source_ref: sourceRef,
        is_unclaimed: true,
      });

      if (!error) {
        inserted++;
        if (sourceRef) existingRefs.add(sourceRef);
        existingTitles.add(titleKey);
      } else {
        failed++;
        if (!firstError) firstError = error.message;
      }
    }
  } else {
    const { data: existingRows } = await auth.supabase
      .from("service_providers")
      .select("source_ref, business_name, lat, lng");
    const existingRefs = new Set<string>();
    const existingNameCoord = new Set<string>();
    for (const row of existingRows || []) {
      if (row.source_ref) existingRefs.add(String(row.source_ref));
      if (row.business_name && row.lat != null && row.lng != null) {
        existingNameCoord.add(
          `${String(row.business_name).trim().toLowerCase()}|${Number(row.lat).toFixed(4)}|${Number(row.lng).toFixed(4)}`
        );
      }
    }

    for (const p of places) {
      const name = p.name!.trim();
      const id = p.fsq_place_id || p.fsq_id;
      const sourceRef = id ? `foursquare:${id}` : null;
      const pLat = p.latitude ?? p.geocodes?.main?.latitude ?? null;
      const pLon = p.longitude ?? p.geocodes?.main?.longitude ?? null;
      const coordKey =
        pLat != null && pLon != null
          ? `${name.toLowerCase()}|${Number(pLat).toFixed(4)}|${Number(pLon).toFixed(4)}`
          : null;

      if ((sourceRef && existingRefs.has(sourceRef)) || (coordKey && existingNameCoord.has(coordKey))) {
        skippedDuplicates++;
        continue;
      }

      const phone = (p.tel || "").trim().slice(0, 30) || null;
      const email = (p.email || "").trim().slice(0, 100) || null;
      const hasPublicContact = Boolean(phone || email);
      let suburb = (p.location?.neighborhood?.[0] || locality || p.location?.locality || "Pune").trim();
      let street = (p.location?.address || p.location?.formatted_address || "").trim();
      let postcode = /^[0-9]{6}$/.test(p.location?.postcode || "") ? p.location!.postcode! : null;

      if (reverseGeocode && reverseGeocoded < 10 && (!street || !postcode) && pLat != null && pLon != null) {
        if (reverseGeocoded > 0) await sleepMs(1_050);
        const rev = await reverseGeocodeNominatim(pLat, pLon);
        if (rev) {
          if (!street && rev.road) street = rev.road;
          if (!p.location?.neighborhood?.[0] && rev.suburb) suburb = rev.suburb;
          if (!postcode && rev.postcode && /^[0-9]{6}$/.test(rev.postcode)) postcode = rev.postcode;
          reverseGeocoded++;
        }
      }

      const { error } = await auth.supabase.from("service_providers").insert({
        owner_id: auth.adminUserId,
        category: mapped.categoryId,
        business_name: name.slice(0, 120),
        description: `${name} — located in ${suburb}, ${p.location?.locality || "Pune"}.${p.website ? ` Website: ${p.website}` : ""}`,
        service_mode: "shop",
        areas_served: [suburb],
        starting_price: null,
        pricing_unit: "varies",
        timings: p.hours?.display ? String(p.hours.display).slice(0, 100) : null,
        experience_years: null,
        languages: [],
        gender_tag: "any",
        address_line1: (street || `${name}, ${suburb}`).slice(0, 160),
        landmark: suburb.slice(0, 100),
        pincode: postcode,
        city: (p.location?.locality || "Pune").trim(),
        state: (p.location?.region || "Maharashtra").trim(),
        lat: pLat,
        lng: pLon,
        phone,
        whatsapp: null,
        email,
        hide_contact: !hasPublicContact,
        status: "pending_review",
        ai_risk_level: "low",
        ai_risk_reasons: [],
        ai_checked_at: new Date().toISOString(),
        source_type: "osm_public",
        source_ref: sourceRef,
        is_unclaimed: true,
      });

      if (!error) {
        inserted++;
        if (sourceRef) existingRefs.add(sourceRef);
        if (coordKey) existingNameCoord.add(coordKey);
      } else {
        failed++;
        if (!firstError) firstError = error.message;
      }
    }
  }

  return NextResponse.json({
    ok: true,
    source: "foursquare",
    target,
    locality,
    fetched: places.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    reverse_geocoded: reverseGeocoded,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
