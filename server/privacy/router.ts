import express from "express";
import crypto from "node:crypto";
import { pool } from "../db.js";
import { createUser, verifyPassword, normaliseEmail } from "../auth.js";
import { encryptText, decryptText } from "../fieldCrypto.js";
import { getProfilesByUserId, emailExists } from "../storage.js";
import { activeConsent, bindPrivacyAccount, lockKey, ownerKey, privacyLock } from "./consent.js";
import { eraseOwnedData, exportOwnedData } from "./erasure.js";
import { NOTICE_VERSION, RETENTION, GUARDIAN_VERIFICATION_READY } from "./policy.js";
import { isAdmin } from "./policy.js";
import { temporaryRetention } from "./retention.js";
import { historicalRetentionPreview } from "./historicalPreview.js";
import { inactivityWarningPreview, runInactivityWarnings } from "./inactivityWarnings.js";
import { recordRetentionActivity } from "./retentionActivity.js";

export const privacyRouter = express.Router();
const kinds = new Set(["access", "correction", "erasure", "withdrawal", "nomination", "grievance", "guardian"]);
const statuses = new Set(["received", "in_review", "resolved", "rejected"]);

// Bounded, per-instance backstop. Infrastructure-level distributed abuse
// controls remain an operator prerequisite, not a claim made by this limiter.
const attempts = new Map<string, { count: number; until: number }>();
privacyRouter.use((req, res, next) => {
  if (req.method === "GET") { next(); return; }
  const key = crypto.createHash("sha256").update(`${req.ip}:${req.path}`).digest("hex");
  const now = Date.now();
  for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  if (attempts.size > 5000) { res.status(429).json({ error: "Please try again later." }); return; }
  const value = attempts.get(key) ?? { count: 0, until: now + 15 * 60_000 };
  value.count++; attempts.set(key, value);
  if (value.count > 20) { res.status(429).json({ error: "Too many attempts. Please wait 15 minutes." }); return; }
  next();
});

privacyRouter.get("/me", async (req, res) => {
  const userId = req.session.userId;
  const consent = await activeConsent(req);
  const requests = userId ? await pool.query(
    "SELECT id,kind,status,profile_id,created_at,due_at,response FROM privacy_requests WHERE user_id=$1 ORDER BY created_at DESC", [userId],
  ) : { rows: [] };
  const guardians = userId ? await pool.query("SELECT profile_id,revoked_at FROM guardian_verifications WHERE user_id=$1", [userId]) : { rows: [] };
  res.json({
    authenticated: !!userId, email: req.session.email, admin: isAdmin(req.session.email),
    consentActive: !!consent, retention: RETENTION,
    profiles: userId ? (await getProfilesByUserId(userId)).map(p => ({ id: p.id, displayName: p.display_name, approxAge: p.approx_age })) : [],
    guardians: guardians.rows.map(g => ({ profileId: g.profile_id, status: g.revoked_at ? "revoked" : "verified" })),
    requests: requests.rows.map(r => ({
      id: r.id, kind: r.kind, status: r.status, profileId: r.profile_id,
      createdAt: r.created_at, dueAt: r.due_at, response: decryptText(r.response),
    })),
  });
});

privacyRouter.post("/session", async (req, res) => {
  const { email, password, register, adult } = req.body ?? {};
  if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" || password.length > 256 || (register && (password.length < 10 || adult !== true))) {
    res.status(400).json({ error: "Enter a valid email and password. New accounts require an adult account holder and at least 10 password characters." }); return;
  }
  let user;
  if (register) {
    // Do not let a newly-created account claim legacy email-only reports.
    if (!await emailExists(normaliseEmail(email))) user = await createUser(email, password);
  } else user = await verifyPassword(email, password);
  if (!user) { res.status(400).json({ error: "Unable to sign in or register with these details. Existing account holders should sign in or reset their password." }); return; }
  // Rotate the session to prevent fixation; preserve only anonymous consent
  // belonging to this browser, not a previous signed-in person's evidence.
  const key = !req.session.userId ? req.session.privacyKey : undefined;
  await new Promise<void>((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
  req.session.userId = user.id; req.session.email = user.email; req.session.privacyKey = key;
  await bindPrivacyAccount(req);
  await recordRetentionActivity(user.id, true);
  res.json({ success: true });
});

privacyRouter.post("/consent", async (req, res) => {
  const { version, processing, adult, authority, subject, profileId } = req.body ?? {};
  if (version !== NOTICE_VERSION || processing !== true || adult !== true || authority !== true ||
      !["adult_self", "adult_other", "child"].includes(subject)) {
    res.status(400).json({ error: "Explicit adult authority and current, informed processing consent are required." }); return;
  }
  if (subject === "child") {
    const verified = await pool.query(
      "SELECT profile_id FROM guardian_verifications WHERE profile_id=$1 AND user_id=$2 AND revoked_at IS NULL",
      [Number.isInteger(profileId) ? profileId : null, req.session.userId ?? null],
    );
    if (!verified.rowCount) { res.status(403).json({ error: "Sign in, add the child's profile and request independent guardian verification in Data rights. A checkbox alone is not verification." }); return; }
  }
  const release = await privacyLock(lockKey(req));
  try {
    const id = crypto.randomUUID();
    await pool.query(
      "INSERT INTO privacy_consents(id,owner_key,user_id,version,subject,profile_id) VALUES($1,$2,$3,$4,$5,$6)",
      [id, ownerKey(req), req.session.userId ?? null, NOTICE_VERSION, subject, subject === "child" ? profileId : null],
    );
    res.json({ success: true, consentActive: true, version: NOTICE_VERSION, consentId: id });
  } finally { await release(); }
});

privacyRouter.post("/withdraw-anonymous", async (req, res) => {
  if (req.session.userId) { res.status(403).json({ error: "Signed-in accounts must confirm their password in Data rights." }); return; }
  const release = await privacyLock(lockKey(req));
  try {
    await pool.query("UPDATE privacy_consents SET withdrawn_at=now() WHERE owner_key=$1 AND user_id IS NULL AND withdrawn_at IS NULL", [ownerKey(req)]);
    await pool.query("DELETE FROM translation_tasks WHERE owner_key=$1", [ownerKey(req)]);
    res.json({ success: true });
  } finally { await release(); }
});

privacyRouter.use(async (req, res, next) => {
  if (!req.session.userId || !req.session.email) { res.status(401).json({ error: "Sign in to use your data rights." }); return; }
  const user = await pool.query("SELECT id FROM users WHERE id=$1", [req.session.userId]);
  if (!user.rowCount) { req.session.destroy(() => undefined); res.status(401).json({ error: "Sign in again." }); return; }
  next();
});

async function reauthenticate(req: express.Request, res: express.Response): Promise<boolean> {
  if (typeof req.body?.password !== "string" || req.body.password.length > 256 ||
      !await verifyPassword(req.session.email!, req.body.password)) {
    res.status(403).json({ error: "Confirm your current password to continue." }); return false;
  }
  return true;
}

privacyRouter.post("/requests", async (req, res) => {
  if (!await reauthenticate(req, res)) return;
  const { kind, details, profileId } = req.body;
  if (!kinds.has(kind) || typeof details !== "string" || details.trim().length < 5 || details.length > 4000) {
    res.status(400).json({ error: "Choose a valid request and provide 5–4000 characters, without identity documents or medical report contents." }); return;
  }
  if (kind === "guardian") {
    const owned = await pool.query("SELECT id FROM patient_profiles WHERE id=$1 AND user_id=$2 AND approx_age BETWEEN 0 AND 17", [profileId ?? null, req.session.userId]);
    if (!owned.rowCount) { res.status(400).json({ error: "Choose your child's profile (age under 18)." }); return; }
  }
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO privacy_requests(id,user_id,kind,details,profile_id,due_at)
     VALUES($1,$2,$3,$4,$5,now()+interval '30 days')`,
    [id, req.session.userId, kind, encryptText(details.trim()), kind === "guardian" ? profileId : null],
  );
  res.status(201).json({ id, status: "received", message: "Request recorded. Target acknowledgement: 7 days; response: 30 days. Any applicable legal deadline takes precedence." });
});

privacyRouter.post("/export", async (req, res) => {
  if (!await reauthenticate(req, res)) return;
  const release = await privacyLock(lockKey(req));
  try {
    res.setHeader("Content-Disposition", 'attachment; filename="my-health-data.json"');
    res.json(await exportOwnedData(req.session.userId!));
  } finally { await release(); }
});

privacyRouter.post("/withdraw", async (req, res) => {
  if (!await reauthenticate(req, res)) return;
  const release = await privacyLock(lockKey(req));
  try {
    const userId = req.session.userId!;
    await pool.query("UPDATE privacy_consents SET withdrawn_at=now() WHERE user_id=$1 AND withdrawn_at IS NULL", [userId]);
    await pool.query("UPDATE users SET email_reminders_enabled=false WHERE id=$1", [userId]);
    await pool.query("UPDATE users SET reminder_opted_in_at=NULL WHERE id=$1", [userId]);
    await pool.query("UPDATE diet_charts SET email_reminders_enabled=false WHERE lower(patient_email)=lower($1)", [req.session.email]);
    await pool.query("UPDATE health_reports SET analysis_status='failed',analysis_raw_text=NULL,analysis_error='Processing consent withdrawn' WHERE user_id=$1 AND analysis_status IN ('queued','processing')", [userId]);
    await pool.query("DELETE FROM translation_tasks WHERE processing_consent_id IN (SELECT id FROM privacy_consents WHERE user_id=$1)", [userId]);
    res.json({ success: true, message: "Future processing and reminder emails stopped. Data is retained until you request erasure. An already sent provider request cannot be recalled." });
  } finally { await release(); }
});

privacyRouter.post("/erase", async (req, res) => {
  if (!await reauthenticate(req, res)) return;
  if (req.body.confirmation !== "DELETE MY ACCOUNT") { res.status(400).json({ error: "Type DELETE MY ACCOUNT to confirm permanent deletion." }); return; }
  const release = await privacyLock(lockKey(req));
  try {
    await eraseOwnedData(req.session.userId!);
    await new Promise<void>((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
    res.clearCookie("connect.sid");
    res.json({ success: true, message: "Active account data and uploaded files deleted. Previously delivered emails and provider/backup copies are outside this deletion; their limits require operator confirmation." });
  } finally { await release(); }
});

privacyRouter.use("/admin", (req, res, next) => {
  if (!isAdmin(req.session.email)) { res.status(403).json({ error: "Operator access is required." }); return; }
  next();
});
privacyRouter.get("/admin/requests", async (_req, res) => {
  const r = await pool.query("SELECT * FROM privacy_requests ORDER BY created_at DESC LIMIT 200");
  res.json({ requests: r.rows.map(r => ({
    id: r.id, userId: r.user_id, kind: r.kind, status: r.status, profileId: r.profile_id,
    details: decryptText(r.details), response: decryptText(r.response), createdAt: r.created_at, dueAt: r.due_at,
  })) });
});
privacyRouter.get("/admin/retention-preview", async (_req, res) => {
  res.json({
    ...await temporaryRetention(),
    historical: await historicalRetentionPreview(),
    inactivity: await inactivityWarningPreview(),
  });
});
privacyRouter.post("/admin/retention-warnings", async (req, res) => {
  // This route cannot erase data. Actual sending is separately gated by the
  // verified domain, approved contact, and explicit operator configuration.
  res.json(req.body.apply === true ? await runInactivityWarnings() : await inactivityWarningPreview());
});
privacyRouter.patch("/admin/requests/:id", async (req, res) => {
  const { status, response, verifyGuardian, verificationReference, adultAgeVerified, authorityVerified } = req.body;
  if (!statuses.has(status) || typeof response !== "string" || response.trim().length < 5 || response.length > 4000) {
    res.status(400).json({ error: "Choose a valid status and write a response (5–4000 characters)." }); return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await client.query("SELECT * FROM privacy_requests WHERE id=$1 FOR UPDATE", [req.params.id]);
    if (!r.rows[0]) { await client.query("ROLLBACK"); res.status(404).json({ error: "Request not found." }); return; }
    const request = r.rows[0];
    if (verifyGuardian === true) {
      if (!GUARDIAN_VERIFICATION_READY) {
        await client.query("ROLLBACK");
        res.status(409).json({ error: "Guardian approval is disabled until the operator approves an independent adult-age and guardian-authority verification procedure. The request can be reviewed, but cannot yet unlock children's processing." }); return;
      }
      if (request.kind !== "guardian" || status !== "resolved" || !request.profile_id ||
          adultAgeVerified !== true || authorityVerified !== true ||
          typeof verificationReference !== "string" || verificationReference.trim().length < 5 || verificationReference.length > 200 ||
          request.user_id === req.session.userId) {
        await client.query("ROLLBACK"); res.status(400).json({ error: "Independent adult-age and guardian-authority verification, an audit reference and resolved guardian request are required. You cannot verify yourself." }); return;
      }
      await client.query(
        `INSERT INTO guardian_verifications(profile_id,user_id,request_id,verified_by,verification_reference)
         VALUES($1,$2,$3,$4,$5) ON CONFLICT(profile_id) DO UPDATE SET
         request_id=excluded.request_id,verified_by=excluded.verified_by,
         verification_reference=excluded.verification_reference,verified_at=now(),revoked_at=NULL`,
        [request.profile_id, request.user_id, request.id, req.session.userId, encryptText(verificationReference.trim())],
      );
    }
    if (request.kind === "guardian" && status === "rejected") {
      await client.query("UPDATE guardian_verifications SET revoked_at=now() WHERE profile_id=$1 AND user_id=$2", [request.profile_id, request.user_id]);
      await client.query("UPDATE privacy_consents SET withdrawn_at=now() WHERE profile_id=$1 AND user_id=$2", [request.profile_id, request.user_id]);
    }
    await client.query("UPDATE privacy_requests SET status=$1,response=$2,updated_at=now() WHERE id=$3", [status, encryptText(response.trim()), req.params.id]);
    await client.query("COMMIT"); res.json({ success: true });
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
});

privacyRouter.use((_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("[privacy] request could not be completed");
  if (!res.headersSent) res.status(503).json({ error: "Privacy controls are temporarily unavailable. The operation was not confirmed; please retry." });
});
