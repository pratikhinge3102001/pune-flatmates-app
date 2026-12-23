# PuneSettle Admin Draft & Overpass MCP Server

Standalone TypeScript MCP server (`stdio` transport) for compliant, human-in-the-loop admin drafting and OpenStreetMap Overpass business imports.

## Compliance & Privacy Guarantees
- **Human-in-the-loop**: Imported OSM entries and parsed text drafts ALWAYS land in `pending_review` — nothing auto-publishes.
- **No scraping of restricted portals**: Uses only public OpenStreetMap (ODbL) data via Overpass API and permissioned text.
- **No live Overpass queries for end users**: Overpass is only called on-demand by Admin and cached in Supabase (`service_providers`).
- **DPDP Act-friendly**: Personal phone numbers are never exposed publicly or sent to Telegram. Imported OSM shops carry `source_type = 'osm_public'`, `is_unclaimed = true`, and an in-app **Claim or remove** option.

## Setup

1. Set these environment variables in your **Vercel / Next.js** app:
   - `ADMIN_API_SECRET` — strong random bearer token (e.g. `openssl rand -hex 32`)
   - `SUPABASE_SERVICE_ROLE_KEY` — from Supabase Dashboard → Project Settings → API
2. Install and build the isolated MCP server:
   ```bash
   cd mcp-server
   npm install
   npm run build
   ```
3. Configure your MCP client (e.g. Claude Desktop / Antigravity / Cursor):
   ```json
   {
     "mcpServers": {
       "punesettle-admin": {
         "command": "node",
         "args": ["C:/Users/prati/OneDrive/Desktop/pune-flatmates-app/mcp-server/dist/index.js"],
         "env": {
           "APP_BASE_URL": "https://punesettle.vercel.app",
           "ADMIN_API_SECRET": "your-admin-api-secret"
         }
       }
     }
   }
   ```

## Available MCP Tools
1. `import_osm_businesses(locality, category, radius_meters?, limit?, reverse_geocode?)`
2. `parse_and_draft_post(raw_text, type, source_ref?)`
3. `list_pending_drafts(type?)`
4. `approve_draft(id, type)`

## Bulk City / State-Wide Seeding Note (Geofabrik)
For one-off locality imports (1–3 km radius), the public Overpass API works well when called sparingly.
If you ever want to seed all of **Pune District** or **Maharashtra** in bulk, **do NOT spam the public Overpass API** — instead download the free daily `.osm.pbf` extract from [Geofabrik India (`india-latest.osm.pbf`)](https://download.geofabrik.de/asia/india.html), filter locally with `osmium tags-filter`, and import into Supabase in batches.
