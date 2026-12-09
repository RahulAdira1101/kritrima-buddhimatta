import { db, pool } from "./db.js";
import { healthReports, reportFindings, appointments, passwordResetTokens, dietCharts, dietProgress, aiAnalysisCache, users, simulationRuns, patientProfiles, translationCache, translationTasks } from "../shared/schema.js";
import { eq, desc, and, or, gt, lt, inArray, isNull, isNotNull, sql } from "drizzle-orm";
import { consentStillActive } from "./privacy/consent.js";
import type { HealthReport, InsertHealthReport, Appointment, InsertAppointment, PasswordResetToken, DietChart, DietProgressRecord, SimulationRun, PatientProfile, InsertPatientProfile, TranslationTask } from "../shared/schema.js";
import type { Json } from "drizzle-orm";
import { encryptText, decryptText, encryptJson, decryptJson } from "./fieldCrypto.js";
import { normalizeName } from "./lib/identityMatch.js";

// ── Encryption helpers ────────────────────────────────────────────────────────

/**
 * Encrypt sensitive text/JSONB fields before writing to the database.
 * Fields used as query predicates (email, file_url, id) are NOT encrypted so
 * that WHERE clauses continue to work without a full-table scan.
 */
function encryptReport(data: Partial<InsertHealthReport>): Partial<InsertHealthReport> {
  return {
    ...data,
    patient_name: encryptText(data.patient_name) as string | undefined | null,
    patient_age: encryptText(data.patient_age) as string | undefined | null,
    first_name: encryptText(data.first_name) as string | undefined | null,
    last_name: encryptText(data.last_name) as string | undefined | null,
    lab_provider: encryptText(data.lab_provider) as string | undefined | null,
    referred_by_doctor: encryptText(data.referred_by_doctor) as string | undefined | null,
    analysis_data: data.analysis_data !== undefined ? encryptJson(data.analysis_data) as Json : undefined,
    key_insights: data.key_insights !== undefined ? encryptJson(data.key_insights) as Json : undefined,
    analysis_raw_text: data.analysis_raw_text !== undefined ? encryptText(data.analysis_raw_text) as string | null : undefined,
    // identity_review carries the extracted patient name in its `reasons`
    // text — same sensitivity as patient_name, so it gets the same treatment.
    identity_review: data.identity_review !== undefined ? encryptJson(data.identity_review) as Json : undefined,
  };
}

/** Decrypt sensitive fields after reading from the database. */
function decryptReport(report: HealthReport): HealthReport {
  return {
    ...report,
    patient_name: decryptText(report.patient_name) as string | null,
    patient_age: decryptText(report.patient_age) as string | null,
    first_name: decryptText(report.first_name) as string | null,
    last_name: decryptText(report.last_name) as string | null,
    lab_provider: decryptText(report.lab_provider) as string | null,
    referred_by_doctor: decryptText(report.referred_by_doctor) as string | null,
    analysis_data: decryptJson(report.analysis_data),
    key_insights: decryptJson(report.key_insights),
    analysis_raw_text: decryptText(report.analysis_raw_text) as string | null,
    identity_review: decryptJson(report.identity_review),
  };
}

// ── Patient profiles (family members under one account) ───────────────────────

/** Profile name/relationship are PII — encrypted at rest like every other
 * patient identifier in this app. normalized_name is derived from plaintext
 * before encryption and only ever compared in JS (never in a SQL WHERE), so
 * encrypting it too costs nothing. */
function encryptProfile(data: Partial<InsertPatientProfile>): Partial<InsertPatientProfile> {
  return {
    ...data,
    display_name: data.display_name !== undefined ? (encryptText(data.display_name) as string) : undefined,
    normalized_name: data.normalized_name !== undefined ? (encryptText(data.normalized_name) as string) : undefined,
  };
}

function decryptProfile(profile: PatientProfile): PatientProfile {
  return {
    ...profile,
    display_name: decryptText(profile.display_name) as string,
    normalized_name: decryptText(profile.normalized_name) as string,
  };
}

export async function createPatientProfile(data: InsertPatientProfile): Promise<PatientProfile> {
  const encrypted = encryptProfile(data) as InsertPatientProfile;
  const [row] = await db.insert(patientProfiles).values(encrypted).returning();
  return decryptProfile(row);
}

export async function getProfilesByUserId(userId: number): Promise<PatientProfile[]> {
  const rows = await db
    .select()
    .from(patientProfiles)
    .where(eq(patientProfiles.user_id, userId))
    .orderBy(desc(patientProfiles.is_primary), patientProfiles.created_at);
  return rows.map(decryptProfile);
}

export async function getProfileById(id: number): Promise<PatientProfile | null> {
  const [row] = await db.select().from(patientProfiles).where(eq(patientProfiles.id, id)).limit(1);
  return row ? decryptProfile(row) : null;
}

/** Ownership-checked fetch — returns null (not the row) if the profile does not belong to userId. */
export async function getOwnedProfile(id: number, userId: number): Promise<PatientProfile | null> {
  const profile = await getProfileById(id);
  return profile && profile.user_id === userId ? profile : null;
}

/** Records a profile's sex the first time a confidently-matched report states
 * it — only ever fills a null, never overwrites an existing value. */
export async function recordProfileSex(id: number, sex: string): Promise<void> {
  await db
    .update(patientProfiles)
    .set({ sex, updated_at: new Date() })
    .where(and(eq(patientProfiles.id, id), isNull(patientProfiles.sex)));
}

/** Explicitly sets (or clears) a profile's sex — used when the user
 * sets/corrects the value from the profile UI. Unlike recordProfileSex,
 * this overwrites any existing value, including auto-learned ones. */
export async function setProfileSex(id: number, sex: string | null): Promise<void> {
  await db
    .update(patientProfiles)
    .set({ sex, updated_at: new Date() })
    .where(eq(patientProfiles.id, id));
}

/** Updates editable profile fields (name, relationship, approxAge, sex).
 * Name is re-encrypted on the way in — uses the same encryptProfile helper
 * as createPatientProfile.  Pass only the fields you want to change.
 *
 * IMPORTANT: null is passed through explicitly so Drizzle writes NULL to the
 * column (clearing it). Using `?? undefined` would convert null → undefined
 * and Drizzle would silently skip that column, leaving the old value in place. */
export async function updatePatientProfile(
  id: number,
  patch: {
    displayName?: string;
    relationship?: string;
    approxAge?: number | null;
    sex?: string | null;
  },
): Promise<void> {
  // Encrypt name fields the same way createPatientProfile does.
  const nameRaw: Partial<InsertPatientProfile> = {};
  if (patch.displayName !== undefined) {
    nameRaw.display_name = patch.displayName;
    // Use the same canonical normalizeName (NFKD + accent strip + whitespace
    // collapse) that createPatientProfile and identity matching use, so that
    // report-to-profile matching continues to work after a name is edited.
    nameRaw.normalized_name = normalizeName(patch.displayName);
  }
  const encryptedNames = encryptProfile(nameRaw);

  // Build the final set payload.  Use a plain object so we can hold null for
  // nullable columns without fighting the InsertPatientProfile type.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setPayload: Record<string, any> = {
    ...encryptedNames,
    updated_at: new Date(),
  };
  if (patch.relationship !== undefined) setPayload.relationship = patch.relationship;
  // Pass null explicitly — undefined would be omitted by Drizzle.
  if (patch.approxAge !== undefined) setPayload.approx_age = patch.approxAge;
  if (patch.sex !== undefined) setPayload.sex = patch.sex;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await db.update(patientProfiles).set(setPayload as any).where(eq(patientProfiles.id, id));
}

export async function dismissMixedWarning(id: number): Promise<void> {
  await db.update(patientProfiles).set({ mixed_warning_dismissed: true, updated_at: new Date() }).where(eq(patientProfiles.id, id));
}

export async function getHealthReportsByProfileId(profileId: number): Promise<HealthReport[]> {
  const rows = await db.select().from(healthReports).where(eq(healthReports.profile_id, profileId)).orderBy(desc(healthReports.created_at));
  return rows.map(decryptReport);
}

/** Reports for a user that were never resolved into a profile (identity match
 * came back different_person, or predate this feature and the lazy backfill
 * couldn't confidently place them). Used to drive the "sort them out" prompt. */
export async function getUnassignedReportsByUserId(userId: number): Promise<HealthReport[]> {
  const rows = await db
    .select()
    .from(healthReports)
    .where(and(eq(healthReports.user_id, userId), isNull(healthReports.profile_id)))
    .orderBy(desc(healthReports.created_at));
  return rows.map(decryptReport);
}

export async function assignReportToProfile(reportId: string, profileId: number): Promise<HealthReport | null> {
  const [row] = await db
    .update(healthReports)
    .set({ profile_id: profileId, identity_review: null, updated_at: new Date() })
    .where(eq(healthReports.id, reportId))
    .returning();
  return row ? decryptReport(row) : null;
}

export async function saveHealthReport(data: InsertHealthReport): Promise<HealthReport> {
  // Honor a caller-supplied id (callers generate one up front so they can
  // reference the same id — e.g. as a credit-transaction reference_id —
  // before this insert runs); only generate one here as a fallback for
  // callers that don't supply one.
  const id = data.id ?? crypto.randomUUID();
  const encrypted = encryptReport(data) as InsertHealthReport;
  try {
    const [report] = await db.insert(healthReports).values({ ...encrypted, id }).returning();
    return decryptReport(report);
  } catch (err: any) {
    // A caller-supplied id lets two requests legitimately reuse the same
    // paid-for extra_report charge (see verifyOrChargeExtraReport in
    // routes.ts) — e.g. a client retry/double-submit after a slow response.
    // If that id already exists, the *first* request already persisted the
    // report the charge paid for; treat this as success and return that
    // existing row rather than erroring, so the caller's refund-on-failure
    // logic never fires and mistakenly refunds a charge that already
    // bought something real for the other request.
    if ((err?.code === "23505" || err?.cause?.code === "23505") && data.id) {
      const existing = await getHealthReportById(data.id);
      if (existing) return existing;
    }
    throw err;
  }
}

// ── AI analysis cache (content-addressed) ─────────────────────────────────────

export async function getCachedAnalysis(contentHash: string): Promise<any | null> {
  try {
    const [row] = await db.select().from(aiAnalysisCache).where(and(eq(aiAnalysisCache.content_hash, contentHash), gt(aiAnalysisCache.created_at, new Date(Date.now() - 86_400_000)), isNotNull(aiAnalysisCache.owner_key))).limit(1);
    // Cached medical analysis is encrypted at rest, matching health_reports.
    return row ? decryptJson(row.result) : null;
  } catch (err) {
    // A missing table or decrypt failure must never block analysis — just skip
    // the cache and let the caller regenerate.
    console.error("getCachedAnalysis failed (falling through to regenerate):", err);
    return null;
  }
}

export async function putCachedAnalysis(contentHash: string, result: any, ownerKey?: string, consentId?: string): Promise<void> {
  if (!ownerKey || !consentId || !await consentStillActive(consentId)) return;
  try {
    await db
      .insert(aiAnalysisCache)
      .values({ content_hash: contentHash, result: encryptJson(result) as Json, owner_key: ownerKey, processing_consent_id: consentId })
      .onConflictDoUpdate({
        target: aiAnalysisCache.content_hash,
        set: { result: encryptJson(result) as Json, created_at: new Date(), owner_key: ownerKey, processing_consent_id: consentId },
      });
  } catch (err) {
    console.error("putCachedAnalysis failed (analysis still returned to user):", err);
  }
}

export async function saveReportFindings(findings: any[], reportId: string): Promise<void> {
  if (findings.length === 0) return;
  const rows = findings.map((f) => ({
    id: crypto.randomUUID(),
    report_id: reportId,
    parameter: encryptText(f.parameter),
    value: encryptText(f.value),
    normal_range: encryptText(f.normalRange || f.normal_range),
    status: f.status,
    explanation: encryptText(f.explanation),
    precautions: encryptJson(f.precautions || []) as Json,
    diet_recommendations: encryptJson(f.diet || f.diet_recommendations || []) as Json,
    risks: encryptJson(f.risks || []) as Json,
    future_analysis: encryptText(f.futureAnalysis || f.future_analysis || ""),
    severity_tag: f.severityTag || f.severity_tag || null,
  }));
  await db.insert(reportFindings).values(rows);
}

export async function getHealthReports(limit?: number): Promise<HealthReport[]> {
  const query = db.select().from(healthReports).orderBy(desc(healthReports.created_at));
  const rows = limit ? await query.limit(limit) : await query;
  return rows.map(decryptReport);
}

export async function getHealthReportsByEmail(email: string): Promise<HealthReport[]> {
  const rows = await db.select().from(healthReports).where(eq(healthReports.email, email)).orderBy(desc(healthReports.created_at));
  return rows.map(decryptReport);
}

/** Same as getHealthReportsByEmail, but additionally scoped to one family
 * profile — the primary guard against trend/history comparisons silently
 * mixing two different people's reports. */
export async function getHealthReportsByEmailAndProfile(email: string, profileId: number): Promise<HealthReport[]> {
  const rows = await db
    .select()
    .from(healthReports)
    .where(and(eq(healthReports.email, email), eq(healthReports.profile_id, profileId)))
    .orderBy(desc(healthReports.created_at));
  return rows.map(decryptReport);
}

export async function emailExists(email: string): Promise<boolean> {
  const [row] = await db
    .select({ id: healthReports.id })
    .from(healthReports)
    .where(eq(healthReports.email, email.toLowerCase().trim()))
    .limit(1);
  return !!row;
}

export async function getHealthReportById(id: string): Promise<HealthReport | null> {
  const [report] = await db.select().from(healthReports).where(eq(healthReports.id, id));
  return report ? decryptReport(report) : null;
}

export async function getHealthReportByFileUrl(fileUrl: string): Promise<HealthReport | null> {
  const [report] = await db.select().from(healthReports).where(eq(healthReports.file_url, fileUrl)).limit(1);
  return report ? decryptReport(report) : null;
}

export async function deleteHealthReport(id: string): Promise<boolean> {
  await db.delete(healthReports).where(eq(healthReports.id, id));
  return true;
}

// ── Decoupled analysis queue ────────────────────────────────────────────────

export const MAX_ANALYSIS_ATTEMPTS = 5;

/** Every field the background processor needs to (re)run analysis for a
 * queued report, decrypted. */
export async function getReportForAnalysis(id: string): Promise<HealthReport | null> {
  return getHealthReportById(id);
}

/** Marks a report "processing" and returns its incremented attempt count, so
 * the caller can decide whether this is the final allowed attempt.
 *
 * Returns `null` if the row is no longer eligible (already "complete" or
 * "failed") — this is the guard that stops a report from being resurrected
 * out of a terminal state. Without it, a concurrent/replayed processor
 * (immediate fire-and-forget racing the sweep cron) that read the row
 * *before* another processor's call had finalized it as "failed" would
 * otherwise unconditionally overwrite that terminal status back to
 * "processing", letting the report fail (and its extra_report credit be
 * refunded) a second time. The `analysis_attempts` increment is done as a
 * single atomic SQL expression, not a separate read-then-write, so two
 * genuinely concurrent callers that both pass the WHERE guard still get
 * distinct attempt numbers rather than racing to the same one.
 *
 * Claiming is exclusive: a row already "processing" can only be re-claimed
 * once its last attempt is stale (a previous run presumably crashed
 * mid-flight — same cutoff `getSweepableReportIds` uses to decide whether to
 * resweep a "processing" row). This stops a live, non-stale "processing"
 * row from being claimed a second time by an overlapping fire-and-forget
 * call or sweep pass, which would otherwise let two processors run the same
 * analysis concurrently and race on completion/failure. */
export async function markReportProcessing(id: string): Promise<number | null> {
  const staleProcessingCutoff = new Date(Date.now() - 5 * 60 * 1000);
  const [row] = await db
    .update(healthReports)
    .set({
      analysis_status: "processing",
      analysis_attempts: sql`${healthReports.analysis_attempts} + 1`,
      analysis_last_attempt_at: new Date(),
      updated_at: new Date(),
    })
    .where(
      and(
        eq(healthReports.id, id),
        or(
          eq(healthReports.analysis_status, "queued"),
          and(
            eq(healthReports.analysis_status, "processing"),
            or(isNull(healthReports.analysis_last_attempt_at), lt(healthReports.analysis_last_attempt_at, staleProcessingCutoff)),
          ),
        ),
      ),
    )
    .returning({ attempts: healthReports.analysis_attempts });
  return row ? row.attempts : null;
}

export async function markReportComplete(
  id: string,
  ownedAttempts: number,
  analysisData: any,
  keyInsights: string[] | undefined,
  provider: string | undefined,
  patientFields: {
    patient_name?: string;
    patient_age?: string;
    report_date?: string | null;
    lab_provider?: string;
    referred_by_doctor?: string;
    ai_accuracy_percentage?: number;
    profile_id?: number | null;
    identity_review?: Record<string, unknown> | null;
  },
): Promise<boolean> {
  // Only transition out of an active state ("queued"/"processing") — never
  // out of a terminal one — AND only if `analysis_attempts` still equals
  // the value this caller was handed by markReportProcessing. That value is
  // this call's lease/version token: `markReportProcessing` bumps it
  // atomically on every successful claim (fresh or stale-recovered), so if
  // a *different* worker has since claimed the row (e.g. this worker was
  // wrongly judged stale and replaced while still running), the attempts
  // column will have moved on and this stale worker's finalize call will
  // correctly no-op instead of finalizing someone else's in-flight attempt.
  // Returns whether *this* call performed the transition, so the caller
  // knows whether it actually won ownership of the report and should go on
  // to persist findings for it.
  const updated = await db
    .update(healthReports)
    .set({
      analysis_status: "complete",
      analysis_provider: provider ?? null,
      analysis_error: null,
      analysis_data: encryptJson(analysisData) as Json,
      key_insights: keyInsights !== undefined ? (encryptJson(keyInsights) as Json) : undefined,
      // Raw text is only needed until analysis succeeds — clear it once we
      // have a durable result, to minimise how long extracted report text
      // sits around in the database.
      analysis_raw_text: null,
      patient_name: patientFields.patient_name !== undefined ? (encryptText(patientFields.patient_name) as string | null) : undefined,
      patient_age: patientFields.patient_age !== undefined ? (encryptText(patientFields.patient_age) as string | null) : undefined,
      report_date: patientFields.report_date as any,
      lab_provider: patientFields.lab_provider !== undefined ? (encryptText(patientFields.lab_provider) as string | null) : undefined,
      referred_by_doctor: patientFields.referred_by_doctor !== undefined ? (encryptText(patientFields.referred_by_doctor) as string | null) : undefined,
      ai_accuracy_percentage: patientFields.ai_accuracy_percentage,
      profile_id: patientFields.profile_id !== undefined ? patientFields.profile_id : undefined,
      identity_review: patientFields.identity_review !== undefined ? (encryptJson(patientFields.identity_review) as Json) : undefined,
      updated_at: new Date(),
    })
    .where(
      and(
        eq(healthReports.id, id),
        inArray(healthReports.analysis_status, ["queued", "processing"]),
        eq(healthReports.analysis_attempts, ownedAttempts),
      ),
    )
    .returning({ id: healthReports.id });
  return updated.length > 0;
}

/** Analysis failed on this attempt. Reverts to "queued" for another sweep
 * pass unless attempts are exhausted, in which case it's marked "failed" and
 * left for a human/support path — never retried forever.
 *
 * `transitioned` tells the caller whether *this* call is the one that moved
 * the row into "failed" (vs. it already being "failed", e.g. from a
 * concurrent/replayed processor). The terminal-failure credit refund in
 * server/queue/analysisQueue.ts must fire at most once per report, so it
 * only runs when `transitioned` is true. The `ne(analysis_status, "failed")`
 * guard is a single atomic UPDATE restricted to rows currently "queued" or
 * "processing" — under concurrent execution Postgres serializes on the row
 * lock, so only the update that actually observes an active (non-terminal)
 * row affects any rows and gets `transitioned: true`. This also covers the
 * non-terminal ("queued", retry) outcome: without the same guard there, a
 * straggling concurrent failure could revert an already-"complete" row back
 * to "queued", silently discarding a delivered analysis and setting up a
 * later spurious refund once that resurrected row eventually fails.
 *
 * `attempts` doubles as this call's lease/version token (see
 * markReportComplete) — it must equal the row's *current*
 * `analysis_attempts`, not just be `>=`/`<` some threshold, or a worker that
 * was replaced after being judged stale could still finalize a report a
 * newer worker has since claimed. */
export async function markReportFailedAttempt(
  id: string,
  attempts: number,
  rawError: string,
  options?: { forceFailed?: boolean },
): Promise<{ status: "queued" | "failed"; transitioned: boolean }> {
  // `forceFailed` lets a caller that already knows this report can never
  // succeed (e.g. it was queued with no extractable text at all) go
  // straight to "failed" without needing `attempts` to have actually
  // reached MAX_ANALYSIS_ATTEMPTS — `attempts` here still must be the exact
  // value this caller owns (from markReportProcessing), for the lease check
  // below.
  const status = options?.forceFailed || attempts >= MAX_ANALYSIS_ATTEMPTS ? "failed" : "queued";
  const whereClause = and(
    eq(healthReports.id, id),
    inArray(healthReports.analysis_status, ["queued", "processing"]),
    eq(healthReports.analysis_attempts, attempts),
  );
  const updated = await db
    .update(healthReports)
    .set({
      analysis_status: status,
      analysis_error: rawError.slice(0, 2000),
      updated_at: new Date(),
    })
    .where(whereClause)
    .returning({ id: healthReports.id });
  return { status, transitioned: updated.length > 0 };
}

/** Reports eligible for the background sweep: queued (fresh or retried) with
 * attempts remaining. "processing" rows older than a few minutes are also
 * swept back in, in case a previous attempt crashed mid-flight. */
export async function getSweepableReportIds(limit: number): Promise<string[]> {
  const staleProcessingCutoff = new Date(Date.now() - 5 * 60 * 1000);
  const rows = await db
    .select({ id: healthReports.id, status: healthReports.analysis_status, attempts: healthReports.analysis_attempts, lastAttempt: healthReports.analysis_last_attempt_at })
    .from(healthReports)
    .where(inArray(healthReports.analysis_status, ["queued", "processing"]))
    .orderBy(healthReports.created_at)
    .limit(limit * 2);
  return rows
    .filter((r) => {
      if (r.attempts >= MAX_ANALYSIS_ATTEMPTS) return false;
      if (r.status === "queued") return true;
      // status === "processing": only re-pick-up if it's been stuck a while.
      return !r.lastAttempt || r.lastAttempt < staleProcessingCutoff;
    })
    .slice(0, limit)
    .map((r) => r.id);
}

/** Postgres advisory lock so only one instance's sweep runs at a time when
 * deployed across multiple Autoscale instances. Session-scoped: released
 * explicitly, and automatically if the connection drops. */
const SWEEP_LOCK_KEY = 851_002_003; // arbitrary fixed 32-bit key for this job

export async function tryAcquireSweepLock(): Promise<boolean> {
  const { rows } = await pool.query("SELECT pg_try_advisory_lock($1) AS locked", [SWEEP_LOCK_KEY]);
  return !!rows[0]?.locked;
}

export async function releaseSweepLock(): Promise<void> {
  await pool.query("SELECT pg_advisory_unlock($1)", [SWEEP_LOCK_KEY]);
}

// ── Translation cache + async task queue ────────────────────────────────────
// Mirrors the decoupled analysis queue above: a translation cache miss never
// blocks the request — it creates a "queued" task, responds 202, and the
// client polls while the AI call runs in the background.

export async function getCachedTranslation(contentHash: string): Promise<any | null> {
  try {
    const [row] = await db
      .select({ result: translationCache.result })
      .from(translationCache)
      .where(and(eq(translationCache.content_hash, contentHash), gt(translationCache.created_at, new Date(Date.now() - 86_400_000)), isNotNull(translationCache.owner_key)))
      .limit(1);
    // Cached translation carries the same patient findings as the analysis
    // cache, so it's encrypted at rest the same way.
    return row ? decryptJson(row.result) : null;
  } catch (err) {
    console.error("getCachedTranslation failed (falling through to translate):", err);
    return null;
  }
}

export async function setCachedTranslation(contentHash: string, targetLanguage: string, result: any, ownerKey?: string, consentId?: string): Promise<void> {
  if (!ownerKey || !consentId || !await consentStillActive(consentId)) return;
  try {
    await db
      .insert(translationCache)
      .values({ content_hash: contentHash, target_language: targetLanguage, result: encryptJson(result) as Json, owner_key: ownerKey, processing_consent_id: consentId })
      .onConflictDoUpdate({
        target: translationCache.content_hash,
        set: { result: encryptJson(result) as Json, target_language: targetLanguage, created_at: new Date(), owner_key: ownerKey, processing_consent_id: consentId },
      });
  } catch (err) {
    console.error("setCachedTranslation failed (translation still returned to user):", err);
  }
}

export async function createTranslationTask(contentHash: string, targetLanguage: string, ownerKey?: string, consentId?: string): Promise<string> {
  // The column's "gen_random_uuid()" default is a literal Drizzle string
  // default, not a SQL expression — it is never evaluated by Postgres, so
  // the id must be generated here (same pattern as createAppointment).
  const id = crypto.randomUUID();
  await db.insert(translationTasks).values({ id, content_hash: contentHash, target_language: targetLanguage, status: "queued", owner_key: ownerKey, processing_consent_id: consentId });
  return id;
}

/** Returns the task with `result` already decrypted, ready to send to the client. */
export async function getTranslationTask(id: string): Promise<TranslationTask | null> {
  const [row] = await db.select().from(translationTasks).where(eq(translationTasks.id, id)).limit(1);
  if (!row) return null;
  return row.result ? { ...row, result: decryptJson(row.result) as Json } : row;
}

export async function markTranslationTaskProcessing(id: string): Promise<void> {
  await db.update(translationTasks).set({ status: "processing" }).where(eq(translationTasks.id, id));
}

export async function markTranslationTaskComplete(id: string, result: any): Promise<void> {
  await db
    .update(translationTasks)
    .set({ status: "complete", result: encryptJson(result) as Json, completed_at: new Date() })
    .where(eq(translationTasks.id, id));
}

export async function markTranslationTaskFailed(id: string, error: string): Promise<void> {
  await db
    .update(translationTasks)
    .set({ status: "failed", error: error.slice(0, 2000), completed_at: new Date() })
    .where(eq(translationTasks.id, id));
}

/** Stuck-task safety net: a "processing" row older than 60s almost certainly
 * means the process restarted mid-call — fail it outright rather than retry,
 * since the client's own poll loop already gives up and shows an error after
 * ~36s, so a silent retry here would just orphan a task the UI has stopped
 * watching. */
export async function failStuckTranslationTasks(): Promise<number> {
  const cutoff = new Date(Date.now() - 60 * 1000);
  const stuck = await db
    .select({ id: translationTasks.id })
    .from(translationTasks)
    .where(and(eq(translationTasks.status, "processing"), lt(translationTasks.created_at, cutoff)));
  for (const row of stuck) {
    await markTranslationTaskFailed(row.id, "Translation task timed out.");
  }
  return stuck.length;
}

export async function createAppointment(data: InsertAppointment): Promise<Appointment> {
  const id = crypto.randomUUID();
  const [appointment] = await db.insert(appointments).values({ ...data, id }).returning();
  return appointment;
}

export async function getAppointments(email?: string): Promise<Appointment[]> {
  if (email) {
    return db.select().from(appointments).where(eq(appointments.patient_email, email)).orderBy(desc(appointments.created_at));
  }
  return db.select().from(appointments).orderBy(desc(appointments.created_at));
}

export async function getAppointmentById(id: string): Promise<Appointment | null> {
  const [appointment] = await db.select().from(appointments).where(eq(appointments.id, id));
  return appointment || null;
}

export async function updateAppointmentStatus(id: string, status: string): Promise<Appointment | null> {
  const [appointment] = await db.update(appointments).set({ status, updated_at: new Date() }).where(eq(appointments.id, id)).returning();
  return appointment || null;
}

export async function createPasswordResetToken(email: string): Promise<PasswordResetToken> {
  const id = crypto.randomUUID();
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  const [row] = await db
    .insert(passwordResetTokens)
    .values({ id, email: email.toLowerCase().trim(), token, expires_at: expiresAt, used: false })
    .returning();
  return row;
}

export async function getPasswordResetToken(token: string): Promise<PasswordResetToken | null> {
  const [row] = await db.select().from(passwordResetTokens).where(eq(passwordResetTokens.token, token)).limit(1);
  return row || null;
}

export async function markTokenUsed(token: string): Promise<void> {
  await db.update(passwordResetTokens).set({ used: true }).where(eq(passwordResetTokens.token, token));
}

/**
 * Atomically claim a reset token: flips `used` only if it is still unused and
 * unexpired, returning the claimed row. Concurrent submissions cannot both win.
 */
export async function consumePasswordResetToken(token: string): Promise<PasswordResetToken | null> {
  const [row] = await db
    .update(passwordResetTokens)
    .set({ used: true })
    .where(and(
      eq(passwordResetTokens.token, token),
      eq(passwordResetTokens.used, false),
      gt(passwordResetTokens.expires_at, new Date()),
    ))
    .returning();
  return row ?? null;
}

/** Attach any still-unlinked reports for this (normalised) email to a users row. */
export async function linkReportsToUser(email: string, userId: number): Promise<void> {
  await db.update(healthReports)
    .set({ user_id: userId })
    .where(eq(healthReports.email, email.toLowerCase().trim()));
}

export async function updatePasswordHashForEmail(email: string, passwordHash: string): Promise<void> {
  await db.update(healthReports).set({ password_hash: passwordHash }).where(eq(healthReports.email, email.toLowerCase().trim()));
}

function decryptDietChart(row: DietChart): DietChart {
  return { ...row, chart_data: decryptJson(row.chart_data) as Json };
}

export async function saveDietChart(reportId: string, chartData: object, patientName?: string | null, patientEmail?: string | null): Promise<DietChart> {
  const id = crypto.randomUUID();
  const encryptedData = encryptJson(chartData);
  // Upsert: if a chart already exists for this report, replace it
  const existing = await getDietChartByReportId(reportId);
  if (existing) {
    const [updated] = await db
      .update(dietCharts)
    .set({ chart_data: encryptedData as Json, updated_at: new Date() })
      .where(eq(dietCharts.report_id, reportId))
      .returning();
    return decryptDietChart(updated);
  }
  // Seed the new chart's reminder flag from the user-level preference so an
  // opt-out made before any chart existed is not silently reset to enabled.
  let emailRemindersEnabled = false;
  if (patientEmail) {
    const normalised = patientEmail.toLowerCase().trim();
    const [user] = await db
      .select({ email_reminders_enabled: users.email_reminders_enabled })
      .from(users)
      .where(eq(users.email, normalised))
      .limit(1);
    emailRemindersEnabled = user?.email_reminders_enabled ?? false;
  }
  const [row] = await db
    .insert(dietCharts)
    .values({ id, report_id: reportId, chart_data: encryptedData as Json, patient_name: patientName ?? null, patient_email: patientEmail ?? null, email_reminders_enabled: emailRemindersEnabled })
    .returning();
  return decryptDietChart(row);
}

export async function getDietChartByReportId(reportId: string): Promise<DietChart | null> {
  const [row] = await db.select().from(dietCharts).where(eq(dietCharts.report_id, reportId)).limit(1);
  return row ? decryptDietChart(row) : null;
}

export async function getAllDietChartsWithEmail(): Promise<DietChart[]> {
  // Return only charts that have opted in to email reminders
  return db
    .select()
    .from(dietCharts)
    .where(eq(dietCharts.email_reminders_enabled, true))
    .orderBy(desc(dietCharts.created_at));
}

/**
 * Returns the current email_reminders_enabled value for the most recent diet
 * chart belonging to the given patient email.  Defaults to true when no chart
 * is found (no chart → effectively opted in, nothing to suppress).
 */
export async function getDietChartEmailRemindersByEmail(email: string): Promise<boolean> {
  const normalised = email.toLowerCase().trim();
  const [row] = await db
    .select({ email_reminders_enabled: dietCharts.email_reminders_enabled })
    .from(dietCharts)
    .where(eq(dietCharts.patient_email, normalised))
    .orderBy(desc(dietCharts.created_at))
    .limit(1);
  if (row) return row.email_reminders_enabled;
  // No diet chart yet — fall back to the user-level preference so a patient
  // who opted out before generating a chart still sees the saved state.
  const [user] = await db
    .select({ email_reminders_enabled: users.email_reminders_enabled })
    .from(users)
    .where(eq(users.email, normalised))
    .limit(1);
  return user?.email_reminders_enabled ?? false;
}

/**
 * Update the email_reminders_enabled flag for all diet charts belonging to a
 * patient identified by email address.  Returns the number of rows updated.
 */
export async function updateDietChartEmailRemindersByEmail(
  email: string,
  enabled: boolean
): Promise<number> {
  const normalised = email.toLowerCase().trim();
  const rows = await db
    .update(dietCharts)
    .set({ email_reminders_enabled: enabled, updated_at: new Date() })
    .where(eq(dietCharts.patient_email, normalised))
    .returning({ id: dietCharts.id });
  // Always persist the user-level preference too, so patients without any
  // diet chart rows (toggle shown pre-chart) keep their choice across loads,
  // and any chart created later can be seeded from it.
  const userRows = await db
    .update(users)
    .set({ email_reminders_enabled: enabled, updated_at: new Date() })
    .where(eq(users.email, normalised))
    .returning({ id: users.id });
  return rows.length + userRows.length;
}

export async function updateLastCheckinSentAt(chartId: string, sentAt: Date): Promise<void> {
  await db
    .update(dietCharts)
    .set({ last_checkin_sent_at: sentAt, updated_at: new Date() })
    .where(eq(dietCharts.id, chartId));
}

export async function getDietProgress(email: string): Promise<DietProgressRecord | null> {
  const normalised = email.toLowerCase().trim();
  const [row] = await db
    .select()
    .from(dietProgress)
    .where(eq(dietProgress.patient_email, normalised))
    .limit(1);
  return row || null;
}

export async function saveDietProgress(
  email: string,
  startDate: string,
  milestones: object,
  clientUpdatedAt: string | null = null
): Promise<DietProgressRecord | null> {
  const normalised = email.toLowerCase().trim();

  if (clientUpdatedAt) {
    // Atomic optimistic-lock update: the conflict check is embedded in the WHERE
    // predicate, so the check and the write are a single DB statement with no
    // TOCTOU window.  Two concurrent saves with the same clientUpdatedAt will
    // race at the DB level; only one will match the row and the other gets 0 rows.
    const updated = await db
      .update(dietProgress)
      .set({ start_date: startDate, milestones, updated_at: new Date() })
      .where(
        and(
          eq(dietProgress.patient_email, normalised),
          eq(dietProgress.updated_at, new Date(clientUpdatedAt))
        )
      )
      .returning();

    if (updated.length > 0) return updated[0]; // committed cleanly

    // 0 rows updated — either a conflict (row exists but updated_at changed) or
    // no row has been created yet for this patient.  Distinguish between the two.
    const existing = await getDietProgress(normalised);
    if (existing) return null; // stale write — caller returns 409
    // No row yet — fall through to INSERT
  } else {
    // No clientUpdatedAt supplied (very first save, or a client that predates
    // this feature).  Attempt an unconditional update; if the row does not exist
    // yet, fall through to INSERT.
    const updated = await db
      .update(dietProgress)
      .set({ start_date: startDate, milestones, updated_at: new Date() })
      .where(eq(dietProgress.patient_email, normalised))
      .returning();
    if (updated.length > 0) return updated[0];
    // 0 rows → no record yet — fall through to INSERT
  }

  // First-ever save for this patient
  const id = crypto.randomUUID();
  const [row] = await db
    .insert(dietProgress)
    .values({ id, patient_email: normalised, start_date: startDate, milestones })
    .returning();
  return row;
}

// ── Disease Simulation Framework persistence ──────────────────────────────────
// One row per report. Ownership is always checked by the caller (userId comes
// from the authenticated session, reportId from the URL — never trust the
// reportId alone) before these are called.

/** All simulation runs owned by a user, for annotating a report list with status without an N+1 query per report. */
export async function getSimulationRunsByUserId(userId: number): Promise<SimulationRun[]> {
  return db.select().from(simulationRuns).where(eq(simulationRuns.user_id, userId));
}

export async function getSimulationRunForOwner(reportId: string, userId: number): Promise<SimulationRun | null> {
  const [row] = await db
    .select()
    .from(simulationRuns)
    .where(and(eq(simulationRuns.report_id, reportId), eq(simulationRuns.user_id, userId)))
    .limit(1);
  return row || null;
}

/** Partial patch — only the supplied fields are written; everything else is left untouched. */
export type SimulationRunPatch = Partial<
  Pick<
    SimulationRun,
    | "current_stage"
    | "max_stage_reached"
    | "ontology_data"
    | "graph_data"
    | "simulation_data"
    | "simulation_in_progress"
    | "report_data"
    | "interrogate_history"
    | "grounding_level"
  >
>;

export async function upsertSimulationRun(
  reportId: string,
  userId: number,
  patch: SimulationRunPatch
): Promise<SimulationRun> {
  const existing = await getSimulationRunForOwner(reportId, userId);
  if (existing) {
    const [row] = await db
      .update(simulationRuns)
      .set({ ...patch, updated_at: new Date() })
      .where(eq(simulationRuns.id, existing.id))
      .returning();
    return row;
  }
  const id = crypto.randomUUID();
  const [row] = await db
    .insert(simulationRuns)
    .values({ id, report_id: reportId, user_id: userId, ...patch })
    .returning();
  return row;
}
