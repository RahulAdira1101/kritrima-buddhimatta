import { pool } from "../db.js";
import { privacyLock } from "./consent.js";
import { removeUpload } from "./erasure.js";
import fs from "node:fs/promises";
import path from "node:path";

/** Preview is the default. Applying cleanup is restricted to NEW
 * provenance-tagged temporary data, never legacy files or saved reports. */
export async function temporaryRetention(apply = false) {
  const uploads = await pool.query(
    `SELECT p.filename,p.user_id,p.owner_key FROM private_uploads p
     WHERE p.created_at < now()-interval '24 hours'
     AND NOT EXISTS (SELECT 1 FROM health_reports r WHERE r.file_url='/api/files/'||p.filename)`,
  );
  const counts: Record<string, number> = {};
  for (const table of ["ai_analysis_cache", "translation_cache", "translation_tasks"]) {
    const result = await pool.query(`SELECT count(*)::int AS count FROM ${table} WHERE created_at < now()-interval '24 hours' AND owner_key IS NOT NULL`);
    counts[table] = result.rows[0].count;
  }
  const inactive = await pool.query(
    `SELECT count(*)::int AS count FROM users WHERE last_active_at < now()-interval '12 months'`,
  );
  const known = await pool.query("SELECT filename FROM private_uploads UNION SELECT replace(file_url,'/api/files/','') FROM health_reports WHERE file_url LIKE '/api/files/%'");
  const registered = new Set(known.rows.map(r => r.filename));
  const diskFiles = await fs.readdir(path.join(process.cwd(), "uploads")).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  const legacyUntrackedFiles = diskFiles.filter(f => !registered.has(f)).length;
  let removedUploads = 0;
  if (apply) {
    for (const upload of uploads.rows) {
      const release = await privacyLock(upload.user_id ? `privacy:user:${upload.user_id}` : `privacy:session:${upload.owner_key}`);
      try {
        const stillOrphaned = await pool.query(
          "SELECT filename FROM private_uploads WHERE filename=$1 AND NOT EXISTS(SELECT 1 FROM health_reports WHERE file_url=$2)",
          [upload.filename, `/api/files/${upload.filename}`],
        );
        if (!stillOrphaned.rowCount) continue;
        await removeUpload(upload.filename);
        await pool.query("DELETE FROM private_uploads WHERE filename=$1", [upload.filename]);
        removedUploads++;
      } finally { await release(); }
    }
    for (const table of ["ai_analysis_cache", "translation_cache", "translation_tasks"]) {
      await pool.query(`DELETE FROM ${table} WHERE created_at < now()-interval '24 hours' AND owner_key IS NOT NULL`);
    }
  }
  return {
    dryRun: !apply, expiredNewOrphanUploads: uploads.rowCount, removedUploads,
    expiredNewTemporaryRows: counts, legacyUntrackedFiles,
    inactiveAccountsRequiringWarning: inactive.rows[0].count,
    savedReportDeletionEnabled: false,
    legacyBulkDeletionEnabled: false,
    reason: "Inactivity deletion is blocked pending verified advance-warning delivery, reviewed contact and provider/backup retention limits. Legacy file purge requires separate approval.",
  };
}
