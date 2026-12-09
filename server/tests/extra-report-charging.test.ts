/**
 * Integration tests for the extra_report credit-charging rule
 * (server/routes.ts's verifyOrChargeExtraReport, backed by
 * server/credits/wallet.ts).
 *
 * Rule under test: a reportId's spend transaction may only be reused as
 * "already paid for" while it has never been refunded. A refund is issued
 * whenever the analysis behind that reportId permanently failed, or a later
 * persistence step for it errored — at that point the credit is back in the
 * wallet, so a resubmission of the same reportId must be charged again, not
 * accepted for free.
 *
 * These run against the real database (same as the rest of this project's
 * credit-system code) since the behavior under test is a DB-backed ledger
 * query, not pure logic — a mock of the drizzle query chain would just
 * re-assert the mock's own behavior instead of proving the real SQL does
 * what the comment claims.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db.js";
import { users, creditWallets, creditTransactions } from "../../shared/schema.js";
import { verifyOrChargeExtraReport } from "../routes.js";
import { creditWallet, spendCredits, getBalance } from "../credits/wallet.js";
import { ACTION_COST } from "../credits/pricing.js";

async function makeTestUser(): Promise<number> {
  const [user] = await db
    .insert(users)
    .values({ email: `extra-report-test-${randomUUID()}@example.com`, password_hash: "test" })
    .returning({ id: users.id });
  return user.id;
}

async function cleanupUser(userId: number): Promise<void> {
  await db.delete(creditTransactions).where(eq(creditTransactions.user_id, userId));
  await db.delete(creditWallets).where(eq(creditWallets.user_id, userId));
  await db.delete(users).where(eq(users.id, userId));
}

describe("verifyOrChargeExtraReport", () => {
  const createdUserIds: number[] = [];

  afterAll(async () => {
    for (const id of createdUserIds) await cleanupUser(id);
  });

  it("charges a fresh reportId when no prior transaction exists", async () => {
    const userId = await makeTestUser();
    createdUserIds.push(userId);
    await creditWallet(userId, 5, "purchase", `topup-${randomUUID()}`);

    const balanceBefore = await getBalance(userId);
    const result = await verifyOrChargeExtraReport(userId, undefined);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const balanceAfter = await getBalance(userId);
    expect(balanceAfter).toBe(balanceBefore - ACTION_COST.extra_report);
  });

  it("reuses an existing unrefunded spend for the same reportId without charging again", async () => {
    const userId = await makeTestUser();
    createdUserIds.push(userId);
    await creditWallet(userId, 5, "purchase", `topup-${randomUUID()}`);

    const reportId = randomUUID();
    await spendCredits(userId, ACTION_COST.extra_report, "extra_report", reportId);
    const balanceAfterFirstCharge = await getBalance(userId);

    const result = await verifyOrChargeExtraReport(userId, reportId);
    expect(result).toEqual({ ok: true, reportId });
    const balanceAfterReuse = await getBalance(userId);
    expect(balanceAfterReuse).toBe(balanceAfterFirstCharge);
  });

  it("does NOT accept a refunded reportId as payment (regression: free-report bypass)", async () => {
    const userId = await makeTestUser();
    createdUserIds.push(userId);
    await creditWallet(userId, 5, "purchase", `topup-${randomUUID()}`);

    // Simulate /api/analyze charging, then permanently failing and
    // refunding — the same sequence a client sees on a non-transient
    // analysis error.
    const reportId = randomUUID();
    await spendCredits(userId, ACTION_COST.extra_report, "extra_report", reportId);
    await creditWallet(userId, ACTION_COST.extra_report, "refund", reportId, undefined, "extra_report");
    const balanceAfterRefund = await getBalance(userId);

    // A client resubmitting POST /reports with that same (refunded)
    // reportId must be charged a fresh credit, not waved through as
    // "already paid".
    const result = await verifyOrChargeExtraReport(userId, reportId);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // A NEW reportId must be minted — the refunded one must never be
    // reported back as still valid/paid.
    expect(result.reportId).not.toBe(reportId);
    const balanceAfterRetry = await getBalance(userId);
    expect(balanceAfterRetry).toBe(balanceAfterRefund - ACTION_COST.extra_report);
  });

  it("rejects a duplicate submission with insufficient balance instead of silently succeeding", async () => {
    const userId = await makeTestUser();
    createdUserIds.push(userId);
    // No top-up — wallet starts at zero once ensureWallet-style bonus is spent.
    await spendCredits(userId, ACTION_COST.extra_report, "extra_report", randomUUID());
    expect(await getBalance(userId)).toBe(0);

    const result = await verifyOrChargeExtraReport(userId, undefined);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.balance).toBe(0);
  });
});
