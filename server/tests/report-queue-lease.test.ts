/**
 * Integration tests for the report-analysis queue's exclusive-claim /
 * lease-token guard (server/storage.ts markReportProcessing /
 * markReportComplete / markReportFailedAttempt).
 *
 * These run against the real database — the behavior under test is a
 * concurrent-UPDATE race, which a mocked query builder cannot faithfully
 * reproduce.
 *
 * Rule under test: `markReportProcessing` hands each claim an
 * `analysis_attempts` value that acts as a lease/version token. A worker
 * that finishes (complete or fail) must present the exact token it was
 * handed — if a different worker has since re-claimed the row (e.g. this
 * worker was wrongly judged stale and replaced while still running), the
 * stale worker's finalize call must be rejected instead of overwriting the
 * new claimant's in-flight attempt or resurrecting a row into a terminal
 * state it shouldn't have won.
 */
import { describe, it, expect, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db.js";
import { users, healthReports, creditWallets, creditTransactions } from "../../shared/schema.js";
import { markReportProcessing, markReportComplete, markReportFailedAttempt } from "../storage.js";

async function makeTestUser(): Promise<number> {
  const [user] = await db
    .insert(users)
    .values({ email: `queue-lease-test-${randomUUID()}@example.com`, password_hash: "test" })
    .returning({ id: users.id });
  return user.id;
}

async function makeQueuedReport(userId: number, attempts = 0): Promise<string> {
  const id = randomUUID();
  await db.insert(healthReports).values({
    id,
    report_type: "Medical Report",
    file_name: "lease-test.pdf",
    file_type: "pdf",
    file_url: "/lease-test.pdf",
    user_id: userId,
    preferred_language: "English",
    analysis_status: "queued",
    analysis_attempts: attempts,
  } as any);
  return id;
}

async function cleanupUser(userId: number): Promise<void> {
  await db.delete(healthReports).where(eq(healthReports.user_id, userId));
  await db.delete(creditTransactions).where(eq(creditTransactions.user_id, userId));
  await db.delete(creditWallets).where(eq(creditWallets.user_id, userId));
  await db.delete(users).where(eq(users.id, userId));
}

describe("report queue lease/version guard", () => {
  const createdUserIds: number[] = [];

  afterAll(async () => {
    for (const id of createdUserIds) await cleanupUser(id);
  });

  it("rejects a stale worker's completion once a newer worker has re-claimed the row", async () => {
    const userId = await makeTestUser();
    createdUserIds.push(userId);
    const reportId = await makeQueuedReport(userId, 3);

    // Worker A claims the row (attempts -> 4).
    const attemptsA = await markReportProcessing(reportId);
    expect(attemptsA).toBe(4);

    // Worker A is wrongly judged stale (e.g. long GC pause) and a second
    // worker re-claims the same row (attempts -> 5) — the current design
    // permits this once a claim looks stale, so worker B is a legitimate
    // new owner.
    await db
      .update(healthReports)
      .set({ analysis_last_attempt_at: new Date(Date.now() - 10 * 60 * 1000) })
      .where(eq(healthReports.id, reportId));
    const attemptsB = await markReportProcessing(reportId);
    expect(attemptsB).toBe(5);

    // Worker A (still holding its stale attemptsA=4 token) now finishes —
    // this must be rejected, not allowed to finalize a row worker B owns.
    const wonA = await markReportComplete(reportId, attemptsA!, { findings: [] }, [], "test", {});
    expect(wonA).toBe(false);

    // Worker B (the real current owner) can still terminally fail the row.
    const failB = await markReportFailedAttempt(reportId, attemptsB!, "worker B terminal failure");
    expect(failB).toEqual({ status: "failed", transitioned: true });

    const [row] = await db.select().from(healthReports).where(eq(healthReports.id, reportId));
    expect(row.analysis_status).toBe("failed");
    expect(row.analysis_attempts).toBe(5);
  });

  it("only transitions to complete once, even if two callers race with the same token", async () => {
    const userId = await makeTestUser();
    createdUserIds.push(userId);
    const reportId = await makeQueuedReport(userId, 0);

    const attempts = await markReportProcessing(reportId);
    expect(attempts).toBe(1);

    const [firstWin, secondWin] = await Promise.all([
      markReportComplete(reportId, attempts!, { findings: ["a"] }, [], "test", {}),
      markReportComplete(reportId, attempts!, { findings: ["b"] }, [], "test", {}),
    ]);
    // Exactly one of the two concurrent completions may win — a genuinely
    // atomic guarded UPDATE can never let both succeed.
    expect([firstWin, secondWin].filter(Boolean).length).toBe(1);

    const [row] = await db.select().from(healthReports).where(eq(healthReports.id, reportId));
    expect(row.analysis_status).toBe("complete");
  });

  it("does not let a second markReportProcessing claim a live (non-stale) processing row", async () => {
    const userId = await makeTestUser();
    createdUserIds.push(userId);
    const reportId = await makeQueuedReport(userId, 0);

    const first = await markReportProcessing(reportId);
    expect(first).toBe(1);

    // Immediately re-claiming (no staleness elapsed) must fail — this is
    // the guard that stops a fire-and-forget call and a sweep pass from
    // both processing the same report at once.
    const second = await markReportProcessing(reportId);
    expect(second).toBeNull();
  });
});
