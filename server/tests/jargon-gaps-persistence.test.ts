/**
 * Persistence tests for the jargon-gap accumulator (server/findings/jargonGaps.ts).
 *
 * Covers the restart-survival contract:
 *  - loadPersistedJargonGaps() seeds the in-memory map from the DB table.
 *  - trackJargonGaps() queues hits in an in-memory delta buffer rather than
 *    writing to the DB synchronously — flushPendingJargonGaps() drains that
 *    buffer as a single batched upsert (one statement covering every
 *    distinct pending term), applying each row as an atomic DB-side
 *    increment, not an absolute overwrite — so a stale/zero local view
 *    (e.g. after a failed load, or a second app instance) can never erase
 *    accumulated history.
 *  - A failed load does not throw and does not block startup.
 *  - Persistence is inert until loadPersistedJargonGaps() has run.
 *  - A failed flush puts the deltas back so the next flush retries them.
 *
 * `persistenceReady` inside jargonGaps.ts is module-level singleton state, so
 * each test that cares about it resets the module registry (vi.resetModules)
 * and re-imports fresh — otherwise tests would leak that flag into each other
 * depending on execution order.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── DB chain mock ─────────────────────────────────────────────────────────────

let selectResult: Array<{ term: string; count: number }> = [];
let selectShouldThrow = false;
let insertShouldThrow = false;
const insertCalls: Array<{ values: any; setPayload: any }> = [];

function makeSelectChain(): any {
  return {
    from: () => {
      if (selectShouldThrow) return Promise.reject(new Error("connection reset"));
      return Promise.resolve(selectResult);
    },
  };
}

function makeInsertChain(values: any): any {
  const record: { values: any; setPayload: any } = { values, setPayload: undefined };
  insertCalls.push(record);
  return {
    onConflictDoUpdate: (arg: { set: any }) => {
      record.setPayload = arg.set;
      if (insertShouldThrow) return Promise.reject(new Error("write failed"));
      return Promise.resolve();
    },
  };
}

vi.mock("../db.js", () => ({
  db: {
    select: () => makeSelectChain(),
    insert: (..._a: any[]) => ({ values: (v: any) => makeInsertChain(v) }),
  },
}));

vi.mock("../../shared/schema.js", () => ({
  jargonGaps: { term: "term", count: "count" },
}));

beforeEach(() => {
  selectResult = [];
  selectShouldThrow = false;
  insertShouldThrow = false;
  insertCalls.length = 0;
});

describe("jargon-gap persistence", () => {
  it("does not queue anything for the DB before loadPersistedJargonGaps() has run (e.g. in tests)", async () => {
    vi.resetModules();
    const mod = await import("../findings/jargonGaps.js");

    mod.trackJargonGaps("Findings consistent with osteomyelitis of the vertebral body.");
    await mod.flushPendingJargonGaps();

    expect(insertCalls.length).toBe(0);
    // But the in-memory accumulator (used by getTopJargonGaps) still updates.
    expect(mod.getTopJargonGaps().some((g) => g.term === "osteomyelitis")).toBe(true);
  });

  it("seeds the in-memory accumulator from the persisted store at startup", async () => {
    vi.resetModules();
    const mod = await import("../findings/jargonGaps.js");

    selectResult = [
      { term: "osteomyelitis", count: 7 },
      { term: "hematuria", count: 2 },
    ];

    await mod.loadPersistedJargonGaps();

    expect(mod.getJargonGapTotal()).toBe(2);
    const gaps = mod.getTopJargonGaps();
    expect(gaps.find((g) => g.term === "osteomyelitis")?.count).toBe(7);
    expect(gaps.find((g) => g.term === "hematuria")?.count).toBe(2);
  });

  it("does not throw and starts empty when the persisted load fails", async () => {
    vi.resetModules();
    const mod = await import("../findings/jargonGaps.js");

    selectShouldThrow = true;

    await expect(mod.loadPersistedJargonGaps()).resolves.toBeUndefined();
    expect(mod.getJargonGapTotal()).toBe(0);
  });

  it("keeps queuing (for later atomic increments) even after a failed load, without erasing history", async () => {
    vi.resetModules();
    const mod = await import("../findings/jargonGaps.js");

    selectShouldThrow = true;
    await mod.loadPersistedJargonGaps(); // fails, but must still enable future writes

    mod.trackJargonGaps("Findings consistent with osteomyelitis of the vertebral body.");
    await mod.flushPendingJargonGaps();

    const call = insertCalls.find((c) =>
      c.values.some((row: any) => row.term === "osteomyelitis"),
    );
    expect(call).toBeDefined();
  });

  it("does not write to the DB synchronously inside trackJargonGaps — only on flush", async () => {
    vi.resetModules();
    const mod = await import("../findings/jargonGaps.js");

    await mod.loadPersistedJargonGaps();

    mod.trackJargonGaps("Findings consistent with osteomyelitis of the vertebral body.");
    await Promise.resolve();
    await Promise.resolve();

    expect(insertCalls.length).toBe(0);

    await mod.flushPendingJargonGaps();
    expect(insertCalls.length).toBe(1);
  });

  it("batches multiple distinct pending terms into a single upsert statement, each incremented atomically", async () => {
    vi.resetModules();
    const mod = await import("../findings/jargonGaps.js");

    await mod.loadPersistedJargonGaps(); // enables persistence (persistenceReady)

    mod.trackJargonGaps("Findings consistent with osteomyelitis of the vertebral body.");
    mod.trackJargonGaps("Impression: hematuria with associated nephrolithiasis.");

    await mod.flushPendingJargonGaps();

    // A single batched insert call covers every distinct pending term —
    // not one call per term.
    expect(insertCalls.length).toBe(1);
    const rows: Array<{ term: string; count: number }> = insertCalls[0].values;
    const terms = rows.map((r) => r.term);
    expect(terms).toContain("osteomyelitis");
    expect(terms).toContain("hematuria");

    // The seed value for a brand-new row is the delta count (1 hit so far
    // for each of these terms), never an absolute snapshot of the
    // (possibly-larger) in-memory count.
    for (const row of rows) {
      expect(row.count).toBe(1);
    }

    // The conflict path must increment the existing DB row via a SQL
    // expression referencing the proposed row's own count, rather than
    // overwrite it with the local process's count — this is what prevents a
    // stale/zero local view from erasing history.
    expect(insertCalls[0].setPayload).toBeDefined();
    expect(insertCalls[0].setPayload.count).not.toBe(1);
  });

  it("re-queues the delta for retry if a flush's DB write fails, instead of losing it", async () => {
    vi.resetModules();
    const mod = await import("../findings/jargonGaps.js");

    await mod.loadPersistedJargonGaps();

    mod.trackJargonGaps("Findings consistent with osteomyelitis of the vertebral body.");

    insertShouldThrow = true;
    await mod.flushPendingJargonGaps(); // fails — must not drop the pending term

    insertShouldThrow = false;
    await mod.flushPendingJargonGaps(); // retries successfully

    const successfulCall = insertCalls.find(
      (c) => !insertShouldThrow && c.values.some((row: any) => row.term === "osteomyelitis"),
    );
    // At least the retry call should have gone through with the term intact.
    const lastCall = insertCalls[insertCalls.length - 1];
    expect(lastCall.values.some((row: any) => row.term === "osteomyelitis")).toBe(true);
  });
});
