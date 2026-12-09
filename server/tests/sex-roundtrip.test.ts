/**
 * Sex round-trip tests — storage layer (Task: manually-set sex flows into
 * identity matching).
 *
 * Covers two storage-level guarantees:
 *
 * A. setProfileSex
 *    1. Fires a DB update when called.
 *    2. Writes the supplied sex value to the .set() payload.
 *    3. Does NOT add an isNull guard — overwrites unconditionally.
 *    4. Accepts null (clear the value) — still fires unconditionally.
 *
 * B. recordProfileSex
 *    5. Fires a DB update when called.
 *    6. Writes the supplied sex value to the .set() payload.
 *    7. Includes an isNull guard in WHERE — never overwrites an existing value.
 *
 * See sex-bridge-roundtrip.test.ts for the end-to-end resolveProfileForNewReport
 * integration that confirms these stored values are consumed by matchIdentity.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── DB chain mock ─────────────────────────────────────────────────────────────

/** Every .set() and .where() call is recorded here for assertion. */
const capturedSetArgs:   any[][] = [];
const capturedWhereArgs: any[][] = [];
let updateCalled = false;

/** When set, `db.update()` returns this chain instead of the inert default —
 * used by the stateful round-trip test below to actually simulate row data. */
let mockUpdateChainOverride: any = null;

function makeChain(): any {
  const chain: any = {
    from:      (..._a: any[]) => chain,
    where:     (...args: any[]) => { capturedWhereArgs.push(args); return chain; },
    set:       (...args: any[]) => { capturedSetArgs.push(args); return chain; },
    limit:     () => Promise.resolve([]),
    returning: () => Promise.resolve([]),
  };
  return chain;
}

vi.mock("../fieldCrypto.js", () => ({
  encryptText: (v: any) => v,
  decryptText: (v: any) => v,
  encryptJson: (v: any) => v,
  decryptJson: (v: any) => v,
}));

vi.mock("../db.js", () => ({
  db: {
    select: () => makeChain(),
    update: (..._a: any[]) => { updateCalled = true; return mockUpdateChainOverride ?? makeChain(); },
    insert: () => makeChain(),
  },
  pool: { query: vi.fn().mockResolvedValue({ rows: [] }) },
}));

// Import AFTER mock declarations so vitest hoisting applies.
import { setProfileSex, recordProfileSex } from "../storage.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Recursively flatten all text out of a Drizzle SQL expression. */
function collectText(expr: any, out: string[]): void {
  if (!expr || typeof expr !== "object") return;
  if (Array.isArray(expr.value)) { out.push(...expr.value.map(String)); return; }
  if (typeof expr.name === "string") out.push(expr.name);
  for (const chunk of expr.queryChunks ?? []) collectText(chunk, out);
}

function sqlToString(expr: any): string {
  const parts: string[] = [];
  collectText(expr, parts);
  return parts.join("").toLowerCase();
}

function capturedWhereHasIsNull(): boolean {
  return capturedWhereArgs.some((args) => args.some((a) => sqlToString(a).includes("is null")));
}

/** The first object passed to .set() across all captured calls. */
function firstSetPayload(): Record<string, unknown> {
  return capturedSetArgs[0]?.[0] ?? {};
}

// ── A. setProfileSex ──────────────────────────────────────────────────────────

describe("setProfileSex — unconditional overwrite", () => {
  beforeEach(() => {
    capturedSetArgs.length   = 0;
    capturedWhereArgs.length = 0;
    updateCalled             = false;
  });

  it("fires a DB update when called", async () => {
    await setProfileSex(42, "female");
    expect(updateCalled).toBe(true);
  });

  it("writes the supplied sex value to the .set() payload", async () => {
    await setProfileSex(42, "male");
    expect(firstSetPayload().sex).toBe("male");
  });

  it("does NOT add an isNull guard to the WHERE clause", async () => {
    await setProfileSex(42, "male");
    // No IS NULL restriction — overwrites even an existing value.
    expect(capturedWhereHasIsNull()).toBe(false);
  });

  it("accepts null to clear the value, still unconditionally", async () => {
    await setProfileSex(42, null);
    expect(updateCalled).toBe(true);
    expect(firstSetPayload().sex).toBeNull();
    expect(capturedWhereHasIsNull()).toBe(false);
  });
});

// ── B. recordProfileSex ───────────────────────────────────────────────────────

describe("recordProfileSex — only fills null", () => {
  beforeEach(() => {
    capturedSetArgs.length   = 0;
    capturedWhereArgs.length = 0;
    updateCalled             = false;
  });

  it("fires a DB update when called", async () => {
    await recordProfileSex(42, "female");
    expect(updateCalled).toBe(true);
  });

  it("writes the supplied sex value to the .set() payload", async () => {
    await recordProfileSex(42, "female");
    expect(firstSetPayload().sex).toBe("female");
  });

  it("includes an isNull guard so it never overwrites an existing sex value", async () => {
    await recordProfileSex(42, "male");
    // The WHERE must include isNull(patientProfiles.sex) so the DB engine
    // skips the update when sex is already set.
    expect(capturedWhereHasIsNull()).toBe(true);
  });
});

// ── C. End-to-end round-trip: manual correction survives the next upload ──────
//
// Tests A/B above only inspect what recordProfileSex *asks* the DB to do
// (i.e. that the SQL contains an isNull guard). They don't prove that guard
// actually stops a real overwrite. This block replaces the inert chain mock
// with a stateful fake `patient_profiles` row and a `.where()` that evaluates
// the emitted SQL against that row's current data — the same "is null"
// semantics a real Postgres engine would apply — so the guard is genuinely
// exercised end-to-end: setProfileSex("male") -> recordProfileSex("female")
// must leave the stored row at "male".

describe("manually-set sex survives the next report's recordProfileSex call", () => {
  it("does not overwrite a profile's manually-set sex on next upload", async () => {
    // Fake row state, as if a user had already corrected this profile via
    // PATCH /profiles/:id (setProfileSex) before the next report arrives.
    const fakeRow: { id: number; sex: string | null } = { id: 42, sex: null };

    let pendingSet: Record<string, unknown> = {};

    // Re-point the shared mock's chain builder for this block only: `where`
    // now decides, from the real isNull/eq SQL emitted by storage.ts, whether
    // the pending .set() payload is actually allowed to land on fakeRow.
    const statefulChain: any = {
      from: (..._a: any[]) => statefulChain,
      set: (...args: any[]) => {
        capturedSetArgs.push(args);
        pendingSet = args[0] ?? {};
        return statefulChain;
      },
      where: (...args: any[]) => {
        capturedWhereArgs.push(args);
        const guardedByIsNull = args.some((a) => sqlToString(a).includes("is null"));
        // Mirror Postgres semantics: an isNull(sex) guard in the WHERE
        // clause means the UPDATE only takes effect when sex is currently
        // null. No guard (setProfileSex) means it always takes effect.
        const updateApplies = !guardedByIsNull || fakeRow.sex === null;
        if (updateApplies) Object.assign(fakeRow, pendingSet);
        return Promise.resolve();
      },
      limit: () => Promise.resolve([]),
      returning: () => Promise.resolve([]),
    };
    mockUpdateChainOverride = statefulChain;

    // 1. User manually corrects the profile's sex.
    await setProfileSex(42, "male");
    expect(fakeRow.sex).toBe("male");

    // 2. Next report upload calls recordProfileSex with an AI-inferred value
    //    that disagrees with the manual correction.
    await recordProfileSex(42, "female");

    // 3. The manual correction must survive — the isNull guard blocked it.
    expect(fakeRow.sex).toBe("male");

    mockUpdateChainOverride = null;
  });
});
