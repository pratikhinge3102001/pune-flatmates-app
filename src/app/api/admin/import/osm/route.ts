import { NextResponse } from "next/server";
import { CHANNELS } from "@/lib/constants";
import { geocodeAddress } from "@/lib/geocode";
import { authorizeAdminRequest } from "@/lib/supabase/admin";

export const maxDuration = 60;

interface OsmCategoryConfig {
  categoryId: string;
  osmFilters: string[];
  searchTerm: string;
}

const OSM_CATEGORY_MAP: Record<string, OsmCategoryConfig> = {
  // Daily Help
  maid_housekeeping: {
    categoryId: "maid_housekeeping",
    osmFilters: ['"name"~"maid|housekeep|domestic|cleaning",i'],
    searchTerm: "housekeeping",
  },
  cook_home_chef: {
    categoryId: "cook_home_chef",
    osmFilters: ['"name"~"cook|chef|cater",i'],
    searchTerm: "home cook",
  },
  tiffin_mess: {
    categoryId: "tiffin_mess",
    osmFilters: ['"name"~"tiffin|mess|dabba|poli bhaji",i'],
    searchTerm: "tiffin",
  },
  // Healthcare & Banks
  hospital_clinic: {
    categoryId: "hospital_clinic",
    osmFilters: ['"amenity"~"hospital|clinic|doctors|dentist"', '"healthcare"~"hospital|clinic|doctor|dentist|laboratory"'],
    searchTerm: "hospital",
  },
  pharmacy: {
    categoryId: "pharmacy",
    osmFilters: ['"amenity"="pharmacy"', '"shop"="chemist"'],
    searchTerm: "pharmacy",
  },
  bank_atm: {
    categoryId: "bank_atm",
    osmFilters: ['"amenity"~"bank|atm"'],
    searchTerm: "bank",
  },
  // Daily Essentials & Food
  grocery_supermarket: {
    categoryId: "grocery_supermarket",
    osmFilters: ['"shop"~"supermarket|convenience|greengrocer|department_store|general|grocery"'],
    searchTerm: "supermarket",
  },
  restaurant_cafe: {
    categoryId: "restaurant_cafe",
    osmFilters: ['"amenity"~"restaurant|cafe|fast_food|food_court"'],
    searchTerm: "restaurant",
  },
  bakery_dairy: {
    categoryId: "bakery_dairy",
    osmFilters: ['"shop"~"bakery|dairy|confectionery|pastry"'],
    searchTerm: "bakery",
  },
  // Fitness, Education & Auto
  gym_fitness: {
    categoryId: "gym_fitness",
    osmFilters: ['"leisure"~"fitness_centre|sports_centre"', '"sport"="fitness"'],
    searchTerm: "gym",
  },
  school_coaching: {
    categoryId: "school_coaching",
    osmFilters: ['"amenity"~"school|college|university|library|kindergarten"'],
    searchTerm: "school",
  },
  hardware_electronics: {
    categoryId: "hardware_electronics",
    osmFilters: ['"shop"~"hardware|doityourself|electronics|computer|mobile_phone|electrical"'],
    searchTerm: "hardware",
  },
  auto_bike_repair: {
    categoryId: "auto_bike_repair",
    osmFilters: ['"shop"~"car_repair|motorcycle_repair|tyres|car|motorcycle"', '"amenity"="fuel"'],
    searchTerm: "car repair",
  },
  courier_print: {
    categoryId: "courier_print",
    osmFilters: ['"shop"~"copyshop|stationery|books"', '"amenity"~"post_office|courier"'],
    searchTerm: "stationery",
  },
  clothing_footwear: {
    categoryId: "clothing_footwear",
    osmFilters: ['"shop"~"clothes|shoes|boutique|jewelry|optician"'],
    searchTerm: "clothes",
  },
  pet_care: {
    categoryId: "pet_care",
    osmFilters: ['"shop"="pet"', '"amenity"="veterinary"'],
    searchTerm: "pet shop",
  },
  // Personal Care & Home Services
  salon_barber: { categoryId: "salon_barber", osmFilters: ['"shop"~"hairdresser|barber"'], searchTerm: "salon" },
  "salon / barber": { categoryId: "salon_barber", osmFilters: ['"shop"~"hairdresser|barber"'], searchTerm: "salon" },
  beauty_parlour: { categoryId: "beauty_parlour", osmFilters: ['"shop"~"beauty|cosmetics"'], searchTerm: "beauty parlour" },
  "beauty parlour": { categoryId: "beauty_parlour", osmFilters: ['"shop"~"beauty|cosmetics"'], searchTerm: "beauty parlour" },
  tailor: { categoryId: "tailor", osmFilters: ['"shop"="tailor"'], searchTerm: "tailor" },
  laundry_ironing: { categoryId: "laundry_ironing", osmFilters: ['"shop"~"laundry|dry_cleaning"'], searchTerm: "laundry" },
  "laundry / ironing": { categoryId: "laundry_ironing", osmFilters: ['"shop"~"laundry|dry_cleaning"'], searchTerm: "laundry" },
  carpenter: { categoryId: "carpenter", osmFilters: ['"craft"="carpenter"', '"shop"="furniture"'], searchTerm: "furniture" },
  plumber: { categoryId: "plumber", osmFilters: ['"craft"="plumber"', '"shop"="hardware"'], searchTerm: "plumber" },
  electrician: { categoryId: "electrician", osmFilters: ['"craft"~"electrician|electronics_repair"', '"shop"="electrical"'], searchTerm: "electrical" },
  ac_appliance_repair: {
    categoryId: "ac_appliance_repair",
    osmFilters: ['"shop"~"appliance|electronics|electrical|mobile_phone"'],
    searchTerm: "electronics",
  },
  "ac / appliance repair": {
    categoryId: "ac_appliance_repair",
    osmFilters: ['"shop"~"appliance|electronics|electrical|mobile_phone"'],
    searchTerm: "electronics",
  },
  // Broad catch-all
  shop: { categoryId: "other_service", osmFilters: ['"shop"'], searchTerm: "shop" },
  all_places: { categoryId: "other_service", osmFilters: ['"shop"', '"amenity"', '"craft"'], searchTerm: "shop" },
  other_service: { categoryId: "other_service", osmFilters: ['"shop"'], searchTerm: "shop" },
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
  const customQuery = String(body?.custom_query || "").trim();
  const saveAsCategory = String(body?.save_category || "").trim().toLowerCase();
  const radiusMeters = Math.min(5000, Math.max(200, Number(body?.radius_meters) || 2000));
  const limit = Math.min(100, Math.max(1, Number(body?.limit) || 30));
  const reverseGeocode = Boolean(body?.reverse_geocode);

  let mappedCat: OsmCategoryConfig;
  if (rawCat === "custom" || customQuery) {
    const safeTerm = (customQuery || rawCat).replace(/["\\]/g, "").trim();
    if (!safeTerm) {
      return NextResponse.json(
        { error: "Enter a custom keyword (e.g., bank, hospital, dentist, petrol pump, jewellery)." },
        { status: 400 }
      );
    }
    const escapedRegex = safeTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    mappedCat = {
      categoryId: saveAsCategory || "other_service",
      osmFilters: [`"name"~"${escapedRegex}",i`],
      searchTerm: safeTerm,
    };
  } else if (OSM_CATEGORY_MAP[rawCat]) {
    mappedCat = {
      ...OSM_CATEGORY_MAP[rawCat],
      categoryId: saveAsCategory || OSM_CATEGORY_MAP[rawCat].categoryId,
    };
  } else {
    // Allow passing any arbitrary keyword directly in `category`
    const safeTerm = rawCat.replace(/["\\]/g, "").trim();
    const escapedRegex = safeTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    mappedCat = {
      categoryId: saveAsCategory || "other_service",
      osmFilters: [`"name"~"${escapedRegex}",i`],
      searchTerm: safeTerm,
    };
  }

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
  const south = (lat - latDelta).toFixed(5);
  const west = (lon - lonDelta).toFixed(5);
  const north = (lat + latDelta).toFixed(5);
  const east = (lon + lonDelta).toFixed(5);
  const bbox = `${south},${west},${north},${east}`;

  const filterLines = mappedCat.osmFilters
    .flatMap((f) => [
      `  node[${f}]["name"](${bbox});`,
      `  way[${f}]["name"](${bbox});`,
    ])
    .join("\n");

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
    // Race all 3 Overpass mirrors in parallel — fastest responder wins in ~1-2s
    elements = await Promise.any(OVERPASS_ENDPOINTS.map((ep) => queryOverpass(ep)));
  } catch {
    elements = [];
  }

  // If Overpass returned 0 results or all mirrors timed out, fall back to Nominatim OSM POI search
  if (elements.length === 0) {
    sourceUsed = "nominatim";
    try {
      const fetchNom = async (q: string, bounded: boolean) => {
        const nomUrl =
          `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1` +
          `&q=${encodeURIComponent(q)}` +
          `&viewbox=${west},${north},${east},${south}` +
          (bounded ? "&bounded=1" : "") +
          `&limit=${Math.min(limit, 30)}`;
        const nomRes = await fetch(nomUrl, {
          headers: {
            Accept: "application/json",
            "User-Agent": "PuneSettleImporter/1.0 (+https://punesettle.vercel.app)",
          },
        });
        if (!nomRes.ok) return [];
        return (await nomRes.json()) as Array<{
          osm_type?: string;
          osm_id?: number;
          lat?: string;
          lon?: string;
          name?: string;
          display_name?: string;
          type?: string;
          address?: Record<string, string>;
        }>;
      };

      let nomRows = await fetchNom(mappedCat.searchTerm, true);
      if (nomRows.length === 0 && locality) {
        nomRows = await fetchNom(`${mappedCat.searchTerm}, ${locality}, Pune`, false);
      }

      elements = nomRows
        .filter((r) => Boolean(r.osm_id && (r.name || r.display_name)))
        .map((r) => {
          const osmType: "node" | "way" | "relation" =
            r.osm_type === "way" ? "way" : r.osm_type === "relation" ? "relation" : "node";
          const name = (r.name || r.display_name?.split(",")[0] || "").trim();
          const addr = r.address || {};
          return {
            type: osmType,
            id: Number(r.osm_id),
            lat: Number(r.lat),
            lon: Number(r.lon),
            tags: {
              name,
              shop: r.type || mappedCat.searchTerm,
              "addr:street": addr.road || addr.neighbourhood || "",
              "addr:suburb": addr.suburb || addr.neighbourhood || locality || "Pune",
              "addr:city": addr.city || addr.town || "Pune",
              "addr:postcode": addr.postcode || "",
              "addr:state": addr.state || "Maharashtra",
            },
          };
        });
    } catch {
      elements = [];
    }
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
    const osmKind =
      tags.amenity || tags.healthcare || tags.leisure || tags.shop || tags.craft || "local place";
    const brandNote = tags.brand ? ` (${tags.brand})` : "";
    const description = `${name}${brandNote} — ${osmKind} in ${suburb}, ${city}.`;

    // Extract public business phone / WhatsApp / email if present on OpenStreetMap
    const osmPhone = (tags.phone || tags["contact:phone"] || tags["contact:mobile"] || "").trim().slice(0, 30) || null;
    const osmWhatsapp = (tags["contact:whatsapp"] || tags.whatsapp || "").trim().slice(0, 30) || null;
    const osmEmail = (tags.email || tags["contact:email"] || "").trim().slice(0, 100) || null;
    const hasPublicContact = Boolean(osmPhone || osmWhatsapp || osmEmail);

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
      phone: osmPhone,
      whatsapp: osmWhatsapp,
      email: osmEmail,
      hide_contact: !hasPublicContact,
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
    source: sourceUsed,
    fetched: elements.length,
    inserted,
    skipped_duplicates: skippedDuplicates,
    reverse_geocoded: reverseGeocoded,
  });
}
