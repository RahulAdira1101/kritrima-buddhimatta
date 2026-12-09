import fs from "node:fs/promises";
import path from "node:path";
import { pool } from "../db.js";
import { decryptText } from "../fieldCrypto.js";

export function uploadPath(filename: string): string {
  if (!/^[a-zA-Z0-9_.-]+$/.test(filename) || filename === "." || filename === "..") throw new Error("Invalid upload reference");
  return path.join(process.cwd(), "uploads", filename);
}

export async function removeUpload(filename: string) {
  try { await fs.unlink(uploadPath(filename)); }
  catch (error: any) { if (error.code !== "ENOENT") throw error; }
}

/** Caller must hold the account privacy lock. File removals happen before the
 * transaction: an I/O failure is reported, never falsely called successful.
 * A retry can finish DB erasure even if some files were already removed. */
export async function eraseOwnedData(userId: number, reportId?: string) {
  const user = await pool.query("SELECT email FROM users WHERE id=$1", [userId]);
  if (!user.rowCount) throw new Error("Account not found");
  const email = user.rows[0].email;
  const reports = await pool.query(
    "SELECT id,file_url FROM health_reports WHERE (user_id=$1 OR lower(email)=lower($2)) AND ($3::text IS NULL OR id=$3)",
    [userId, email, reportId ?? null],
  );
  if (reportId && !reports.rowCount) throw new Error("Report not found");
  const uploads = await pool.query("SELECT filename FROM private_uploads WHERE user_id=$1", [userId]);
  const filenames = new Set<string>(reports.rows.map(r => String(r.file_url ?? "").replace(/^\/api\/files\//, "")).filter(Boolean));
  if (!reportId) for (const upload of uploads.rows) filenames.add(upload.filename);
  for (const filename of filenames) await removeUpload(filename);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const ids = reports.rows.map(r => r.id);
    await client.query("DELETE FROM private_uploads WHERE filename=ANY($1::text[])", [[...filenames]]);
    // Never purge another patient's temporary rows as a side effect. Legacy
    // unowned caches are unreadable by new requests and need a separately
    // reviewed purge; they cannot honestly be assigned to a specific user.
    await client.query("DELETE FROM ai_analysis_cache WHERE processing_consent_id IN (SELECT id FROM privacy_consents WHERE user_id=$1)", [userId]);
    await client.query("DELETE FROM translation_cache WHERE processing_consent_id IN (SELECT id FROM privacy_consents WHERE user_id=$1)", [userId]);
    await client.query("DELETE FROM translation_tasks WHERE processing_consent_id IN (SELECT id FROM privacy_consents WHERE user_id=$1)", [userId]);
    await client.query("DELETE FROM appointments WHERE report_id=ANY($1::text[])", [ids]);
    await client.query("DELETE FROM health_reports WHERE id=ANY($1::text[])", [ids]);
    await client.query("DELETE FROM diet_progress WHERE lower(patient_email)=lower($1) AND NOT EXISTS (SELECT 1 FROM diet_charts WHERE lower(patient_email)=lower($1))", [email]);
    if (!reportId) {
      await client.query("DELETE FROM appointments WHERE lower(patient_email)=lower($1)", [email]);
      await client.query("DELETE FROM diet_progress WHERE lower(patient_email)=lower($1)", [email]);
      await client.query("DELETE FROM password_reset_tokens WHERE lower(email)=lower($1)", [email]);
      // Verifications signed by an erased operator must not prevent erasure.
      await client.query("DELETE FROM guardian_verifications WHERE verified_by=$1", [userId]);
      await client.query("DELETE FROM patient_profiles WHERE user_id=$1", [userId]);
      await client.query("DELETE FROM session WHERE (sess->>'userId')::text=$1 OR lower(sess->>'email')=lower($2)", [String(userId), email]);
      await client.query("DELETE FROM users WHERE id=$1", [userId]);
    }
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}

/** A download for the authenticated account, not a database dump. */
export async function exportOwnedData(userId: number) {
  const { rows: accounts } = await pool.query("SELECT id,email,created_at,email_reminders_enabled FROM users WHERE id=$1", [userId]);
  if (!accounts[0]) throw new Error("Account not found");
  const email = accounts[0].email;
  const { getHealthReportsByEmail, getProfilesByUserId, getDietProgress } = await import("../storage.js");
  const reports = await getHealthReportsByEmail(email);
  // The account export must not contain legacy password hashes, session IDs,
  // reset tokens, encryption keys or raw provider failure messages.
  const safeReports = reports.map((r: any) => {
    const { password_hash, analysis_error, ...safe } = r;
    return safe;
  });
  const profiles = await getProfilesByUserId(userId);
  const appointments = await pool.query("SELECT * FROM appointments WHERE lower(patient_email)=lower($1)", [email]);
  const charts = await pool.query("SELECT d.* FROM diet_charts d JOIN health_reports r ON r.id=d.report_id WHERE r.user_id=$1 OR lower(r.email)=lower($2)", [userId, email]);
  const sims = await pool.query("SELECT * FROM simulation_runs WHERE user_id=$1", [userId]);
  const { decryptJson } = await import("../fieldCrypto.js");
  return {
    exportedAt: new Date().toISOString(), account: accounts[0], reports: safeReports, profiles,
    appointments: appointments.rows.map(r => ({ ...r, patient_name: decryptText(r.patient_name), patient_phone: decryptText(r.patient_phone), notes: decryptText(r.notes) })),
    dietCharts: charts.rows.map(r => ({ ...r, chart_data: decryptJson(r.chart_data) })),
    dietProgress: await getDietProgress(email),
    simulations: sims.rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k.endsWith("_data") || k === "simulation_in_progress" || k === "interrogate_history" ? decryptJson(v) : v]))),
  };
}
