import { NextResponse } from "next/server";
import { CHANNELS } from "@/lib/constants";
import { geocodeAddress } from "@/lib/geocode";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

export const maxDuration = 60;

const OSM_CATEGORY_MAP: Record<string, { categoryId: string; osmFilter: string }> = {
  salon_barber: { categoryId: "salon_barber", osmFilter: '"shop"="hairdresser"' },
  "salon / barber": { categoryId: "salon_barber", osmFilter: '"shop"="hairdresser"' },
  beauty_parlour: { categoryId: "beauty_parlour", osmFilter: '"shop"="beauty"' },
  "beauty parlour": { categoryId: "beauty_parlour", osmFilter: '"shop"="beauty"' },
  tailor: { categoryId: "tailor", osmFilter: '"shop"="tailor"' },
  laundry_ironing: { categoryId: "laundry_ironing", osmFilter: '"shop"="laundry"' },
  "laundry / ironing": { categoryId: "laundry_ironing", osmFilter: '"shop"="laundry"' },
  carpenter: { categoryId: "carpenter", osmFilter: '"craft"="carpenter"' },
  plumber: { categoryId: "plumber", osmFilter: '"craft"="plumber"' },
  electrician: { categoryId: "electrician", osmFilter: '"craft"="electrician"' },
  ac_appliance_repair: {
    categoryId: "ac_appliance_repair",
    osmFilter: '"shop"~"appliance|electronics"',
  },
  "ac / appliance repair": {
    categoryId: "ac_appliance_repair",
    osmFilter: '"shop"~"appliance|electronics"',
  },
  shop: { categoryId: "other_service", osmFilter: '"shop"' },
  other_service: { categoryId: "other_service", osmFilter: '"shop"' },
};

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function reverseGeocodeNominatim(
  lat: number,
  lon: number
): Promise<{ road?: string; suburb?: string; city?: string; postcode?: string; state?: string } | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "PuneSettleImporter/1.0 (+https://punesettle.vercel.app)",
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      address?: {
        road?: string;
        neighbourhood?: string;
        suburb?: string;
        city?: string;
        town?: string;
        postcode?: string;
        state?: string;
      };
    };
    const addr = json.address;
    if (!addr) return null;
    return {
      road: addr.road || addr.neighbourhood,
      suburb: addr.suburb || addr.neighbourhood,
      city: addr.city || addr.town,
      postcode: addr.postcode,
      state: addr.state,
    };
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const locality = String(body?.locality || "").trim();
  const rawCat = String(body?.category || "salon_barber").trim().toLowerCase();
  const radiusMeters = Math.min(5000, Math.max(200, Number(body?.radius_meters) || 2000));
  const limit = Math.min(100, Math.max(1, Number(body?.limit) || 30));
  const reverseGeocode = Boolean(body?.reverse_geocode);

  const mappedCat = OSM_CATEGORY_MAP[rawCat] || OSM_CATEGORY_MAP.shop;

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
          {
            error: `Could not locate "${locality}" in Pune/PCMC. Try a nearby landmark or pass lat/lon.`,
          },
          { status: 400 }
        );
      }
    } else {
      return NextResponse.json(
        { error: "Please enter any Pune/PCMC locality name (or lat/lon)." },
        { status: 400 }
      );
    }
  }

  // Use a fast indexed bounding box instead of slow `around:` radius scan
  const latDelta = radiusMeters / 111_320;
  const lonDelta = radiusMeters / (111_320 * Math.cos((lat * Math.PI) / 180));
  const bbox = `${(lat - latDelta).toFixed(5)},${(lon - lonDelta).toFixed(5)},${(lat + latDelta).toFixed(5)},${(lon + lonDelta).toFixed(5)}`;

  const overpassQuery = `[out:json][timeout:12];
(
  node[${mappedCat.osmFilter}]["name"](${bbox});
  way[${mappedCat.osmFilter}]["name"](${bbox});
);
out center tags ${limit};`;

  const OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
  ];

  let elements: OverpassElement[] = [];
  let lastError = "Failed to query Overpass API";
  let fetchedOk = false;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": "PuneSettleImporter/1.0 (+https://punesettle.vercel.app)",
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: controller.signal,
      });

      if (!res.ok) {
        lastError = `Overpass (${new URL(endpoint).hostname}) returned HTTP ${res.status}`;
        continue;
      }

      const json = (await res.json()) as { elements?: OverpassElement[] };
      elements = (json.elements || [])
        .filter((el) => Boolean(el.tags?.name?.trim()))
        .slice(0, limit);
      fetchedOk = true;
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Overpass request failed";
    } finally {
      clearTimeout(timer);
    }
  }

  if (!fetchedOk) {
    return NextResponse.json({ error: lastError }, { status: 502 });
  }

  // Load existing OSM source_refs & name+coords for deduplication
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

  let inserted = 0;
  let skippedDuplicates = 0;
  let reverseGeocoded = 0;

  for (const el of elements) {
    const tags = el.tags || {};
    const name = tags.name?.trim();
    const elLat = el.lat ?? el.center?.lat ?? null;
    const elLon = el.lon ?? el.center?.lon ?? null;
    if (!name || elLat == null || elLon == null) continue;

    const sourceRef = `https://www.openstreetmap.org/${el.type}/${el.id}`;
    const nameCoordKey = `${name.toLowerCase()}|${elLat.toFixed(4)}|${elLon.toFixed(4)}`;

    if (existingRefs.has(sourceRef) || existingNameCoord.has(nameCoordKey)) {
      skippedDuplicates++;
      continue;
    }

    let street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(", ").trim();
    let suburb = tags["addr:suburb"]?.trim() || locality || "Pune";
    let city = tags["addr:city"]?.trim() || "Pune";
    let postcode = tags["addr:postcode"]?.trim() || "";
    let state = tags["addr:state"]?.trim() || "Maharashtra";

    // Optional Nominatim reverse-geocode (strictly throttled 1 req/s, max 10 items)
    if (reverseGeocode && (!street || !postcode) && reverseGeocoded < 10) {
      if (reverseGeocoded > 0) await sleep(1100);
      const rev = await reverseGeocodeNominatim(elLat, elLon);
      if (rev) {
        if (!street && rev.road) street = rev.road;
        if (!tags["addr:suburb"] && rev.suburb) suburb = rev.suburb;
        if (!tags["addr:city"] && rev.city) city = rev.city;
        if (!postcode && rev.postcode && /^[0-9]{6}$/.test(rev.postcode)) postcode = rev.postcode;
        if (!tags["addr:state"] && rev.state) state = rev.state;
        reverseGeocoded++;
      }
    }

    const addressLine1 = street || `${name}, ${suburb}`;
    const osmKind = tags.shop || tags.craft || "local shop";
    const brandNote = tags.brand ? ` (${tags.brand})` : "";
    const description = `Public OpenStreetMap directory listing for ${name}${brandNote} — ${osmKind} in ${suburb}, ${city}. Owner? Use Report/Claim to verify or remove.`;

    // Privacy-first: never expose personal mobile numbers from OSM publicly
    const { error } = await auth.supabase.from("service_providers").insert({
      owner_id: auth.adminUserId,
      category: mappedCat.categoryId,
      business_name: name.slice(0, 120),
      description,
      service_mode: "shop",
      areas_served: [suburb],
      starting_price: null,
      pricing_unit: "varies",
      timings: tags.opening_hours?.slice(0, 100) || null,
      gender_tag: "any",
      address_line1: addressLine1.slice(0, 140),
      landmark: suburb.slice(0, 80),
      pincode: /^[0-9]{6}$/.test(postcode) ? postcode : null,
      city,
      state,
      lat: elLat,
      lng: elLon,
      phone: null,
      whatsapp: null,
      hide_contact: true,
      status: "pending_review",
      is_verified: false,
      source_type: "osm_public",
      source_ref: sourceRef,
      is_unclaimed: true,
    });

    if (!error) {
      inserted++;
      existingRefs.add(sourceRef);
      existingNameCoord.add(nameCoordKey);
    } else {
      skippedDuplicates++;
    }
  }

  return NextResponse.json({
    ok: true,
    fetched: elements.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    reverse_geocoded: reverseGeocoded,
  });
}
