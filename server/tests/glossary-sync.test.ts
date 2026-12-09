/**
 * Confirms that the server-side and client-side glossary re-exports both
 * resolve to the same data as the shared canonical source.
 *
 * Both server/findings/glossary.ts and src/components/findings/glossary.ts
 * are thin re-exports of shared/glossary.ts.  This test imports all three
 * and asserts they are identical so that a future change that accidentally
 * introduces a server-only or client-only duplicate is caught by CI rather
 * than a manual diff.
 */

import { describe, it, expect } from "vitest";

import { GLOSSARY as SERVER_GLOSSARY } from "../findings/glossary.js";
import { GLOSSARY as CLIENT_GLOSSARY } from "../../src/components/findings/glossary.js";
import { GLOSSARY as SHARED_GLOSSARY, GLOSSARY_MAP } from "../../shared/glossary.js";

describe("shared glossary re-exports stay in sync", () => {
  it("server re-export has the same number of entries as the shared source", () => {
    expect(SERVER_GLOSSARY.length).toBe(SHARED_GLOSSARY.length);
  });

  it("client re-export has the same number of entries as the shared source", () => {
    expect(CLIENT_GLOSSARY.length).toBe(SHARED_GLOSSARY.length);
  });

  it("server and client re-exports contain the same number of entries as each other", () => {
    expect(SERVER_GLOSSARY.length).toBe(CLIENT_GLOSSARY.length);
  });

  it("server re-export contains a known spot-check term with the correct definition", () => {
    const entry = SERVER_GLOSSARY.find((e) => e.term === "thecal sac");
    expect(entry).toBeDefined();
    expect(entry!.definition).toBe(SHARED_GLOSSARY.find((e) => e.term === "thecal sac")!.definition);
  });

  it("client re-export contains the same spot-check term and definition", () => {
    const entry = CLIENT_GLOSSARY.find((e) => e.term === "thecal sac");
    expect(entry).toBeDefined();
    expect(entry!.definition).toBe(SHARED_GLOSSARY.find((e) => e.term === "thecal sac")!.definition);
  });

  it("GLOSSARY_MAP size matches the GLOSSARY array length", () => {
    // GLOSSARY_MAP is built from GLOSSARY in shared/glossary.ts; a mismatch
    // would mean duplicate lower-cased keys silently collapsed.
    expect(GLOSSARY_MAP.size).toBe(SHARED_GLOSSARY.length);
  });

  it("every term in SERVER_GLOSSARY is present in CLIENT_GLOSSARY by term key", () => {
    const clientTerms = new Set(CLIENT_GLOSSARY.map((e) => e.term));
    for (const entry of SERVER_GLOSSARY) {
      expect(clientTerms.has(entry.term)).toBe(true);
    }
  });

  it("contains no duplicate (case-insensitive) term keys", () => {
    // GLOSSARY_MAP is keyed by lower-cased term, so two entries whose terms
    // only differ by case would still collide and silently overwrite one
    // another. Scan the raw array directly so a duplicate produces a clear,
    // named failure instead of only showing up as a map-size mismatch.
    const seen = new Map<string, string>();
    const duplicates: string[] = [];

    for (const entry of SHARED_GLOSSARY) {
      const key = entry.term.toLowerCase();
      if (seen.has(key)) {
        duplicates.push(entry.term);
      } else {
        seen.set(key, entry.term);
      }
    }

    expect(
      duplicates,
      `Duplicate glossary term key(s) found: ${duplicates.join(", ")}. ` +
        "Each entry's lower-cased term must be unique or it will silently " +
        "overwrite an earlier definition in GLOSSARY_MAP.",
    ).toEqual([]);
  });
});
