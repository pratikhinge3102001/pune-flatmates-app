import type { SupabaseClient } from "@supabase/supabase-js";

export interface ExistingJobSnapshot {
  existingRefs: Set<string>;
  existingKeys: Set<string>;
  existingFingerprints: Set<string>;
}

export function jobContentFingerprint(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/[^\s]+/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 140);
}

/**
 * Loads existing job refs/keys/fingerprints across multiple 1,000-row pages so
 * Supabase PostgREST's default 1,000-row cap never hides older imported jobs.
 */
export async function loadExistingJobSnapshot(
  supabase: SupabaseClient,
  opts: { includeDescription?: boolean; maxRows?: number } = {}
): Promise<ExistingJobSnapshot> {
  const maxRows = opts.maxRows ?? 5000;
  const pageSize = 1000;
  const selectCols = opts.includeDescription
    ? "source_ref, title, company, description"
    : "source_ref, title, company";

  const existingRefs = new Set<string>();
  const existingKeys = new Set<string>();
  const existingFingerprints = new Set<string>();

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await supabase
      .from("jobs")
      .select(selectCols)
      .order("created_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error || !data || data.length === 0) break;

    for (const r of data as Array<{
      source_ref?: string | null;
      title?: string | null;
      company?: string | null;
      description?: string | null;
    }>) {
      if (r.source_ref) existingRefs.add(String(r.source_ref));
      if (r.title && r.company && String(r.company).toLowerCase() !== "hiring in pune") {
        existingKeys.add(`${String(r.title).trim().toLowerCase()}|${String(r.company).trim().toLowerCase()}`);
      }
      if (opts.includeDescription && r.description) {
        const fp = jobContentFingerprint(String(r.description));
        if (fp.length >= 25) existingFingerprints.add(fp);
      }
    }

    if (data.length < pageSize) break;
  }

  return { existingRefs, existingKeys, existingFingerprints };
}

/**
 * Exact indexed check against jobs.source_ref for any candidate rows before insert.
 * Immune to table size (works even with 100k+ jobs).
 */
async function filterExistingSourceRefs(
  supabase: SupabaseClient,
  rows: Record<string, unknown>[]
): Promise<{ freshRows: Record<string, unknown>[]; skipped: number }> {
  const candidateRefs = Array.from(
    new Set(
      rows
        .map((r) => (typeof r.source_ref === "string" && r.source_ref.trim() ? r.source_ref.trim() : null))
        .filter((v): v is string => Boolean(v))
    )
  );

  const alreadyInDb = new Set<string>();
  for (let i = 0; i < candidateRefs.length; i += 200) {
    const slice = candidateRefs.slice(i, i + 200);
    const { data } = await supabase.from("jobs").select("source_ref").in("source_ref", slice);
    for (const r of data || []) {
      if (r.source_ref) alreadyInDb.add(String(r.source_ref));
    }
  }

  const seenInBatch = new Set<string>();
  const freshRows: Record<string, unknown>[] = [];
  let skipped = 0;

  for (const row of rows) {
    const ref = typeof row.source_ref === "string" && row.source_ref.trim() ? row.source_ref.trim() : null;
    if (ref && (alreadyInDb.has(ref) || seenInBatch.has(ref))) {
      skipped++;
      continue;
    }
    if (ref) seenInBatch.add(ref);
    freshRows.push(row);
  }

  return { freshRows, skipped };
}

function isDuplicateKeyError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === "23505") return true;
  const msg = String(err.message || "").toLowerCase();
  return msg.includes("duplicate key") || msg.includes("idx_jobs_source_ref_unique");
}

/**
 * Safely inserts imported job batches:
 * 1) Pre-filters exact source_ref collisions against the full DB via indexed IN queries.
 * 2) Inserts in chunks of 50 with row-level fallback.
 * 3) Treats Postgres 23505 unique-index collisions as skipped duplicates, never as errors.
 */
export async function insertImportedJobsBatch(
  supabase: SupabaseClient,
  rows: Record<string, unknown>[]
): Promise<{
  inserted: number;
  skippedDuplicates: number;
  failed: number;
  firstError: string | null;
}> {
  const { freshRows, skipped: preSkipped } = await filterExistingSourceRefs(supabase, rows);

  let inserted = 0;
  let skippedDuplicates = preSkipped;
  let failed = 0;
  let firstError: string | null = null;

  for (let i = 0; i < freshRows.length; i += 50) {
    const chunk = freshRows.slice(i, i + 50);
    const { error } = await supabase.from("jobs").insert(chunk);
    if (!error) {
      inserted += chunk.length;
      continue;
    }

    // Fallback row-by-row so a single duplicate or constraint issue never blocks the rest
    for (const row of chunk) {
      const { error: rowErr } = await supabase.from("jobs").insert(row);
      if (!rowErr) {
        inserted++;
      } else if (isDuplicateKeyError(rowErr)) {
        skippedDuplicates++;
      } else {
        failed++;
        if (!firstError) firstError = rowErr.message;
      }
    }
  }

  return { inserted, skippedDuplicates, failed, firstError };
}
