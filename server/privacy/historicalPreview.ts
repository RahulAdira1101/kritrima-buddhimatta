import { pool } from "../db.js";
import fs from "node:fs/promises";
import path from "node:path";

/** Metadata-only review, deliberately with no apply/delete option. "Untracked"
 * does not mean abandoned: legacy URLs can still point at saved reports. */
export async function historicalRetentionPreview() {
  const references = await pool.query(`SELECT filename AS reference FROM private_uploads
    UNION SELECT file_url AS reference FROM health_reports WHERE file_url IS NOT NULL`);
  const registered = new Set<string>();
  for (const { reference } of references.rows) {
    try {
      const url = new URL(reference, "https://metadata-only.invalid");
      registered.add(decodeURIComponent(path.posix.basename(url.pathname)));
    } catch { /* Unparseable references cannot establish ownership. */ }
  }
  let files: string[];
  try { files = await fs.readdir(path.join(process.cwd(), "uploads")); }
  catch (e: any) { if (e.code === "ENOENT") files = []; else throw e; }
  let untrackedFiles = 0, bytes = 0, otherEntries = 0;
  let oldestModified: string | null = null, newestModified: string | null = null;
  for (const filename of files) {
    if (registered.has(filename)) continue;
    const stat = await fs.lstat(path.join(process.cwd(), "uploads", filename));
    if (!stat.isFile()) { otherEntries++; continue; }
    untrackedFiles++; bytes += stat.size;
    const modified = stat.mtime.toISOString();
    if (!oldestModified || modified < oldestModified) oldestModified = modified;
    if (!newestModified || modified > newestModified) newestModified = modified;
  }
  const unownedCaches: Record<string, unknown> = {};
  for (const table of ["ai_analysis_cache", "translation_cache", "translation_tasks"]) {
    const result = await pool.query(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE created_at < now()-interval '24 hours')::int AS older_than_24h,
      min(created_at) AS oldest, max(created_at) AS newest FROM ${table} WHERE owner_key IS NULL`);
    unownedCaches[table] = result.rows[0];
  }
  return {
    generatedAt: new Date().toISOString(), dryRun: true,
    legacyUploads: { untrackedFiles, bytes, oldestModified, newestModified, otherEntries, ownershipConfirmed: false },
    unownedCaches, historicalDeletionEnabled: false,
    scope: "Current environment only. No filenames, emails, medical contents or patient identifiers are included.",
    approvalRequired: "Separate informed approval is required for legacy files and unowned caches. Saved reports and accounts are excluded; this preview is not an execution permit.",
  };
}
