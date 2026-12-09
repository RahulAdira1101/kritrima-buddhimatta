import crypto from "node:crypto";
import type { Request, RequestHandler } from "express";
import { pool } from "../db.js";
import pg from "pg";
import { NOTICE_VERSION, GUARDIAN_VERIFICATION_READY } from "./policy.js";
import { payloadContainsChild, requiresProcessingConsent } from "../../shared/privacyEligibility.js";
import { decryptJson, decryptText } from "../fieldCrypto.js";

// Locks must not occupy the application's query pool. Otherwise a full set
// of in-flight AI calls can hold every connection while needing another
// connection to persist results, deadlocking erasure and withdrawal.
const lockPool = new pg.Pool({ ...pool.options, max: 5, connectionTimeoutMillis: 30_000, allowExitOnIdle: true });

declare module "express-session" {
  interface SessionData { privacyKey?: string; }
}

export function ownerKey(req: Request): string {
  if (!req.session.privacyKey) req.session.privacyKey = crypto.randomUUID();
  return req.session.privacyKey;
}

export async function activeConsent(req: Request) {
  const result = await pool.query(
    `SELECT * FROM privacy_consents WHERE version=$1 AND withdrawn_at IS NULL
     AND (($2::integer IS NOT NULL AND user_id=$2) OR
       ($2::integer IS NULL AND owner_key=$3 AND user_id IS NULL))
     ORDER BY created_at DESC LIMIT 1`,
    [NOTICE_VERSION, req.session.userId ?? null, ownerKey(req)],
  );
  return result.rows[0] ?? null;
}

/** Serialize sensitive requests and erasure/withdrawal across autoscale
 * instances. A withdrawal waits for an already dispatched provider call; it
 * cannot recall bytes already sent, and the notice explicitly says so. */
export async function privacyLock(key: string): Promise<() => Promise<void>> {
  const client = await lockPool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtextextended($1,0))", [key]);
  } catch (error) { client.release(); throw error; }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    try { await client.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [key]); }
    finally { client.release(); }
  };
}

export const lockKey = (req: Request) =>
  req.session.userId ? `privacy:user:${req.session.userId}` : `privacy:session:${ownerKey(req)}`;

export async function bindPrivacyAccount(req: Request) {
  if (!req.session.userId) return;
  await pool.query("UPDATE privacy_consents SET user_id=$1 WHERE owner_key=$2 AND user_id IS NULL", [req.session.userId, ownerKey(req)]);
  await pool.query("UPDATE private_uploads SET user_id=$1 WHERE owner_key=$2 AND user_id IS NULL", [req.session.userId, ownerKey(req)]);
}

export async function consentStillActive(id: string | null | undefined) {
  if (!id) return false;
  const r = await pool.query(
    "SELECT id FROM privacy_consents WHERE id=$1 AND withdrawn_at IS NULL AND version=$2 AND ($3::boolean OR subject<>'child')",
    [id, NOTICE_VERSION, GUARDIAN_VERIFICATION_READY],
  );
  return r.rowCount === 1;
}

export async function consentPermitsChild(id: string | null | undefined, profileId?: number | null) {
  if (!GUARDIAN_VERIFICATION_READY || !id) return false;
  const r = await pool.query(
    `SELECT c.id FROM privacy_consents c JOIN guardian_verifications g
       ON g.profile_id=c.profile_id AND g.user_id=c.user_id AND g.revoked_at IS NULL
     WHERE c.id=$1 AND c.withdrawn_at IS NULL AND c.version=$2 AND c.subject='child'
       AND ($3::integer IS NULL OR c.profile_id=$3)`,
    [id, NOTICE_VERSION, profileId ?? null],
  );
  return r.rowCount === 1;
}

/** Resolve known stored demographics as well as submitted demographics.
 * An adult declaration cannot override an already known child report. */
async function childProfileContext(req: Request): Promise<{ child: boolean; profiles: number[] }> {
  let child = false;
  const profiles = new Set<number>();
  const ids = new Set<number>();
  for (const value of [req.session.activeProfileId, req.body?.profileId, req.body?.profile_id]) {
    if (typeof value === "number" && Number.isInteger(value)) ids.add(value);
  }
  const profilePath = req.path.match(/^\/profiles\/(\d+)(?:\/|$)/);
  if (profilePath) ids.add(Number(profilePath[1]));
  for (const id of ids) {
    const r = await pool.query("SELECT id,approx_age FROM patient_profiles WHERE id=$1 AND user_id=$2", [id, req.session.userId ?? null]);
    if (r.rows[0] && payloadContainsChild({ approxAge: r.rows[0].approx_age })) {
      child = true; profiles.add(id);
    }
  }
  const reportIds = new Set<string>();
  const reportPath = req.path.match(/^\/reports\/([^/]+)\//);
  if (reportPath) reportIds.add(decodeURIComponent(reportPath[1]));
  if (req.path !== "/reports" && req.path !== "/reports/queue-pending") {
    for (const value of [req.body?.reportId, req.body?.report_id]) if (typeof value === "string") reportIds.add(value);
  }
  // Appointment status updates contain no demographics in the body.
  const appointment = req.path.match(/^\/appointments\/([^/]+)\/status$/);
  if (appointment && req.session.email) {
    const r = await pool.query("SELECT report_id FROM appointments WHERE id=$1 AND lower(patient_email)=lower($2)", [decodeURIComponent(appointment[1]), req.session.email]);
    if (r.rows[0]?.report_id) reportIds.add(r.rows[0].report_id);
  }
  for (const id of reportIds) {
    const r = await pool.query(
      `SELECT r.patient_age,r.analysis_data,r.profile_id,p.approx_age
       FROM health_reports r LEFT JOIN patient_profiles p ON p.id=r.profile_id
       WHERE r.id=$1 AND ($2::integer IS NOT NULL)
         AND (r.user_id=$2 OR lower(r.email)=lower($3))`,
      [id, req.session.userId ?? null, req.session.email ?? null],
    );
    if (r.rows[0] && payloadContainsChild({
      patientAge: decryptText(r.rows[0].patient_age),
      approxAge: r.rows[0].approx_age,
      analysisData: decryptJson(r.rows[0].analysis_data),
    })) {
      child = true;
      if (r.rows[0].profile_id) profiles.add(r.rows[0].profile_id);
    }
  }
  return { child, profiles: [...profiles] };
}

export const processingGate: RequestHandler = async (req, res, next) => {
  if (!requiresProcessingConsent(req.method, req.path, req.body)) {
    next(); return;
  }
  let release: (() => Promise<void>) | undefined;
  try {
    release = await privacyLock(lockKey(req));
    const consent = await activeConsent(req);
    if (!consent) {
      await release();
      res.status(428).json({ error: "Review the privacy notice and give processing consent before continuing.", code: "CONSENT_REQUIRED" }); return;
    }
    if ((payloadContainsChild(req.body) || consent.subject === "child") && !await consentPermitsChild(consent.id)) {
      await release();
      res.status(403).json({ error: "Known child data requires independently verified guardian consent. Children's processing is paused until a verification procedure is approved.", code: "GUARDIAN_REQUIRED" }); return;
    }
    const context = await childProfileContext(req);
    if (context.child && (!await consentPermitsChild(consent.id) ||
        !(await Promise.all(context.profiles.map(id => consentPermitsChild(consent.id, id)))).every(Boolean))) {
      await release();
      res.status(403).json({ error: "This record belongs to a child. Verified guardian permission for that child is required.", code: "GUARDIAN_REQUIRED" }); return;
    }
    if (req.path === "/reports" || req.path === "/reports/queue-pending") {
      const signupEmail = req.body?.userData?.email;
      if (!req.session.userId && (typeof signupEmail !== "string" || !signupEmail.trim())) {
        await release(); res.status(401).json({ error: "Sign in or create your own account before saving a report." }); return;
      }
      if (req.session.userId && typeof signupEmail === "string" && signupEmail.trim().toLowerCase() !== req.session.email?.toLowerCase()) {
        await release(); res.status(403).json({ error: "Use the signed-in account or sign out before creating a different account." }); return;
      }
      const fileUrl = req.body?.fileUrl;
      if (fileUrl) {
        if (typeof fileUrl !== "string" || !/^\/api\/files\/[a-zA-Z0-9_.-]+$/.test(fileUrl)) {
          await release(); res.status(400).json({ error: "Invalid upload reference." }); return;
        }
        const upload = await pool.query(
          "SELECT filename FROM private_uploads WHERE filename=$1 AND created_at>now()-interval '24 hours' AND (owner_key=$2 OR user_id=$3)",
          [fileUrl.slice("/api/files/".length), ownerKey(req), req.session.userId ?? null],
        );
        if (!upload.rowCount) { await release(); res.status(403).json({ error: "The upload does not belong to this session." }); return; }
      }
    }
    if (req.session.userId) {
      await pool.query("UPDATE users SET last_active_at=now(),retention_warning_at=NULL WHERE id=$1 AND last_active_at < now()-interval '1 hour'", [req.session.userId]);
    }
    if (consent.subject === "child") {
      if (!await consentPermitsChild(consent.id)) {
        await release(); res.status(403).json({ error: "Guardian verification is required before processing this child's report." }); return;
      }
    }
    res.locals.processingConsent = consent;
    // finish, not close: do not release while the handler still persists data
    // following a disconnected browser.
    res.once("finish", () => { void release?.(); });
    const end = res.end;
    res.end = function (this: typeof res, ...args: any[]) {
      // Even an aborted socket may never emit finish. The handler's attempt
      // to end its response establishes that its processing has finished.
      void release?.();
      return (end as any).apply(this, args);
    } as typeof res.end;
    next();
  } catch (error) {
    if (release) await release();
    console.error("[privacy] consent check unavailable");
    res.status(503).json({ error: "Privacy controls are temporarily unavailable. No processing has started." });
  }
};
