import { NextResponse } from "next/server";
import { resolveChannelSlug } from "@/lib/format";
import { reverseGeocodeNominatim, sleepMs } from "@/lib/geocode";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

export const maxDuration = 60;

export interface OvertureRecord {
  id?: string;
  name?: string;
  category?: string;
  phones?: string[];
  websites?: string[];
  socials?: string[];
  emails?: string[];
  address?: string;
  locality?: string;
  postcode?: string;
  city?: string;
  state?: string;
  lat?: number;
  lon?: number;
}

function mapOvertureCategory(raw: string): { appCategory: string; isPg: boolean } {
  const c = (raw || "").toLowerCase();
  if (/(hostel|paying_guest|dormitory|guest_house|boarding_house|\bpg\b)/.test(c)) {
    return { appCategory: "pg", isPg: true };
  }
  if (/(hospital|clinic|doctor|dentist|medical_center|health)/.test(c)) return { appCategory: "hospital_clinic", isPg: false };
  if (/(pharmacy|drugstore|chemist)/.test(c)) return { appCategory: "pharmacy", isPg: false };
  if (/(bank|atm|credit_union|financial)/.test(c)) return { appCategory: "bank_atm", isPg: false };
  if (/(supermarket|grocery|convenience|market|produce)/.test(c)) return { appCategory: "grocery_supermarket", isPg: false };
  if (/(tiffin|mess|dabba|meal_delivery)/.test(c)) return { appCategory: "tiffin_mess", isPg: false };
  if (/(cook|chef|catering)/.test(c)) return { appCategory: "cook_home_chef", isPg: false };
  if (/(maid|housekeep|domestic|cleaning|janitor)/.test(c)) return { appCategory: "maid_housekeeping", isPg: false };
  if (/(restaurant|cafe|coffee|fast_food|diner|eatery|food)/.test(c)) return { appCategory: "restaurant_cafe", isPg: false };
  if (/(bakery|dairy|dessert|sweet|pastry)/.test(c)) return { appCategory: "bakery_dairy", isPg: false };
  if (/(gym|fitness|yoga|sports_club)/.test(c)) return { appCategory: "gym_fitness", isPg: false };
  if (/(school|college|university|library|coaching|tutor)/.test(c)) return { appCategory: "school_coaching", isPg: false };
  if (/(hair_salon|barber|hairdresser)/.test(c)) return { appCategory: "salon_barber", isPg: false };
  if (/(beauty_salon|spa|cosmetic|nail_salon)/.test(c)) return { appCategory: "beauty_parlour", isPg: false };
  if (/(tailor|alteration)/.test(c)) return { appCategory: "tailor", isPg: false };
  if (/(laundry|dry_clean)/.test(c)) return { appCategory: "laundry_ironing", isPg: false };
  if (/(plumber|plumbing)/.test(c)) return { appCategory: "plumber", isPg: false };
  if (/(electrician|electrical)/.test(c)) return { appCategory: "electrician", isPg: false };
  if (/(carpenter|furniture)/.test(c)) return { appCategory: "carpenter", isPg: false };
  if (/(appliance|hvac|air_conditioning|repair)/.test(c)) return { appCategory: "ac_appliance_repair", isPg: false };
  if (/(hardware|electronics|computer|mobile_phone)/.test(c)) return { appCategory: "hardware_electronics", isPg: false };
  if (/(auto_repair|car_repair|motorcycle|gas_station|fuel)/.test(c)) return { appCategory: "auto_bike_repair", isPg: false };
  if (/(courier|post_office|print|stationery|book)/.test(c)) return { appCategory: "courier_print", isPg: false };
  if (/(clothing|apparel|shoe|footwear|optical|jewelry)/.test(c)) return { appCategory: "clothing_footwear", isPg: false };
  if (/(pet|veterinar)/.test(c)) return { appCategory: "pet_care", isPg: false };
  return { appCategory: "other_service", isPg: false };
}

function normalizeRecords(input: unknown): OvertureRecord[] {
  // Supports raw array of OvertureRecord, GeoJSON FeatureCollection, or NDJSON string
  let items: unknown[] = [];
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      const parsed = JSON.parse(trimmed);
      return normalizeRecords(parsed);
    }
    // NDJSON
    items = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } else if (Array.isArray(input)) {
    items = input;
  } else if (input && typeof input === "object") {
    const obj = input as { features?: unknown[]; places?: unknown[]; records?: unknown[] };
    items = obj.features || obj.places || obj.records || [];
  }

  return items
    .map((raw): OvertureRecord | null => {
      if (!raw || typeof raw !== "object") return null;
      const r = raw as Record<string, unknown>;
      // Handle GeoJSON Feature wrapper
      const props = (r.properties && typeof r.properties === "object" ? r.properties : r) as Record<string, unknown>;
      const geom = r.geometry as { coordinates?: [number, number] } | undefined;

      const namesObj = props.names as { primary?: string } | undefined;
      const name = String(props.name || namesObj?.primary || "").trim();
      if (!name) return null;

      const catsObj = props.categories as { primary?: string } | undefined;
      const category = String(props.category || catsObj?.primary || "").trim();

      const addresses = Array.isArray(props.addresses) ? (props.addresses[0] as Record<string, unknown>) : undefined;
      const address = String(props.address || addresses?.freeform || "").trim();
      const locality = String(props.locality || addresses?.locality || "").trim();
      const postcode = String(props.postcode || addresses?.postcode || "").trim();
      const state = String(props.state || addresses?.region || "Maharashtra").trim();

      const lat =
        typeof props.lat === "number"
          ? props.lat
          : Array.isArray(geom?.coordinates)
            ? Number(geom.coordinates[1])
            : undefined;
      const lon =
        typeof props.lon === "number"
          ? props.lon
          : Array.isArray(geom?.coordinates)
            ? Number(geom.coordinates[0])
            : undefined;

      return {
        id: props.id ? String(props.id) : r.id ? String(r.id) : undefined,
        name,
        category,
        phones: Array.isArray(props.phones) ? props.phones.map(String).filter(Boolean) : [],
        websites: Array.isArray(props.websites) ? props.websites.map(String).filter(Boolean) : [],
        socials: Array.isArray(props.socials) ? props.socials.map(String).filter(Boolean) : [],
        emails: Array.isArray(props.emails) ? props.emails.map(String).filter(Boolean) : [],
        address,
        locality,
        postcode,
        city: String(props.city || "Pune").trim(),
        state,
        lat: Number.isFinite(lat) ? lat : undefined,
        lon: Number.isFinite(lon) ? lon : undefined,
      };
    })
    .filter((x): x is OvertureRecord => Boolean(x));
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let records: OvertureRecord[] = [];
  let defaultLocality = "Pune";
  let forceTarget: "auto" | "service" | "pg" | "flat" = "auto";
  let overrideCategory = "";
  let reverseGeocode = false;

  try {
    const body = await req.json();
    defaultLocality = String(body?.locality || "Pune").trim() || "Pune";
    forceTarget =
      body?.target === "pg"
        ? "pg"
        : body?.target === "flat"
          ? "flat"
          : body?.target === "service"
            ? "service"
            : "auto";
    overrideCategory = String(body?.category || "").trim();
    reverseGeocode = Boolean(body?.reverse_geocode);
    records = normalizeRecords(body?.records ?? body?.geojson ?? body?.ndjson ?? body);
  } catch (err) {
    return NextResponse.json(
      { error: `Invalid Overture JSON/GeoJSON/NDJSON payload: ${err instanceof Error ? err.message : "parse error"}` },
      { status: 400 }
    );
  }

  if (records.length === 0) {
    return NextResponse.json(
      { error: "No valid Overture place records found in payload." },
      { status: 400 }
    );
  }

  const capped = records.slice(0, 200);

  const [{ data: existingServices }, { data: existingListings }] = await Promise.all([
    auth.supabase.from("service_providers").select("source_ref, business_name, lat, lng"),
    auth.supabase.from("listings").select("source_ref, title, area_name"),
  ]);

  const svcRefs = new Set<string>();
  const svcCoord = new Set<string>();
  for (const row of existingServices || []) {
    if (row.source_ref) svcRefs.add(String(row.source_ref));
    if (row.business_name && row.lat != null && row.lng != null) {
      svcCoord.add(`${String(row.business_name).trim().toLowerCase()}|${Number(row.lat).toFixed(4)}|${Number(row.lng).toFixed(4)}`);
    }
  }

  const pgRefs = new Set<string>();
  const pgTitles = new Set<string>();
  for (const row of existingListings || []) {
    if (row.source_ref) pgRefs.add(String(row.source_ref));
    if (row.title) {
      pgTitles.add(`${String(row.title).trim().toLowerCase()}|${String(row.area_name || "").trim().toLowerCase()}`);
    }
  }

  let inserted = 0;
  let skippedDuplicates = 0;
  let failed = 0;
  let reverseGeocoded = 0;
  let firstError: string | null = null;

  for (const rec of capped) {
    const name = rec.name!.trim();
    const mapped = mapOvertureCategory(rec.category || "");
    const isFlat = forceTarget === "flat";
    const isPg = forceTarget === "pg" || (forceTarget === "auto" && mapped.isPg);
    const isListing = isPg || isFlat;
    let suburb = (rec.locality || defaultLocality || "Pune").trim();
    let street = (rec.address || "").trim();
    const sourceRef = rec.id ? `overture:${rec.id}` : null;
    const phone = (rec.phones?.[0] || "").trim().slice(0, 30) || null;
    const email = (rec.emails?.[0] || "").trim().slice(0, 100) || null;
    const webLink = rec.websites?.[0] || rec.socials?.[0] || "";
    let postcode = /^[0-9]{6}$/.test(rec.postcode || "") ? rec.postcode! : null;

    if (reverseGeocode && reverseGeocoded < 10 && (!street || !postcode) && rec.lat != null && rec.lon != null) {
      if (reverseGeocoded > 0) await sleepMs(1_050);
      const rev = await reverseGeocodeNominatim(rec.lat, rec.lon);
      if (rev) {
        if (!street && rev.road) street = rev.road;
        if (!rec.locality && rev.suburb) suburb = rev.suburb;
        if (!postcode && rev.postcode && /^[0-9]{6}$/.test(rev.postcode)) postcode = rev.postcode;
        reverseGeocoded++;
      }
    }

    if (isListing) {
      const suffix = isFlat ? "Flat" : "PG";
      const safeTitle = (name.length < 5 ? `${name} ${suffix}` : name).slice(0, 120);
      const titleKey = `${safeTitle.toLowerCase()}|${suburb.toLowerCase()}`;
      if ((sourceRef && pgRefs.has(sourceRef)) || pgTitles.has(titleKey)) {
        skippedDuplicates++;
        continue;
      }

      const { error } = await auth.supabase.from("listings").insert({
        owner_id: auth.adminUserId,
        channel_slug: resolveChannelSlug(suburb),
        area_name: suburb,
        listing_category: isFlat ? "flat" : "pg",
        title: safeTitle,
        description: `${safeTitle} — ${isFlat ? "Flat / Residential Society" : "PG / Hostel"} in ${suburb}, ${rec.city || "Pune"}.${webLink ? ` Link: ${webLink}` : ""}`,
        room_type: isFlat ? "full_flat" : "shared",
        gender_pref: "any",
        furnishing: "semi_furnished",
        rent: 0,
        deposit: 0,
        vacancies: 1,
        pg_sharing: isFlat ? null : "Double Sharing",
        pg_occupant: isFlat ? null : "Both",
        pg_food_included: false,
        pg_meals: [],
        pg_services: isFlat ? [] : ["Wi-Fi"],
        pg_rules: [],
        pg_room_options: [],
        is_broker: false,
        hide_contact: isFlat ? true : false,
        address_line1: (street || `${safeTitle}, ${suburb}`).slice(0, 160),
        landmark: suburb.slice(0, 100),
        pincode: postcode || "411057",
        city: rec.city || "Pune",
        state: rec.state || "Maharashtra",
        country: "India",
        latitude: rec.lat ?? null,
        longitude: rec.lon ?? null,
        phone,
        whatsapp: null,
        email: email || (!phone ? "admin@indiasettle.local" : null),
        status: "pending_review",
        ai_risk_level: "low",
        ai_risk_reasons: ["Imported from Overture Maps — verify rent & availability before approving."],
        ai_checked_at: new Date().toISOString(),
        source_type: "admin_import",
        source_ref: sourceRef,
        is_unclaimed: true,
      });

      if (!error) {
        inserted++;
        if (sourceRef) pgRefs.add(sourceRef);
        pgTitles.add(titleKey);
      } else {
        failed++;
        if (!firstError) firstError = error.message;
      }
    } else {
      const coordKey =
        rec.lat != null && rec.lon != null
          ? `${name.toLowerCase()}|${Number(rec.lat).toFixed(4)}|${Number(rec.lon).toFixed(4)}`
          : null;
      if ((sourceRef && svcRefs.has(sourceRef)) || (coordKey && svcCoord.has(coordKey))) {
        skippedDuplicates++;
        continue;
      }

      const hasPublicContact = Boolean(phone || email);
      const { error } = await auth.supabase.from("service_providers").insert({
        owner_id: auth.adminUserId,
        category: overrideCategory || mapped.appCategory,
        business_name: name.slice(0, 120),
        description: `${name} — ${rec.category ? rec.category.replace(/_/g, " ") : "local business"} in ${suburb}, ${rec.city || "Pune"}.${webLink ? ` Link: ${webLink}` : ""}`,
        service_mode: "shop",
        areas_served: [suburb],
        starting_price: null,
        pricing_unit: "varies",
        timings: null,
        experience_years: null,
        languages: [],
        gender_tag: "any",
        address_line1: (street || `${name}, ${suburb}`).slice(0, 160),
        landmark: suburb.slice(0, 100),
        pincode: postcode,
        city: rec.city || "Pune",
        state: rec.state || "Maharashtra",
        lat: rec.lat ?? null,
        lng: rec.lon ?? null,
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
        if (sourceRef) svcRefs.add(sourceRef);
        if (coordKey) svcCoord.add(coordKey);
      } else {
        failed++;
        if (!firstError) firstError = error.message;
      }
    }
  }

  return NextResponse.json({
    ok: true,
    source: "overture",
    fetched: capped.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    reverse_geocoded: reverseGeocoded,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
