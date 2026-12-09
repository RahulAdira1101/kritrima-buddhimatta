/**
 * Regression coverage for the push-diff drift check (server/schemaDrift.ts's
 * findPushDrift / formatPushDrift).
 *
 * findPushDrift wraps drizzle-kit's `pushSchema` (the same diff engine
 * `drizzle-kit push` uses) so it can be run read-only, non-interactively.
 * There is no automated test for it today, so a future change to this
 * wrapper — or an unrelated drizzle-kit upgrade that changes what `pushSchema`
 * returns or throws — could silently stop catching constraint-name mismatches
 * and undeclared-table drops, with nobody noticing until a real
 * `drizzle-kit push` hit a data-loss prompt in production.
 *
 * `drizzle-kit/api`'s `pushSchema` is mocked rather than run against a real
 * database: findPushDrift's own logic (pass through hasDataLoss/warnings/
 * statementsToExecute, and convert a TTY-prompt failure into
 * `hasDataLoss: true` instead of crashing) is what this task is protecting,
 * and mocking lets each scenario (clean / constraint mismatch / undeclared
 * table / TTY failure / unrelated error) be reproduced deterministically
 * without mutating a shared dev database out from under the running app.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const pushSchemaMock = vi.fn();

vi.mock("drizzle-kit/api", () => ({
  pushSchema: (...args: any[]) => pushSchemaMock(...args),
}));

// findPushDrift constructs `drizzle(pool, { schema })` before calling
// pushSchema, but never queries through it directly (pushSchema is mocked),
// so a minimal stand-in pool is enough.
const fakePool = {} as any;

import { findPushDrift, formatPushDrift } from "../schemaDrift.js";

beforeEach(() => {
  pushSchemaMock.mockReset();
});

describe("findPushDrift", () => {
  it("reports clean when shared/schema.ts matches the database", async () => {
    pushSchemaMock.mockResolvedValue({
      hasDataLoss: false,
      warnings: [],
      statementsToExecute: [],
    });

    const result = await findPushDrift(fakePool);

    expect(result.hasDataLoss).toBe(false);
    expect(result.statementsToExecute).toEqual([]);
  });

  it("reports hasDataLoss for a constraint-name mismatch (e.g. users_email_key vs users_email_unique)", async () => {
    pushSchemaMock.mockResolvedValue({
      hasDataLoss: true,
      warnings: [
        "· You're about to delete unique constraint users_email_key on users table",
      ],
      statementsToExecute: [
        'ALTER TABLE "users" DROP CONSTRAINT "users_email_key";',
        'ALTER TABLE "users" ADD CONSTRAINT "users_email_unique" UNIQUE("email");',
      ],
    });

    const result = await findPushDrift(fakePool);

    expect(result.hasDataLoss).toBe(true);
    expect(result.statementsToExecute.join("\n")).toMatch(/users_email_unique/);
  });

  it("reports hasDataLoss for an undeclared table drizzle-kit would offer to DROP", async () => {
    pushSchemaMock.mockResolvedValue({
      hasDataLoss: true,
      warnings: ["· You're about to delete legacy_reports table with 42 items"],
      statementsToExecute: ['DROP TABLE "legacy_reports";'],
    });

    const result = await findPushDrift(fakePool);

    expect(result.hasDataLoss).toBe(true);
    expect(result.statementsToExecute).toContain('DROP TABLE "legacy_reports";');
  });

  it("passes through pending, non-destructive statements without flagging data loss", async () => {
    pushSchemaMock.mockResolvedValue({
      hasDataLoss: false,
      warnings: [],
      statementsToExecute: ['CREATE TABLE "new_table" (...);'],
    });

    const result = await findPushDrift(fakePool);

    expect(result.hasDataLoss).toBe(false);
    expect(result.statementsToExecute).toEqual(['CREATE TABLE "new_table" (...);']);
  });

  it("converts a TTY-prompt failure into hasDataLoss: true instead of crashing", async () => {
    pushSchemaMock.mockRejectedValue(
      new Error("Interactive prompts require a TTY terminal, no TTY provided."),
    );

    const result = await findPushDrift(fakePool);

    expect(result.hasDataLoss).toBe(true);
    expect(result.statementsToExecute).toEqual([]);
    expect(result.warnings.join("\n")).toMatch(/interactive/i);
  });

  it("matches the TTY message case-insensitively (drizzle-kit's exact wording isn't guaranteed)", async () => {
    pushSchemaMock.mockRejectedValue(
      new Error("INTERACTIVE PROMPTS REQUIRE A TTY TERMINAL"),
    );

    const result = await findPushDrift(fakePool);

    expect(result.hasDataLoss).toBe(true);
  });

  it("re-throws an unrelated error instead of swallowing it as drift", async () => {
    pushSchemaMock.mockRejectedValue(new Error("connection terminated unexpectedly"));

    await expect(findPushDrift(fakePool)).rejects.toThrow("connection terminated unexpectedly");
  });
});

describe("formatPushDrift", () => {
  it("renders warnings and pending statements", () => {
    const text = formatPushDrift({
      hasDataLoss: false,
      warnings: ["some warning"],
      statementsToExecute: ["CREATE TABLE foo (...);"],
    });

    expect(text).toMatch(/some warning/);
    expect(text).toMatch(/CREATE TABLE foo/);
    expect(text).not.toMatch(/DATA-DESTRUCTIVE/);
  });

  it("calls out data-destructive drift explicitly", () => {
    const text = formatPushDrift({
      hasDataLoss: true,
      warnings: ["drop warning"],
      statementsToExecute: ['DROP TABLE "legacy_reports";'],
    });

    expect(text).toMatch(/DATA-DESTRUCTIVE/);
  });

  it("produces an empty string when there is nothing to report", () => {
    const text = formatPushDrift({ hasDataLoss: false, warnings: [], statementsToExecute: [] });
    expect(text).toBe("");
  });
});
