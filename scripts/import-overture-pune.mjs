#!/usr/bin/env node
/**
 * PuneSettle — Free Overture Maps Places Importer (Pune & PCMC)
 *
 * Pulls public businesses, shops, hospitals, banks & PGs WITH phone numbers
 * and websites/socials from Overture Maps Open Data (Meta + Microsoft + TomTom + AWS)
 * and posts them as `pending_review` drafts to your PuneSettle Admin API.
 *
 * Prerequisites (free, no API key, no credit card):
 *   1. Install DuckDB CLI (https://duckdb.org/docs/installation/):
 *        winget install DuckDB.cli    (Windows)
 *        brew install duckdb          (macOS)
 *   2. Ensure `.env.local` has ADMIN_API_SECRET set.
 *
 * Usage:
 *   node scripts/import-overture-pune.mjs --limit 100
 *   node scripts/import-overture-pune.mjs --category salon --limit 50 --url https://punesettle.vercel.app
 *   node scripts/import-overture-pune.mjs --category hostel --target pg --limit 50
 *   node scripts/import-overture-pune.mjs --phones-only --limit 100
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const idx = trimmed.indexOf("=");
    out[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return out;
}

const args = process.argv.slice(2);
function getArg(flag, fallback = "") {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const hasFlag = (flag) => args.includes(flag);

const env = { ...loadEnvLocal(), ...process.env };
const baseUrl = (getArg("--url", env.NEXT_PUBLIC_SITE_URL || "https://punesettle.vercel.app")).replace(/\/+$/, "");
const secret = env.ADMIN_API_SECRET;
const limit = Math.min(200, Math.max(1, Number(getArg("--limit", "100")) || 100));
const categoryFilter = getArg("--category", "").trim().toLowerCase().replace(/[^a-z0-9_ |]/g, "");
const matchTerms = getArg("--match", "").trim().toLowerCase().replace(/[^a-z0-9_ ,|]/g, "");
const saveCategory = getArg("--save-category", "").trim();
const target = getArg("--target", "auto");
const outFile = getArg("--out", "").trim();
const phonesOnly = hasFlag("--phones-only");

async function resolveLatestRelease() {
  const explicit = getArg("--release", "").trim();
  if (explicit) return explicit;
  try {
    const r = await fetch("https://stac.overturemaps.org/catalog.json");
    if (r.ok) {
      const j = await r.json();
      if (j.latest) return String(j.latest);
    }
  } catch {
    // fallback
  }
  return "2026-12-16.0";
}

function findDuckDbBin() {
  const localAppData = process.env.LOCALAPPDATA || "";
  const linkPath = path.join(localAppData, "Microsoft", "WinGet", "Links", "duckdb.exe");
  if (fs.existsSync(linkPath)) return linkPath;
  const pkgRoot = path.join(localAppData, "Microsoft", "WinGet", "Packages");
  if (fs.existsSync(pkgRoot)) {
    for (const dir of fs.readdirSync(pkgRoot)) {
      if (dir.toLowerCase().startsWith("duckdb.cli")) {
        const candidate = path.join(pkgRoot, dir, "duckdb.exe");
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return "duckdb";
}

const release = await resolveLatestRelease();

// Default bounding box covers Pune & PCMC (Wakad, Hinjewadi, Baner, Kothrud, Kharadi, Viman Nagar, Pimpri-Chinchwad)
const bbox = getArg("--bbox", "73.70,18.42,74.00,18.70").split(",").map(Number);
const [xmin, ymin, xmax, ymax] = bbox.length === 4 ? bbox : [73.7, 18.42, 74.0, 18.7];

if (!secret) {
  console.error("Error: ADMIN_API_SECRET is missing in .env.local or environment.");
  process.exit(1);
}

const whereClauses = [
  `bbox.xmin >= ${xmin} AND bbox.xmax <= ${xmax}`,
  `bbox.ymin >= ${ymin} AND bbox.ymax <= ${ymax}`,
  `names.primary IS NOT NULL`,
];
if (phonesOnly) {
  whereClauses.push(`phones IS NOT NULL AND len(phones) > 0`);
}
if (categoryFilter) {
  whereClauses.push(`lower(coalesce(taxonomy."primary", basic_category, '')) LIKE '%${categoryFilter}%'`);
}
if (matchTerms) {
  const parts = matchTerms
    .split(/[,|]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (parts.length > 0) {
    const orSql = parts
      .map(
        (t) =>
          `(lower(coalesce(names."primary", '')) LIKE '%${t}%' OR lower(coalesce(taxonomy."primary", basic_category, '')) LIKE '%${t}%')`
      )
      .join(" OR ");
    whereClauses.push(`(${orSql})`);
  }
}

const sql = `
INSTALL spatial;
LOAD spatial;
INSTALL httpfs;
LOAD httpfs;
SET s3_region='us-west-2';

SELECT
  id,
  names."primary" AS name,
  coalesce(taxonomy."primary", basic_category) AS category,
  phones,
  emails,
  websites,
  socials,
  addresses[1].freeform AS address,
  addresses[1].locality AS locality,
  addresses[1].postcode AS postcode,
  ST_Y(geometry) AS lat,
  ST_X(geometry) AS lon
FROM read_parquet('s3://overturemaps-us-west-2/release/${release}/theme=places/type=place/*', filename=true, hive_partitioning=1)
WHERE ${whereClauses.join(" AND ")}
LIMIT ${limit};
`;

console.log(`Querying Overture Maps (${release}) for Pune & PCMC bbox [${xmin},${ymin},${xmax},${ymax}]...`);

let rawJson;
const duckBin = findDuckDbBin();
try {
  rawJson = execFileSync(duckBin, ["-json", "-c", sql], {
    encoding: "utf8",
    maxBuffer: 25 * 1024 * 1024,
  });
} catch (err) {
  console.error("Failed to run DuckDB CLI. Make sure DuckDB is installed (`winget install DuckDB.cli` or `brew install duckdb`).");
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

const jsonStart = rawJson.indexOf("[");
const records = JSON.parse(jsonStart >= 0 ? rawJson.slice(jsonStart) : "[]");
console.log(`Fetched ${records.length} Overture place(s).`);

if (outFile) {
  fs.writeFileSync(outFile, JSON.stringify(records, null, 2), "utf8");
  console.log(`Saved JSON export to ${outFile}`);
}

if (records.length === 0) {
  process.exit(0);
}

console.log(`Posting to ${baseUrl}/api/admin/import/overture...`);

const res = await fetch(`${baseUrl}/api/admin/import/overture`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${secret}`,
  },
  body: JSON.stringify({
    target,
    ...(saveCategory ? { category: saveCategory } : {}),
    records,
  }),
});

const result = await res.json();
console.log("Response:", JSON.stringify(result, null, 2));
