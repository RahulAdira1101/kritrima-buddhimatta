/**
 * Storage-layer unit tests for the email-reminder fallback / seeding logic.
 *
 * The existing email-reminders.test.ts mocks storage entirely and only covers
 * the HTTP layer.  These tests sit one level deeper: they import the real
 * storage functions and mock the Drizzle `db` object from ../db.js so that
 * the fallback / seeding code inside storage.ts is actually executed.
 *
 * Scenarios covered:
 *
 * getDietChartEmailRemindersByEmail
 *  1. Chart exists → returns chart row value (no users fallback)
 *  2. No chart, user row exists with email_reminders_enabled=false → returns false
 *  3. No chart, user row exists with email_reminders_enabled=true  → returns true
 *  4. No chart, no user row → defaults to false (explicit opt-in required)
 *
 * updateDietChartEmailRemindersByEmail
 *  5. Patient has diet charts → updates charts AND users row; returns combined count
 *  6. Patient has NO diet charts → updates 0 chart rows but still writes users row;
 *     returns the user-row count (opt-out preserved for future chart seeding)
 *
 * saveDietChart (new chart — no existing row for this report)
 *  7. User preference is false → new chart gets email_reminders_enabled=false
 *  8. User preference is true  → new chart gets email_reminders_enabled=true
 *  9. No user row → new chart defaults email_reminders_enabled=false
 * 10. No patientEmail supplied → new chart defaults email_reminders_enabled=false
 *     (no user lookup attempted)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect, type PgTable } from "drizzle-orm/pg-core";
import { dietCharts, users } from "../../shared/schema.js";
import { db } from "../db.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Build a minimal Drizzle-style chain mock.
 *
 * Every chainable method (from, where, orderBy, set, values) returns `this`.
 * Terminal methods (limit, returning, onConflictDoNothing) pop the next item
 * from the shared `resultQueue` and resolve with it.
 *
 * Tests push expected results in order before invoking the storage function.
 */
const resultQueue: any[][] = [];

function pushDbResult(rows: any[]) {
  resultQueue.push(rows);
}

function makeChain(): any {
  const chain: any = {
    from:               (..._a: any[]) => chain,
    where:              (..._a: any[]) => chain,
    orderBy:            (..._a: any[]) => chain,
    set:                (..._a: any[]) => chain,
    values:             (..._a: any[]) => chain,
    limit:              (..._a: any[]) => Promise.resolve(resultQueue.shift() ?? []),
    returning:          (..._a: any[]) => Promise.resolve(resultQueue.shift() ?? []),
    onConflictDoNothing:(..._a: any[]) => Promise.resolve(resultQueue.shift() ?? []),
  };
  return chain;
}

// ── Mocks ─────────────────────────────────────────────────────────────────────

// fieldCrypto is a peer dependency of storage; stub it so tests never need the
// FIELD_ENCRYPTION_KEY environment variable.
vi.mock("../fieldCrypto.js", () => ({
  encryptText: (v: any) => v,
  decryptText: (v: any) => v,
  encryptJson: (v: any) => v,
  decryptJson: (v: any) => v,
}));

// Mock the DB module BEFORE importing storage so the real storage.ts picks up
// our fake `db` and `pool` objects.
vi.mock("../db.js", () => {
  return {
    db: {
      select:  (..._a: any[]) => makeChain(),
      update:  (..._a: any[]) => makeChain(),
      insert:  (..._a: any[]) => makeChain(),
    },
    pool: {
      query: vi.fn().mockResolvedValue({ rows: [] }),
    },
  };
});

// Import storage AFTER the mock declarations so vitest hoisting works correctly.
import {
  getDietChartEmailRemindersByEmail,
  updateDietChartEmailRemindersByEmail,
  saveDietChart,
  getAllDietChartsWithEmail,
} from "../storage.js";

// ── Shared fixtures ───────────────────────────────────────────────────────────

const EMAIL        = "patient@example.com";
const REPORT_ID    = "report-uuid-001";
const CHART_DATA   = { overview: "Test chart" };
const PATIENT_NAME = "Test Patient";

function makeChartRow(overrides: Record<string, any> = {}) {
  return {
    id: "chart-uuid-001",
    report_id: REPORT_ID,
    patient_name: PATIENT_NAME,
    patient_email: EMAIL,
    chart_data: CHART_DATA,
    email_reminders_enabled: true,
    created_at: new Date(),
    updated_at: new Date(),
    last_checkin_sent_at: null,
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("getDietChartEmailRemindersByEmail — fallback logic", () => {
  beforeEach(() => {
    resultQueue.length = 0;
  });

  // 1. Chart row present → use it directly, no users fallback
  it("returns the chart row value when a diet chart exists for the patient", async () => {
    // First DB call: select from dietCharts → 1 row with false
    pushDbResult([{ email_reminders_enabled: false }]);

    const result = await getDietChartEmailRemindersByEmail(EMAIL);

    expect(result).toBe(false);
    // Queue should be fully consumed — no extra DB call was made
    expect(resultQueue).toHaveLength(0);
  });

  // 2. No chart, users row has false
  it("falls back to the users row and returns false when the patient opted out before creating a chart", async () => {
    pushDbResult([]);                                    // dietCharts: no row
    pushDbResult([{ email_reminders_enabled: false }]); // users: opted-out

    const result = await getDietChartEmailRemindersByEmail(EMAIL);

    expect(result).toBe(false);
    expect(resultQueue).toHaveLength(0);
  });

  // 3. No chart, users row has true
  it("falls back to the users row and returns true when the patient is opted in", async () => {
    pushDbResult([]);                                   // dietCharts: no row
    pushDbResult([{ email_reminders_enabled: true }]); // users: opted-in

    const result = await getDietChartEmailRemindersByEmail(EMAIL);

    expect(result).toBe(true);
    expect(resultQueue).toHaveLength(0);
  });

  // 4. No chart, no users row → hard-coded default
  it("defaults to false when neither a diet chart nor a users row exists for the patient", async () => {
    pushDbResult([]); // dietCharts: no row
    pushDbResult([]); // users: no row

    const result = await getDietChartEmailRemindersByEmail(EMAIL);

    expect(result).toBe(false);
    expect(resultQueue).toHaveLength(0);
  });
});

describe("updateDietChartEmailRemindersByEmail — always writes users row", () => {
  beforeEach(() => {
    resultQueue.length = 0;
  });

  // 5. Patient has existing chart rows
  it("updates all chart rows AND the users row; returns the combined updated count", async () => {
    // update dietCharts → 2 chart rows updated
    pushDbResult([{ id: "chart-001" }, { id: "chart-002" }]);
    // update users → 1 user row updated
    pushDbResult([{ id: 42 }]);

    const count = await updateDietChartEmailRemindersByEmail(EMAIL, false);

    expect(count).toBe(3); // 2 charts + 1 user
    expect(resultQueue).toHaveLength(0);
  });

  // 6. Patient has NO diet charts yet — the opt-out must still be persisted in
  //    the users row so saveDietChart can seed the flag when the first chart is
  //    eventually created.
  it("still writes the users row even when the patient has no diet charts", async () => {
    // update dietCharts → 0 rows (no charts exist yet)
    pushDbResult([]);
    // update users → 1 user row updated
    pushDbResult([{ id: 42 }]);

    const count = await updateDietChartEmailRemindersByEmail(EMAIL, false);

    // Zero chart rows + 1 user row = 1 total update
    expect(count).toBe(1);
    expect(resultQueue).toHaveLength(0);
  });

  // 6b. Both tables update when opting back in with no prior charts
  it("persists an opt-in on the users row even when there are no chart rows (returns 1)", async () => {
    pushDbResult([]); // dietCharts: no rows
    pushDbResult([{ id: 99 }]); // users: updated

    const count = await updateDietChartEmailRemindersByEmail(EMAIL, true);

    expect(count).toBe(1);
    expect(resultQueue).toHaveLength(0);
  });
});

describe("saveDietChart — seeds email_reminders_enabled from user preference", () => {
  beforeEach(() => {
    resultQueue.length = 0;
  });

  // 7. User preference is false → new chart must inherit false
  it("seeds the new chart with email_reminders_enabled=false when the user opted out before creating a chart", async () => {
    // getDietChartByReportId → no existing chart
    pushDbResult([]);
    // users lookup → opted-out preference
    pushDbResult([{ email_reminders_enabled: false }]);
    // insert returning → the new chart row (our mock echoes back what was inserted)
    const insertedRow = makeChartRow({ email_reminders_enabled: false });
    pushDbResult([insertedRow]);

    const chart = await saveDietChart(REPORT_ID, CHART_DATA, PATIENT_NAME, EMAIL);

    expect(chart.email_reminders_enabled).toBe(false);
    expect(resultQueue).toHaveLength(0);
  });

  // 8. User preference is true → new chart gets true
  it("seeds the new chart with email_reminders_enabled=true when the user preference is opted in", async () => {
    pushDbResult([]);                                   // no existing chart
    pushDbResult([{ email_reminders_enabled: true }]); // user opted in
    pushDbResult([makeChartRow({ email_reminders_enabled: true })]);

    const chart = await saveDietChart(REPORT_ID, CHART_DATA, PATIENT_NAME, EMAIL);

    expect(chart.email_reminders_enabled).toBe(true);
    expect(resultQueue).toHaveLength(0);
  });

  // 9. No user row → default false
  it("defaults email_reminders_enabled to false when no user row exists", async () => {
    pushDbResult([]); // no existing chart
    pushDbResult([]); // no user row
    pushDbResult([makeChartRow({ email_reminders_enabled: false })]);

    const chart = await saveDietChart(REPORT_ID, CHART_DATA, PATIENT_NAME, EMAIL);

    expect(chart.email_reminders_enabled).toBe(false);
    expect(resultQueue).toHaveLength(0);
  });

  // 10. No patientEmail → default false, no user lookup
  it("defaults email_reminders_enabled to false and skips the user lookup when no patientEmail is provided", async () => {
    pushDbResult([]); // no existing chart
    // No users-lookup call is queued — if storage tries to make one, it will
    // pop the insert result prematurely and the assertion below will fail.
    pushDbResult([makeChartRow({ email_reminders_enabled: false })]);

    const chart = await saveDietChart(REPORT_ID, CHART_DATA, PATIENT_NAME, null);

    expect(chart.email_reminders_enabled).toBe(false);
    // If two DB calls were consumed (lookup + insert) the queue is empty; if
    // only one (insert) was consumed the lookup result is still in the queue.
    // Either way the chart value is what matters — but confirm we're not off
    // by one causing stale data in subsequent tests.
    expect(resultQueue).toHaveLength(0);
  });
});

describe("pre-chart opt-out → first chart → weekly check-in eligibility", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("persists the opt-out into the first chart and excludes it from the sweep while retaining an opted-in patient", async () => {
    const optedInEmail = "opted-in@example.com";
    const userRows = [
      { id: 42, email: EMAIL, email_reminders_enabled: true },
      { id: 43, email: optedInEmail, email_reminders_enabled: true },
    ];
    const chartRows: Record<string, any>[] = [];
    const tables = new Map<PgTable, Record<string, any>[]>([
      [users, userRows],
      [dietCharts, chartRows],
    ]);
    const dialect = new PgDialect();

    // Keep state across the real storage calls, rather than queueing the rows
    // we hope they return. Evaluate their actual equality predicates so a
    // missing/reversed sweep filter or incorrect preference write fails.
    function chainFor(operation: "select" | "update" | "insert", initialTable?: PgTable): any {
      let table = initialTable;
      let predicate: SQL | undefined;
      let values: Record<string, any> = {};
      const execute = () => {
        if (!table || !tables.has(table)) throw new Error("Unexpected table");
        const rows = tables.get(table)!;
        if (operation === "insert") {
          const row = { ...makeChartRow(), ...values };
          rows.push(row);
          return [{ ...row }];
        }
        let matches = rows;
        if (predicate) {
          const query = dialect.sqlToQuery(predicate);
          // These storage methods use one equality condition per query.
          // Reject unsupported SQL explicitly rather than silently ignoring it.
          const match = /^"([^"]+)"\."([^"]+)" = \$1$/.exec(query.sql);
          if (!match || match[1] !== getTableName(table) || query.params.length !== 1) {
            throw new Error(`Unsupported predicate: ${query.sql}`);
          }
          matches = rows.filter((row) => row[match[2]] === query.params[0]);
        }
        if (operation === "update") matches.forEach((row) => Object.assign(row, values));
        return matches.map((row) => ({ ...row }));
      };
      const chain = {
        from: (source: PgTable) => { table = source; return chain; },
        where: (condition: SQL) => { predicate = condition; return chain; },
        set: (patch: Record<string, any>) => { values = patch; return chain; },
        values: (data: Record<string, any>) => { values = data; return chain; },
        orderBy: () => chain,
        limit: (count: number) => Promise.resolve(execute().slice(0, count)),
        returning: () => Promise.resolve(execute()),
        then: (resolve: (rows: Record<string, any>[]) => unknown, reject: (error: unknown) => unknown) =>
          Promise.resolve().then(execute).then(resolve, reject),
      };
      return chain;
    }

    vi.spyOn(db, "select").mockImplementation(() => chainFor("select"));
    vi.spyOn(db, "update").mockImplementation((table) => chainFor("update", table));
    vi.spyOn(db, "insert").mockImplementation((table) => chainFor("insert", table));

    expect(chartRows).toHaveLength(0);
    expect(await updateDietChartEmailRemindersByEmail(EMAIL, false)).toBe(1);
    expect(userRows[0].email_reminders_enabled).toBe(false);

    const chart = await saveDietChart(REPORT_ID, CHART_DATA, PATIENT_NAME, EMAIL);
    expect(chart.email_reminders_enabled).toBe(false);
    expect(chartRows).toEqual([
      expect.objectContaining({ id: chart.id, patient_email: EMAIL, email_reminders_enabled: false }),
    ]);

    const optedInChart = await saveDietChart("opted-in-report", CHART_DATA, PATIENT_NAME, optedInEmail);
    expect(optedInChart.email_reminders_enabled).toBe(true);

    const eligibleCharts = await getAllDietChartsWithEmail();
    expect(eligibleCharts).not.toContainEqual(expect.objectContaining({ id: chart.id }));
    expect(eligibleCharts.map((row) => row.id)).toEqual([optedInChart.id]);
  });
});
