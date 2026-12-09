import { randomUUID } from "node:crypto";
import { pool } from "../db.js";
import { privacyLock } from "./consent.js";
import { DAY_MS, RETENTION } from "./policy.js";
import { retentionDeliveryEvent, retentionSenderReadiness, sendRetentionWarning } from "./retentionMailer.js";

export interface WarningDelivery {
  activity: string;
  attempts: number;
  state: "pending" | "accepted" | "delivered" | "failed" | "undeliverable" | "delivery_unknown";
  attemptKey: string;
  nextRetryAt: string;
  notBefore: string;
  messageId?: string;
  deliveredAt?: string;
  checkedAt?: string;
}
interface InactiveAccount {
  id: number;
  activity: string;
  retention_warning_at: Date | string | null;
  retention_warning_delivery: WarningDelivery | null;
}
const dateValue = (value?: string | Date | null) => value ? new Date(value).getTime() : NaN;

/** Deliberately independent of the deletion enablement gate: eligible here
 * means "review candidate", NEVER permission to erase an account. */
export function warningReviewEligible(account: InactiveAccount, now = Date.now()): boolean {
  const w = account.retention_warning_delivery;
  return !!w && w.activity === account.activity && w.state === "delivered" &&
    !!w.messageId && Number.isFinite(dateValue(w.notBefore)) && dateValue(w.notBefore) <= now &&
    Number.isFinite(dateValue(w.deliveredAt)) &&
    dateValue(account.retention_warning_at) === dateValue(w.deliveredAt) &&
    now - dateValue(w.deliveredAt) >= RETENTION.warningDays * DAY_MS;
}

export function nextWarningAttempt(activity: string, previous: WarningDelivery | null, now = Date.now()): WarningDelivery | null {
  const old = previous?.activity === activity ? previous : null;
  if (old && (old.state !== "failed" && old.state !== "pending")) return null;
  if (old && (!Number.isInteger(old.attempts) || old.attempts >= 5 ||
      !Number.isFinite(dateValue(old.nextRetryAt)) || dateValue(old.nextRetryAt) > now)) return null;
  const attempts = (old?.attempts ?? 0) + 1;
  return {
    activity, attempts, state: "pending", attemptKey: randomUUID(),
    nextRetryAt: new Date(now + 2 ** (attempts - 1) * 3_600_000).toISOString(),
    // Allow delivery delay; the actual review clock starts at the later
    // locally observed delivery time and must still run for 30 full days.
    notBefore: new Date(now + (RETENTION.warningDays + 2) * DAY_MS).toISOString(),
  };
}

export function applyDeliveryEvent(warning: WarningDelivery, event: string, now = Date.now()): WarningDelivery {
  if (["bounced", "complained", "failed", "canceled", "suppressed"].includes(event)) {
    return { ...warning, state: "undeliverable", deliveredAt: undefined };
  }
  if (event === "delivered") {
    return { ...warning, state: "delivered", deliveredAt: warning.deliveredAt ?? new Date(now).toISOString() };
  }
  // A 2xx send, sent/queued/delayed event, or unavailable delivery API cannot
  // start the deletion clock. A later failure also invalidates old proof.
  return { ...warning, state: event === "unavailable" ? "delivery_unknown" : "accepted" };
}

async function schemaReady(): Promise<boolean> {
  const r = await pool.query(`SELECT EXISTS(
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='users' AND column_name='retention_warning_delivery'
  ) AS ready`);
  return r.rows[0].ready === true;
}
async function inactiveAccounts(): Promise<InactiveAccount[]> {
  // Keep the exact PostgreSQL epoch (including microseconds), not a JS Date
  // rounded to milliseconds, for the concurrent activity-reset check.
  const r = await pool.query(`SELECT id, extract(epoch from last_active_at)::text AS activity,
    retention_warning_at, retention_warning_delivery FROM users
    WHERE last_active_at < now()-interval '12 months'`);
  return r.rows;
}
export async function inactivityWarningPreview() {
  const sender = await retentionSenderReadiness();
  const ready = await schemaReady();
  const rows = ready ? await inactiveAccounts() : [];
  const byState: Record<string, number> = {};
  for (const row of rows) {
    const state = row.retention_warning_delivery?.activity === row.activity
      ? row.retention_warning_delivery.state : "needs_warning";
    byState[state] = (byState[state] ?? 0) + 1;
  }
  return {
    schemaReady: ready,
    senderVerified: sender.ready, senderBlock: sender.ready ? null : sender.code,
    warningSendingEnabled: process.env.RETENTION_WARNINGS_ENABLED === "true" && RETENTION.contactConfirmed,
    contactConfirmed: RETENTION.contactConfirmed,
    inactiveAccounts: rows.length, warningStates: byState,
    deletionReviewCandidates: rows.filter(r => warningReviewEligible(r)).length,
    savedReportDeletionEnabled: false, historicalDeletionEnabled: false,
    warningDaysAfterObservedDelivery: RETENTION.warningDays,
  };
}

async function saveDelivery(account: InactiveAccount, warning: WarningDelivery) {
  // A login or meaningful activity during transport invalidates the whole
  // warning. Never restore an older cycle after the reset, nor recreate an
  // account erased while a provider request was in flight.
  return pool.query(`UPDATE users SET retention_warning_delivery=$3::jsonb,
    retention_warning_at=$4 WHERE id=$1 AND extract(epoch from last_active_at)::text=$2
    AND last_active_at < now()-interval '12 months'`,
    [account.id, account.activity, JSON.stringify(warning), warning.state === "delivered" ? warning.deliveredAt : null]);
}

/** Explicit opt-in is required even for sending warnings. There is NO
 * automatic erasure function in this module. Bounded batches and durable
 * attempts prevent an outage from causing unbounded retry email. */
export async function runInactivityWarnings() {
  const preview = await inactivityWarningPreview();
  if (!preview.schemaReady || !preview.senderVerified || !preview.warningSendingEnabled) {
    return { ...preview, applied: false, sent: 0, checked: 0 };
  }
  const sender = await retentionSenderReadiness();
  if (!sender.ready) return { ...preview, applied: false, sent: 0, checked: 0 };
  let sent = 0, checked = 0;
  const deadline = Date.now() + 20_000;
  const priority = (a: InactiveAccount) => {
    const w = a.retention_warning_delivery;
    if (!w || w.activity !== a.activity || nextWarningAttempt(a.activity, w)) return 0;
    return ["accepted", "delivery_unknown"].includes(w.state) ? 1 : 2;
  };
  const candidates = (await inactiveAccounts()).sort((a, b) => priority(a) - priority(b) ||
    (dateValue(a.retention_warning_delivery?.checkedAt) || 0) - (dateValue(b.retention_warning_delivery?.checkedAt) || 0));
  for (const candidate of candidates.filter(a => {
    const w = a.retention_warning_delivery;
    return !w || w.activity !== a.activity || ["accepted", "delivered", "delivery_unknown"].includes(w.state) || nextWarningAttempt(a.activity, w);
  }).slice(0, 25)) {
    if (Date.now() >= deadline) break;
    const release = await privacyLock(`privacy:user:${candidate.id}`);
    try {
      // Re-read inside the same privacy lock used by consent and erasure.
      const account = (await inactiveAccounts()).find(a => a.id === candidate.id);
      if (!account) continue;
      const old = account.retention_warning_delivery;
      if (old?.activity === account.activity && old.messageId &&
          ["accepted", "delivered", "delivery_unknown"].includes(old.state)) {
        let event: string;
        try { event = await retentionDeliveryEvent(old.messageId); }
        catch { event = "unavailable"; }
        await saveDelivery(account, { ...applyDeliveryEvent(old, event), checkedAt: new Date().toISOString() });
        checked++;
        continue;
      }
      const warning = nextWarningAttempt(account.activity, old);
      if (!warning) continue;
      // Claim durably before transport. A process crash leaves a bounded,
      // retriable pending attempt, not a false "delivered" receipt.
      if (!(await saveDelivery(account, warning)).rowCount) continue;
      const recipient = await pool.query(`SELECT email FROM users
        WHERE id=$1 AND extract(epoch from last_active_at)::text=$2
        AND last_active_at < now()-interval '12 months'`, [account.id, account.activity]);
      if (!recipient.rows[0]) continue;
      try {
        warning.messageId = await sendRetentionWarning(recipient.rows[0].email, sender.from, warning.notBefore, warning.attemptKey);
        warning.state = "accepted";
        sent++;
      } catch { warning.state = "failed"; }
      await saveDelivery(account, warning);
    } finally { await release(); }
  }
  return { ...preview, applied: true, sent, checked, savedReportDeletionEnabled: false };
}

