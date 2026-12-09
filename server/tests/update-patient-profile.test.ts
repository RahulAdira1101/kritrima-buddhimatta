/**
 * updatePatientProfile — storage layer tests.
 *
 * Verifies that null values for approxAge and sex are passed through to
 * Drizzle's .set() payload as explicit nulls (not converted to undefined,
 * which would cause Drizzle to silently skip the column).
 *
 * Also confirms that the legacy setProfileSex path still clears sex to null.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── DB chain mock ─────────────────────────────────────────────────────────────

const capturedSetArgs: any[][] = [];
let updateCalled = false;

function makeChain(): any {
  const chain: any = {
    from:      (..._a: any[]) => chain,
    where:     (..._a: any[]) => chain,
    set:       (...args: any[]) => { capturedSetArgs.push(args); return chain; },
    limit:     () => Promise.resolve([]),
    returning: () => Promise.resolve([]),
  };
  return chain;
}

vi.mock("../fieldCrypto.js", () => ({
  encryptText: (v: any) => `enc:${v}`,
  decryptText: (v: any) => (typeof v === "string" && v.startsWith("enc:") ? v.slice(4) : v),
  encryptJson: (v: any) => v,
  decryptJson: (v: any) => v,
}));

// Do NOT mock identityMatch — we want the real normalizeName to run so we can
// assert it produces the canonical output.  fieldCrypto and db are mocked
// above so there are no real DB or crypto calls.

vi.mock("../db.js", () => ({
  db: {
    select: () => makeChain(),
    update: (..._a: any[]) => { updateCalled = true; return makeChain(); },
    insert: () => makeChain(),
  },
  pool: { query: vi.fn().mockResolvedValue({ rows: [] }) },
}));

// Import AFTER mock declarations so vitest hoisting applies.
import { updatePatientProfile, setProfileSex } from "../storage.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function firstSetPayload(): Record<string, unknown> {
  return capturedSetArgs[0]?.[0] ?? {};
}

// ── updatePatientProfile ──────────────────────────────────────────────────────

describe("updatePatientProfile — null clearing behaviour", () => {
  beforeEach(() => {
    capturedSetArgs.length = 0;
    updateCalled = false;
  });

  it("fires a DB update", async () => {
    await updatePatientProfile(1, { displayName: "Alice" });
    expect(updateCalled).toBe(true);
  });

  it("encrypts the display_name before writing", async () => {
    await updatePatientProfile(1, { displayName: "Alice" });
    const payload = firstSetPayload();
    // The mock encryptText prefixes "enc:" so the stored value differs from plaintext.
    expect(payload.display_name).toBe("enc:Alice");
  });

  it("writes null approx_age to the set payload when approxAge is null", async () => {
    await updatePatientProfile(1, { approxAge: null });
    const payload = firstSetPayload();
    // Must be explicitly null — undefined would be omitted by Drizzle.
    expect(Object.prototype.hasOwnProperty.call(payload, "approx_age")).toBe(true);
    expect(payload.approx_age).toBeNull();
  });

  it("writes a numeric approx_age when a number is provided", async () => {
    await updatePatientProfile(1, { approxAge: 35 });
    expect(firstSetPayload().approx_age).toBe(35);
  });

  it("omits approx_age entirely when approxAge is not in the patch", async () => {
    await updatePatientProfile(1, { relationship: "spouse" });
    const payload = firstSetPayload();
    expect(Object.prototype.hasOwnProperty.call(payload, "approx_age")).toBe(false);
  });

  it("writes null sex to the set payload when sex is null", async () => {
    await updatePatientProfile(1, { sex: null });
    const payload = firstSetPayload();
    expect(Object.prototype.hasOwnProperty.call(payload, "sex")).toBe(true);
    expect(payload.sex).toBeNull();
  });

  it("writes the sex string when a value is provided", async () => {
    await updatePatientProfile(1, { sex: "female" });
    expect(firstSetPayload().sex).toBe("female");
  });

  it("omits sex entirely when sex is not in the patch", async () => {
    await updatePatientProfile(1, { relationship: "child" });
    const payload = firstSetPayload();
    expect(Object.prototype.hasOwnProperty.call(payload, "sex")).toBe(false);
  });

  it("updates relationship without touching other fields", async () => {
    await updatePatientProfile(1, { relationship: "parent" });
    const payload = firstSetPayload();
    expect(payload.relationship).toBe("parent");
    expect(Object.prototype.hasOwnProperty.call(payload, "sex")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(payload, "approx_age")).toBe(false);
  });
});

// ── normalized_name uses canonical normalizeName, not plain toLowerCase ───────

describe("updatePatientProfile — normalized_name uses canonical normalizeName", () => {
  beforeEach(() => {
    capturedSetArgs.length = 0;
    updateCalled = false;
  });

  it("strips accents so 'José' normalizes identically to 'Jose'", async () => {
    await updatePatientProfile(1, { displayName: "José" });
    const payload = firstSetPayload();
    // encryptText prefixes "enc:" — strip it to get the stored plaintext.
    const storedNorm = (payload.normalized_name as string).replace(/^enc:/, "");
    expect(storedNorm).toBe("jose");
  });

  it("collapses repeated whitespace", async () => {
    await updatePatientProfile(1, { displayName: "  Mary   Jane  " });
    const storedNorm = (firstSetPayload().normalized_name as string).replace(/^enc:/, "");
    expect(storedNorm).toBe("mary jane");
  });

  it("strips punctuation (hyphens, apostrophes) without leaving extra spaces", async () => {
    await updatePatientProfile(1, { displayName: "O'Brien-Smith" });
    const storedNorm = (firstSetPayload().normalized_name as string).replace(/^enc:/, "");
    // normalizeName removes non-alphanumeric chars (no space substitution),
    // so hyphens and apostrophes are stripped and adjacent letters touch.
    expect(storedNorm).toBe("obriensmith");
  });

  it("produces the same normalized_name as a fresh createPatientProfile would", async () => {
    // Import the real normalizeName to compute the expected value.
    const { normalizeName } = await import("../lib/identityMatch.js");
    const name = "María Ángeles López-Ruíz";
    await updatePatientProfile(1, { displayName: name });
    const storedNorm = (firstSetPayload().normalized_name as string).replace(/^enc:/, "");
    expect(storedNorm).toBe(normalizeName(name));
  });
});

// ── setProfileSex (legacy path) ───────────────────────────────────────────────

describe("setProfileSex — still clears sex to null", () => {
  beforeEach(() => {
    capturedSetArgs.length = 0;
    updateCalled = false;
  });

  it("writes null sex to the set payload when null is passed", async () => {
    await setProfileSex(42, null);
    expect(firstSetPayload().sex).toBeNull();
  });
});
