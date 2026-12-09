import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn(), release: vi.fn(), sender: vi.fn(), send: vi.fn(), event: vi.fn(),
}));
vi.mock("../db.js", () => ({ pool: { query: mocks.query } }));
vi.mock("../privacy/consent.js", () => ({ privacyLock: vi.fn(async () => mocks.release) }));
vi.mock("../privacy/policy.js", () => ({ DAY_MS: 86_400_000, RETENTION: { warningDays: 30, contactConfirmed: true } }));
vi.mock("../privacy/retentionMailer.js", () => ({
  retentionSenderReadiness: mocks.sender, sendRetentionWarning: mocks.send, retentionDeliveryEvent: mocks.event,
}));
import { applyDeliveryEvent, nextWarningAttempt, runInactivityWarnings, warningReviewEligible, type WarningDelivery } from "../privacy/inactivityWarnings.js";
import { recordRetentionActivity, retentionActivity } from "../privacy/retentionActivity.js";

const now = new Date("2026-10-17T00:00:00Z").getTime();
const day = 86_400_000;
const activity = "1720000000.123456"; // Native DB precision, not rounded JS milliseconds.
let account: { id: number; activity: string; retention_warning_at: string | null; retention_warning_delivery: WarningDelivery | null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RETENTION_WARNINGS_ENABLED", "true");
  account = { id: 987654, activity, retention_warning_at: null, retention_warning_delivery: null };
  mocks.sender.mockResolvedValue({ ready: true, from: "Notice <notice@example.invalid>" });
  mocks.send.mockResolvedValue("synthetic-provider-message");
  mocks.event.mockResolvedValue("delivered");
  mocks.query.mockImplementation(async (sql: string, params: any[] = []) => {
    if (sql.includes("information_schema.columns")) return { rows: [{ ready: true }] };
    if (sql.startsWith("SELECT id,")) return { rows: [structuredClone(account)] };
    if (sql.startsWith("SELECT email")) return { rows: [{ email: "synthetic@example.invalid" }] };
    if (sql.startsWith("UPDATE users SET retention_warning_delivery")) {
      if (params[1] !== account.activity) return { rowCount: 0 };
      account.retention_warning_delivery = JSON.parse(params[2]);
      account.retention_warning_at = params[3] ?? null;
      return { rowCount: 1, rows: [] };
    }
    return { rowCount: 1, rows: [] };
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("inactivity warning delivery safety", () => {
  it("does not treat transport acceptance as delivery", async () => {
    await runInactivityWarnings();
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(account.retention_warning_delivery?.state).toBe("accepted");
    expect(account.retention_warning_at).toBeNull();
    expect(warningReviewEligible(account)).toBe(false);
  });

  it("starts the 30-day clock only at locally observed provider delivery", async () => {
    await runInactivityWarnings();
    await runInactivityWarnings();
    const delivered = account.retention_warning_delivery!;
    expect(delivered.state).toBe("delivered");
    expect(account.retention_warning_at).toBe(delivered.deliveredAt);
    expect(warningReviewEligible(account, new Date(delivered.deliveredAt!).getTime() + 29 * day)).toBe(false);
    expect(warningReviewEligible(account, Math.max(new Date(delivered.notBefore).getTime(), new Date(delivered.deliveredAt!).getTime() + 30 * day))).toBe(true);
    const timestamp = delivered.deliveredAt;
    await runInactivityWarnings();
    expect(account.retention_warning_delivery?.deliveredAt).toBe(timestamp);
  });

  it.each(["bounced", "complained", "failed", "canceled", "suppressed"])("invalidates earlier proof after %s", (event) => {
    const w = nextWarningAttempt(activity, null, now)!;
    const delivered = applyDeliveryEvent({ ...w, messageId: "test" }, "delivered", now);
    const failed = applyDeliveryEvent(delivered, event, now + day);
    expect(failed.state).toBe("undeliverable");
    expect(failed.deliveredAt).toBeUndefined();
    expect(warningReviewEligible({ ...account, retention_warning_delivery: failed }, now + 60 * day)).toBe(false);
    expect(nextWarningAttempt(activity, failed, now + 60 * day)).toBeNull();
  });

  it.each(["sent", "queued", "delivery_delayed", "unavailable"])("never starts a deletion clock for %s", (event) => {
    const w = applyDeliveryEvent(nextWarningAttempt(activity, null, now)!, event, now);
    expect(w.deliveredAt).toBeUndefined();
    expect(warningReviewEligible({ ...account, retention_warning_delivery: w }, now + 60 * day)).toBe(false);
  });

  it("persists a failed send and bounds exponential retries", async () => {
    mocks.send.mockRejectedValue(new Error("synthetic provider failure"));
    await runInactivityWarnings();
    const first = account.retention_warning_delivery!;
    expect(first.state).toBe("failed");
    await runInactivityWarnings();
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(nextWarningAttempt(activity, first, Date.parse(first.nextRetryAt) - 1)).toBeNull();
    expect(nextWarningAttempt(activity, { ...first, attempts: 5 }, now + 60 * day)).toBeNull();
    expect(nextWarningAttempt(activity, first, Date.parse(first.nextRetryAt))?.attempts).toBe(2);
    expect(account.retention_warning_at).toBeNull();
  });

  it("blocks sends if domain verification is unavailable", async () => {
    mocks.sender.mockResolvedValue({ ready: false, code: "domain_check_unavailable" });
    const r = await runInactivityWarnings();
    expect(r.applied).toBe(false);
    expect(r.savedReportDeletionEnabled).toBe(false);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.query.mock.calls.some(([sql]) => /DELETE/i.test(sql))).toBe(false);
  });

  it("blocks sends without explicit operator enablement", async () => {
    vi.stubEnv("RETENTION_WARNINGS_ENABLED", "false");
    expect((await runInactivityWarnings()).applied).toBe(false);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("does not restore warning proof if activity happens during transport", async () => {
    mocks.send.mockImplementation(async () => {
      account.activity = "1792195200.654321";
      account.retention_warning_at = null;
      account.retention_warning_delivery = null;
      return "synthetic-message-after-reset";
    });
    await runInactivityWarnings();
    expect(account.retention_warning_delivery).toBeNull();
    expect(account.retention_warning_at).toBeNull();
  });

  it("clears retry state and delivery proof on account activity", async () => {
    await recordRetentionActivity(987654, true);
    expect(mocks.query).toHaveBeenCalledWith(expect.stringMatching(/retention_warning_at=NULL,\s*retention_warning_delivery=NULL/), [987654, true]);
  });

  it("does not record background GET polling as human activity", async () => {
    const next = vi.fn();
    await retentionActivity({ method: "GET", path: "/privacy/me", session: { userId: 987654 } } as any, {} as any, next);
    expect(mocks.query).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith();
  });

  it("requires matching activity cycle, receipt and promised date even after 30 days", () => {
    const delivered = applyDeliveryEvent({ ...nextWarningAttempt(activity, null, now)!, messageId: "test" }, "delivered", now);
    const eligible = { ...account, retention_warning_delivery: delivered, retention_warning_at: delivered.deliveredAt! };
    expect(warningReviewEligible(eligible, now + 30 * day)).toBe(false); // promised date is +32 days
    expect(warningReviewEligible(eligible, now + 32 * day)).toBe(true);
    expect(warningReviewEligible({ ...eligible, activity: "another-cycle" }, now + 60 * day)).toBe(false);
    expect(warningReviewEligible({ ...eligible, retention_warning_at: null }, now + 60 * day)).toBe(false);
  });
});
