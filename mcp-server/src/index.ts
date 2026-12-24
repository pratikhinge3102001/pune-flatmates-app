import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const APP_BASE_URL = (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const ADMIN_API_SECRET = process.env.ADMIN_API_SECRET?.trim() || "";

async function callAdminApi(
  path: string,
  method: "GET" | "POST",
  body?: Record<string, unknown>
): Promise<unknown> {
  if (!ADMIN_API_SECRET) {
    throw new Error("ADMIN_API_SECRET environment variable is required.");
  }

  const res = await fetch(`${APP_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${ADMIN_API_SECRET}`,
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
    },
    ...(method === "POST" ? { body: JSON.stringify(body || {}) } : {}),
  });

  const text = await res.text();
  let json: unknown = text;
  try {
    json = JSON.parse(text);
  } catch {
    // keep text
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${typeof json === "string" ? json : JSON.stringify(json)}`);
  }

  return json;
}

const server = new McpServer({
  name: "punesettle-admin-mcp",
  version: "1.0.0",
});

server.tool(
  "import_osm_businesses",
  "Fetch public local shops/banks/hospitals/services from OpenStreetMap Overpass API for any Pune/PCMC locality and insert them as pending_review drafts (never live).",
  {
    locality: z.string().describe("Pune/PCMC locality name (e.g., Wakad, Baner, Kothrud, Hinjewadi Ph 1)"),
    category: z
      .string()
      .describe(
        "App service category (hospital_clinic, pharmacy, bank_atm, grocery_supermarket, restaurant_cafe, bakery_dairy, gym_fitness, school_coaching, hardware_electronics, auto_bike_repair, courier_print, clothing_footwear, pet_care, salon_barber, beauty_parlour, tailor, laundry_ironing, carpenter, plumber, electrician, ac_appliance_repair, shop, all_places, custom)"
      ),
    custom_query: z.string().optional().describe("Custom keyword when category='custom' (e.g., 'dentist', 'HDFC bank', 'petrol pump')"),
    radius_meters: z.number().int().min(200).max(5000).optional().default(2000),
    limit: z.number().int().min(1).max(100).optional().default(30),
    reverse_geocode: z.boolean().optional().default(false),
  },
  async ({ locality, category, custom_query, radius_meters, limit, reverse_geocode }) => {
    const result = await callAdminApi("/api/admin/import/osm", "POST", {
      locality,
      category,
      custom_query,
      radius_meters,
      limit,
      reverse_geocode,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  "import_osm_pgs",
  "Fetch public PGs, Hostels, and Dormitories from OpenStreetMap (Overpass/Nominatim) for any Pune/PCMC locality and save as pending_review PG drafts.",
  {
    locality: z.string().describe("Pune/PCMC locality name (e.g., Wakad, Hinjewadi, Baner, Viman Nagar, Kharadi)"),
    custom_query: z.string().optional().describe("Optional custom keyword (e.g., 'girls hostel', 'Zolo', 'Stanza')"),
    radius_meters: z.number().int().min(300).max(5000).optional().default(3000),
    limit: z.number().int().min(1).max(100).optional().default(25),
  },
  async ({ locality, custom_query, radius_meters, limit }) => {
    const result = await callAdminApi("/api/admin/import/osm-pgs", "POST", {
      locality,
      custom_query,
      radius_meters,
      limit,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  "import_telegram_rooms",
  "Fetch recent Flat, PG, and Flatmate posts from a public Telegram channel (t.me/s/<channel>), run AI scam pre-moderation, deduplicate, and save as pending_review drafts.",
  {
    channel: z.string().describe("Public Telegram channel username or URL (e.g., pune_flatmates or https://t.me/s/pune_flatmates)"),
    limit: z.number().int().min(1).max(30).optional().default(15),
  },
  async ({ channel, limit }) => {
    const result = await callAdminApi("/api/admin/import/telegram-rooms", "POST", {
      channel,
      limit,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  "import_geoapify_places",
  "Fetch public shops, hospitals, banks, services, or PGs/hostels from Geoapify Places API (free 3,000 req/day) with phone/email when available and save as pending_review drafts.",
  {
    locality: z.string().describe("Pune/PCMC locality name (e.g., Wakad, Baner, Kothrud, Hinjewadi)"),
    category: z.string().describe("App category (hospital_clinic, pharmacy, bank_atm, grocery_supermarket, restaurant_cafe, salon_barber, pg, shop, etc.)"),
    target: z.enum(["service", "pg"]).optional().default("service").describe("Save into services ('service') or PG listings ('pg')"),
    radius_meters: z.number().int().min(300).max(5000).optional().default(2500),
    limit: z.number().int().min(1).max(100).optional().default(30),
  },
  async ({ locality, category, target, radius_meters, limit }) => {
    const result = await callAdminApi("/api/admin/import/geoapify", "POST", {
      locality,
      category,
      target,
      radius_meters,
      limit,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  "import_foursquare_places",
  "Fetch public shops, clinics, banks, services, or PGs/hostels from Foursquare Places API (includes phone, email, website, timings) and save as pending_review drafts.",
  {
    locality: z.string().describe("Pune/PCMC locality name (e.g., Wakad, Baner, Kothrud, Hinjewadi)"),
    category: z.string().describe("App category or search term"),
    custom_query: z.string().optional().describe("Optional custom search keyword (e.g., 'dentist', 'girls PG', 'HDFC bank')"),
    target: z.enum(["service", "pg"]).optional().default("service").describe("Save into services ('service') or PG listings ('pg')"),
    radius_meters: z.number().int().min(300).max(5000).optional().default(2500),
    limit: z.number().int().min(1).max(50).optional().default(25),
  },
  async ({ locality, category, custom_query, target, radius_meters, limit }) => {
    const result = await callAdminApi("/api/admin/import/foursquare", "POST", {
      locality,
      category,
      custom_query,
      target,
      radius_meters,
      limit,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  "parse_and_draft_post",
  "Parse permissioned WhatsApp/Telegram text into a privacy-stripped, AI-pre-moderated pending_review draft.",
  {
    raw_text: z.string().min(10).describe("Permissioned room, PG, or service text"),
    type: z.enum(["room", "service"]).describe("Draft type: room or service"),
    source_ref: z.string().optional().describe("Optional provenance link/reference"),
  },
  async ({ raw_text, type, source_ref }) => {
    const result = await callAdminApi("/api/admin/import/draft-text", "POST", {
      raw_text,
      type,
      source_ref,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  "list_pending_drafts",
  "List pending room and/or service drafts awaiting human admin review, including AI risk levels and reasons.",
  {
    type: z.enum(["room", "service"]).optional().describe("Optional filter: room or service"),
  },
  async ({ type }) => {
    const qs = type ? `?type=${encodeURIComponent(type)}` : "";
    const result = await callAdminApi(`/api/admin/drafts${qs}`, "GET");
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.tool(
  "approve_draft",
  "Explicitly approve a pending room or service draft (publishes live and triggers optional privacy-safe Telegram broadcast).",
  {
    id: z.union([z.string(), z.number()]).describe("Draft ID (number for room, UUID string for service)"),
    type: z.enum(["room", "service"]).describe("Draft type: room or service"),
  },
  async ({ id, type }) => {
    const result = await callAdminApi("/api/admin/drafts/approve", "POST", { id, type });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("MCP Server fatal error:", err);
  process.exit(1);
});
