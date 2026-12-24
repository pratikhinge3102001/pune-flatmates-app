import { NextResponse } from "next/server";
import { CHANNELS } from "@/lib/constants";
import { resolveChannelSlug } from "@/lib/format";
import { geocodeAddress, reverseGeocodeNominatim, sleepMs } from "@/lib/geocode";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

export const maxDuration = 60;

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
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

  const body = await req.json();
  const locality = String(body?.locality || "").trim();
  const customQuery = String(body?.custom_query || "").trim();
  const radiusMeters = Math.min(5000, Math.max(300, Number(body?.radius_meters) || 3000));
  const limit = Math.min(100, Math.max(1, Number(body?.limit) || 25));
  const reverseGeocode = Boolean(body?.reverse_geocode);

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
          { error: `Could not locate "${locality}" in Pune/PCMC. Try a nearby landmark or pass lat/lon.` },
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

  const latDelta = radiusMeters / 111_320;
  const lonDelta = radiusMeters / (111_320 * Math.cos((lat * Math.PI) / 180));
  const south = (lat - latDelta).toFixed(5);
  const west = (lon - lonDelta).toFixed(5);
  const north = (lat + latDelta).toFixed(5);
  const east = (lon + lonDelta).toFixed(5);
  const bbox = `${south},${west},${north},${east}`;

  const safeCustom = customQuery.replace(/["\\]/g, "").trim();
  const escapedCustom = safeCustom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const filterLines = safeCustom
    ? [
        `  node["name"~"${escapedCustom}",i](${bbox});`,
        `  way["name"~"${escapedCustom}",i](${bbox});`,
      ].join("\n")
    : [
        `  node["tourism"~"hostel|guest_house"]["name"](${bbox});`,
        `  way["tourism"~"hostel|guest_house"]["name"](${bbox});`,
        `  node["amenity"="dormitory"]["name"](${bbox});`,
        `  way["amenity"="dormitory"]["name"](${bbox});`,
        `  node["building"="dormitory"]["name"](${bbox});`,
        `  way["building"="dormitory"]["name"](${bbox});`,
        `  node["name"~"PG|Hostel|Paying Guest|Co-living|Coliving",i](${bbox});`,
        `  way["name"~"PG|Hostel|Paying Guest|Co-living|Coliving",i](${bbox});`,
      ].join("\n");

  const overpassQuery = `[out:json][timeout:6];
(
${filterLines}
);
out center tags ${limit};`;

  const OVERPASS_ENDPOINTS = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
  ];

  async function queryOverpass(endpoint: string): Promise<OverpassElement[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6_500);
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { elements?: OverpassElement[] };
      return (json.elements || [])
        .filter((el) => Boolean(el.tags?.name?.trim()))
        .slice(0, limit);
    } finally {
      clearTimeout(timer);
    }
  }

  let elements: OverpassElement[] = [];
  let sourceUsed: "overpass" | "nominatim" = "overpass";

  try {
    elements = await Promise.any(OVERPASS_ENDPOINTS.map((ep) => queryOverpass(ep)));
  } catch {
    elements = [];
  }

  if (elements.length === 0) {
    sourceUsed = "nominatim";
    try {
      const searchTerms = safeCustom ? [safeCustom] : ["hostel", "PG"];
      const nomCollected: OverpassElement[] = [];
      for (const term of searchTerms) {
        const nomUrl =
          `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1` +
          `&q=${encodeURIComponent(`${term}, ${locality || "Pune"}, Maharashtra`)}` +
          `&viewbox=${west},${north},${east},${south}` +
          `&limit=${Math.min(limit, 25)}`;
        const nomRes = await fetch(nomUrl, {
          headers: {
            Accept: "application/json",
            "User-Agent": "PuneSettleImporter/1.0 (+https://punesettle.vercel.app)",
          },
        });
        if (!nomRes.ok) continue;
        const rows = (await nomRes.json()) as Array<{
          osm_type?: string;
          osm_id?: number;
          lat?: string;
          lon?: string;
          name?: string;
          display_name?: string;
          address?: Record<string, string>;
        }>;
        for (const r of rows) {
          if (!r.osm_id) continue;
          const name = (r.name || r.display_name?.split(",")[0] || "").trim();
          if (!name) continue;
          const addr = r.address || {};
          nomCollected.push({
            type: r.osm_type === "way" ? "way" : r.osm_type === "relation" ? "relation" : "node",
            id: Number(r.osm_id),
            lat: Number(r.lat),
            lon: Number(r.lon),
            tags: {
              name,
              "addr:street": addr.road || addr.neighbourhood || "",
              "addr:suburb": addr.suburb || addr.neighbourhood || locality || "Pune",
              "addr:city": addr.city || addr.town || "Pune",
              "addr:postcode": addr.postcode || "",
              "addr:state": addr.state || "Maharashtra",
            },
          });
        }
        if (nomCollected.length >= limit) break;
      }
      elements = nomCollected.slice(0, limit);
    } catch {
      elements = [];
    }
  }

  // Deduplicate against existing listings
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

  let inserted = 0;
  let skippedDuplicates = 0;
  let failed = 0;
  let reverseGeocoded = 0;
  let firstError: string | null = null;

  for (const el of elements) {
    const tags = el.tags || {};
    const name = (tags.name || "").trim();
    if (!name) continue;

    const elLat = el.lat ?? el.center?.lat ?? null;
    const elLon = el.lon ?? el.center?.lon ?? null;
    const sourceRef = `https://www.openstreetmap.org/${el.type}/${el.id}`;
    const suburb = (tags["addr:suburb"] || tags["addr:neighbourhood"] || locality || "Pune").trim();
    const safeTitle = (name.length < 5 ? `${name} PG` : name).slice(0, 120);
    const titleKey = `${safeTitle.toLowerCase()}|${suburb.toLowerCase()}`;

    if (existingRefs.has(sourceRef) || existingTitles.has(titleKey)) {
      skippedDuplicates++;
      continue;
    }

    let street = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ").trim();
    let resolvedSuburb = suburb;
    let city = (tags["addr:city"] || "Pune").trim();
    let postcode = /^[0-9]{6}$/.test(tags["addr:postcode"] || "") ? tags["addr:postcode"]! : "";

    if (reverseGeocode && reverseGeocoded < 10 && (!street || !postcode) && elLat != null && elLon != null) {
      if (reverseGeocoded > 0) await sleepMs(1_050);
      const rev = await reverseGeocodeNominatim(elLat, elLon);
      if (rev) {
        if (!street && rev.road) street = rev.road;
        if (!tags["addr:suburb"] && rev.suburb) resolvedSuburb = rev.suburb;
        if (!tags["addr:city"] && rev.city) city = rev.city;
        if (!postcode && rev.postcode && /^[0-9]{6}$/.test(rev.postcode)) postcode = rev.postcode;
        reverseGeocoded++;
      }
    }

    const phone = (tags.phone || tags["contact:phone"] || tags["contact:mobile"] || "").trim().slice(0, 30) || null;
    const whatsapp = (tags["contact:whatsapp"] || tags.whatsapp || "").trim().slice(0, 30) || null;
    const email = (tags.email || tags["contact:email"] || "").trim().slice(0, 100) || null;
    const genderPref = detectGenderFromName(name);

    const { error } = await auth.supabase.from("listings").insert({
      owner_id: auth.adminUserId,
      channel_slug: resolveChannelSlug(resolvedSuburb),
      area_name: resolvedSuburb,
      listing_category: "pg",
      title: safeTitle,
      description: `${safeTitle} — PG / Hostel located in ${resolvedSuburb}, ${city}. Please confirm current rent, sharing options, and availability directly.`,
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
      city,
      state: (tags["addr:state"] || "Maharashtra").trim(),
      country: "India",
      latitude: elLat,
      longitude: elLon,
      phone,
      whatsapp,
      email: email || (!phone && !whatsapp ? "admin@punesettle.local" : null),
      status: "pending_review",
      ai_risk_level: "low",
      ai_risk_reasons: ["Imported from OpenStreetMap — verify rent & availability before approving."],
      ai_checked_at: new Date().toISOString(),
      source_type: "osm_public",
      source_ref: sourceRef,
      is_unclaimed: true,
    });

    if (!error) {
      inserted++;
      existingRefs.add(sourceRef);
      existingTitles.add(titleKey);
    } else {
      failed++;
      if (!firstError) firstError = error.message;
    }
  }

  return NextResponse.json({
    ok: true,
    source: sourceUsed,
    locality: locality || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
    fetched: elements.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    failed,
    reverse_geocoded: reverseGeocoded,
    ...(firstError ? { first_error: firstError } : {}),
  });
}
