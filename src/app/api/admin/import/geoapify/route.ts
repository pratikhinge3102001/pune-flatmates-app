import { NextResponse } from "next/server";
import { CHANNELS } from "@/lib/constants";
import { resolveChannelSlug } from "@/lib/format";
import { geocodeAddress, reverseGeocodeNominatim, sleepMs } from "@/lib/geocode";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

export const maxDuration = 60;

const GEOAPIFY_CATEGORY_MAP: Record<string, { categoryId: string; geoapifyCats: string }> = {
  hospital_clinic: { categoryId: "hospital_clinic", geoapifyCats: "healthcare.hospital,healthcare.clinic_or_praxis,healthcare.dentist" },
  pharmacy: { categoryId: "pharmacy", geoapifyCats: "healthcare.pharmacy" },
  bank_atm: { categoryId: "bank_atm", geoapifyCats: "service.financial.bank,service.financial.atm" },
  grocery_supermarket: { categoryId: "grocery_supermarket", geoapifyCats: "commercial.supermarket,commercial.food_and_drink.groceries" },
  restaurant_cafe: { categoryId: "restaurant_cafe", geoapifyCats: "catering.restaurant,catering.cafe,catering.fast_food" },
  bakery_dairy: { categoryId: "bakery_dairy", geoapifyCats: "commercial.food_and_drink.bakery,commercial.food_and_drink.cheese_and_dairy" },
  gym_fitness: { categoryId: "gym_fitness", geoapifyCats: "sport.fitness" },
  school_coaching: { categoryId: "school_coaching", geoapifyCats: "education.school,education.college,education.library" },
  hardware_electronics: { categoryId: "hardware_electronics", geoapifyCats: "commercial.houseware_and_hardware,commercial.elektronics" },
  auto_bike_repair: { categoryId: "auto_bike_repair", geoapifyCats: "service.vehicle.repair,service.vehicle.fuel" },
  courier_print: { categoryId: "courier_print", geoapifyCats: "service.post,commercial.stationery,commercial.books" },
  clothing_footwear: { categoryId: "clothing_footwear", geoapifyCats: "commercial.clothing,commercial.health_and_beauty.optician" },
  pet_care: { categoryId: "pet_care", geoapifyCats: "pet" },
  salon_barber: { categoryId: "salon_barber", geoapifyCats: "service.beauty.hairdresser" },
  beauty_parlour: { categoryId: "beauty_parlour", geoapifyCats: "service.beauty.spa,commercial.health_and_beauty.cosmetics" },
  tailor: { categoryId: "tailor", geoapifyCats: "service.tailor" },
  laundry_ironing: { categoryId: "laundry_ironing", geoapifyCats: "service.cleaning.laundry" },
  carpenter: { categoryId: "carpenter", geoapifyCats: "commercial.furniture_and_interior,commercial.houseware_and_hardware" },
  plumber: { categoryId: "plumber", geoapifyCats: "commercial.houseware_and_hardware" },
  electrician: { categoryId: "electrician", geoapifyCats: "commercial.elektronics,commercial.houseware_and_hardware" },
  ac_appliance_repair: { categoryId: "ac_appliance_repair", geoapifyCats: "commercial.elektronics" },
  shop: { categoryId: "other_service", geoapifyCats: "commercial" },
  all_places: { categoryId: "other_service", geoapifyCats: "commercial,service,healthcare,catering" },
  pg: { categoryId: "pg", geoapifyCats: "accommodation.hostel,accommodation.guest_house" },
};

interface GeoapifyFeature {
  properties?: {
    place_id?: string;
    name?: string;
    address_line1?: string;
    address_line2?: string;
    street?: string;
    suburb?: string;
    city?: string;
    postcode?: string;
    state?: string;
    lat?: number;
    lon?: number;
    opening_hours?: string;
    website?: string;
    contact?: {
      phone?: string;
      email?: string;
    };
    datasource?: {
      raw?: Record<string, unknown>;
    };
    categories?: string[];
  };
}

function detectGenderFromName(name: string): "any" | "male" | "female" {
  const lower = name.toLowerCase();
  if (/\b(girls?|ladies|women|womens|female|mahila)\b/.test(lower)) return "female";
  if (/\b(boys?|gents?|mens?|male)\b/.test(lower)) return "male";
  return "any";
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "GEOAPIFY_API_KEY is not configured. Get a free key (3,000 req/day, no card) at https://myprojects.geoapify.com and add GEOAPIFY_API_KEY to Vercel & .env.local.",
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
  const radiusMeters = Math.min(5000, Math.max(300, Number(body?.radius_meters) || 2500));
  const limit = Math.min(100, Math.max(1, Number(body?.limit) || 30));
  const reverseGeocode = Boolean(body?.reverse_geocode);

  const mapped = GEOAPIFY_CATEGORY_MAP[rawCat] || (target === "pg" ? GEOAPIFY_CATEGORY_MAP.pg : GEOAPIFY_CATEGORY_MAP.shop);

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
        return NextResponse.json(
          { error: `Could not locate "${locality}" in Pune/PCMC.` },
          { status: 400 }
        );
      }
    } else {
      return NextResponse.json({ error: "Please enter a Pune/PCMC locality name." }, { status: 400 });
    }
  }

  const url =
    `https://api.geoapify.com/v2/places?categories=${encodeURIComponent(mapped.geoapifyCats)}` +
    `&filter=circle:${lon},${lat},${radiusMeters}` +
    `&bias=proximity:${lon},${lat}` +
    `&limit=${limit}` +
    `&apiKey=${encodeURIComponent(apiKey)}`;

  let features: GeoapifyFeature[] = [];
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `Geoapify API returned HTTP ${res.status}: ${errText.slice(0, 180)}` },
        { status: 502 }
      );
    }
    const json = (await res.json()) as { features?: GeoapifyFeature[] };
    features = (json.features || []).filter((f) => Boolean(f.properties?.name?.trim()));
  } catch {
    return NextResponse.json({ error: "Could not reach Geoapify Places API." }, { status: 502 });
  }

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

    for (const f of features) {
      const p = f.properties!;
      const name = p.name!.trim();
      const suburb = (p.suburb || locality || "Pune").trim();
      const safeTitle = (name.length < 5 ? `${name} PG` : name).slice(0, 120);
      const sourceRef = p.place_id ? `geoapify:${p.place_id}` : null;
      const titleKey = `${safeTitle.toLowerCase()}|${suburb.toLowerCase()}`;

      if ((sourceRef && existingRefs.has(sourceRef)) || existingTitles.has(titleKey)) {
        skippedDuplicates++;
        continue;
      }

      const raw = p.datasource?.raw || {};
      const phone = String(p.contact?.phone || raw.phone || raw["contact:phone"] || "").trim().slice(0, 30) || null;
      const whatsapp = String(raw["contact:whatsapp"] || raw.whatsapp || "").trim().slice(0, 30) || null;
      const email = String(p.contact?.email || raw.email || raw["contact:email"] || "").trim().slice(0, 100) || null;
      const genderPref = detectGenderFromName(name);
      let street = (p.address_line1 || p.street || "").trim();
      let resolvedSuburb = suburb;
      let postcode = /^[0-9]{6}$/.test(p.postcode || "") ? p.postcode! : "";

      if (reverseGeocode && reverseGeocoded < 10 && (!street || !postcode) && p.lat != null && p.lon != null) {
        if (reverseGeocoded > 0) await sleepMs(1_050);
        const rev = await reverseGeocodeNominatim(p.lat, p.lon);
        if (rev) {
          if (!street && rev.road) street = rev.road;
          if (!p.suburb && rev.suburb) resolvedSuburb = rev.suburb;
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
        description: `${safeTitle} — PG / Hostel in ${resolvedSuburb}, ${p.city || "Pune"}.${p.website ? ` Website: ${p.website}` : ""}`,
        room_type: "shared",
        gender_pref: genderPref,
        furnishing: "semi_furnished",
        rent: 8000,
        deposit: 8000,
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
        city: (p.city || "Pune").trim(),
        state: (p.state || "Maharashtra").trim(),
        country: "India",
        latitude: p.lat ?? null,
        longitude: p.lon ?? null,
        phone,
        whatsapp,
        email: email || (!phone && !whatsapp ? "admin@punesettle.local" : null),
        status: "pending_review",
        ai_risk_level: "low",
        ai_risk_reasons: ["Imported from Geoapify — verify rent & availability before approving."],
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

    for (const f of features) {
      const p = f.properties!;
      const name = p.name!.trim();
      const sourceRef = p.place_id ? `geoapify:${p.place_id}` : null;
      const coordKey =
        p.lat != null && p.lon != null
          ? `${name.toLowerCase()}|${Number(p.lat).toFixed(4)}|${Number(p.lon).toFixed(4)}`
          : null;

      if ((sourceRef && existingRefs.has(sourceRef)) || (coordKey && existingNameCoord.has(coordKey))) {
        skippedDuplicates++;
        continue;
      }

      const raw = p.datasource?.raw || {};
      const phone = String(p.contact?.phone || raw.phone || raw["contact:phone"] || "").trim().slice(0, 30) || null;
      const whatsapp = String(raw["contact:whatsapp"] || raw.whatsapp || "").trim().slice(0, 30) || null;
      const email = String(p.contact?.email || raw.email || raw["contact:email"] || "").trim().slice(0, 100) || null;
      const hasPublicContact = Boolean(phone || whatsapp || email);
      let suburb = (p.suburb || locality || "Pune").trim();
      let street = (p.address_line1 || p.street || "").trim();
      let postcode = /^[0-9]{6}$/.test(p.postcode || "") ? p.postcode! : null;

      if (reverseGeocode && reverseGeocoded < 10 && (!street || !postcode) && p.lat != null && p.lon != null) {
        if (reverseGeocoded > 0) await sleepMs(1_050);
        const rev = await reverseGeocodeNominatim(p.lat, p.lon);
        if (rev) {
          if (!street && rev.road) street = rev.road;
          if (!p.suburb && rev.suburb) suburb = rev.suburb;
          if (!postcode && rev.postcode && /^[0-9]{6}$/.test(rev.postcode)) postcode = rev.postcode;
          reverseGeocoded++;
        }
      }

      const { error } = await auth.supabase.from("service_providers").insert({
        owner_id: auth.adminUserId,
        category: mapped.categoryId,
        business_name: name.slice(0, 120),
        description: `${name} — located in ${suburb}, ${p.city || "Pune"}.${p.website ? ` Website: ${p.website}` : ""}`,
        service_mode: "shop",
        areas_served: [suburb],
        starting_price: null,
        pricing_unit: "varies",
        timings: p.opening_hours ? String(p.opening_hours).slice(0, 100) : null,
        experience_years: null,
        languages: [],
        gender_tag: "any",
        address_line1: (street || `${name}, ${suburb}`).slice(0, 160),
        landmark: suburb.slice(0, 100),
        pincode: postcode,
        city: (p.city || "Pune").trim(),
        state: (p.state || "Maharashtra").trim(),
        lat: p.lat ?? null,
        lng: p.lon ?? null,
        phone,
        whatsapp,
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
    source: "geoapify",
    target,
    locality,
    fetched: features.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    reverse_geocoded: reverseGeocoded,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
