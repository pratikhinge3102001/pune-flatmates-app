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
  "Fetch public local shops/crafts from OpenStreetMap Overpass API for a Pune/PCMC locality and insert them as pending_review drafts (never live).",
  {
    locality: z.string().describe("Pune/PCMC locality name (e.g., Wakad, Baner, Kothrud, Hinjewadi Ph 1)"),
    category: z
      .string()
      .describe(
        "App service category (salon_barber, beauty_parlour, tailor, laundry_ironing, carpenter, plumber, electrician, ac_appliance_repair, shop)"
      ),
    radius_meters: z.number().int().min(200).max(5000).optional().default(2000),
    limit: z.number().int().min(1).max(100).optional().default(30),
    reverse_geocode: z.boolean().optional().default(false),
  },
  async ({ locality, category, radius_meters, limit, reverse_geocode }) => {
    const result = await callAdminApi("/api/admin/import/osm", "POST", {
      locality,
      category,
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
