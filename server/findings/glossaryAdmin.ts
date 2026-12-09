/**
 * Server-side support for the jargon-gap review admin page: lets a reviewer
 * promote a flagged jargon term straight into the glossary instead of
 * hand-editing shared/glossary.ts.
 *
 * shared/glossary.ts ships as a static, source-controlled array — a running
 * server has no guarantee of a writable, source-adjacent filesystem in a
 * production deployment, so a runtime addition is never spliced into that
 * file. Instead it is:
 *   1. persisted to the `glossary_overrides` table (source of truth for
 *      runtime additions, survives restarts and redeploys), then
 *   2. pushed into the in-memory GLOSSARY array/GLOSSARY_MAP so this running
 *      process recognises the term immediately (explain-condition lookups,
 *      the jargon-gap tracker's isKnownTerm() check, etc).
 * `loadGlossaryOverrides()` replays step 2 from the table at server startup,
 * the same pattern jargonGaps.ts uses for its own accumulator.
 */

import { db } from "../db.js";
import { glossaryOverrides } from "../../shared/schema.js";
import { GLOSSARY, GLOSSARY_MAP, type GlossaryEntry } from "../../shared/glossary.js";
import { removeJargonGap } from "./jargonGaps.js";

/**
 * Seed the in-memory glossary with any terms promoted before a previous
 * restart. Call once at server startup, before report processing begins.
 * Non-throwing — a failed read just means runtime-promoted terms are
 * temporarily unavailable until the next successful load, not a startup
 * blocker.
 */
export async function loadGlossaryOverrides(): Promise<void> {
  try {
    const rows = await db.select().from(glossaryOverrides);
    let added = 0;
    for (const row of rows) {
      const term = row.term.toLowerCase();
      if (GLOSSARY_MAP.has(term)) continue; // already present (e.g. re-run)
      GLOSSARY.push({ term, definition: row.definition });
      GLOSSARY_MAP.set(term, row.definition);
      added++;
    }
    if (added > 0) {
      console.log(`[glossary] loaded ${added} runtime-promoted term(s) from DB`);
    }
  } catch (err) {
    console.warn("[glossary] failed to load promoted glossary overrides (continuing without them):", err);
  }
}

export type AddGlossaryEntryResult =
  | { ok: true; entry: GlossaryEntry }
  | { ok: false; status: 400 | 409; error: string };

/**
 * Validate and add a new glossary entry, persisting it to the
 * `glossary_overrides` table. Rejects a duplicate term (case-insensitive)
 * rather than silently overwriting the existing definition.
 */
export async function addGlossaryEntry(
  rawTerm: unknown,
  rawDefinition: unknown,
): Promise<AddGlossaryEntryResult> {
  if (typeof rawTerm !== "string" || !rawTerm.trim()) {
    return { ok: false, status: 400, error: "Term is required" };
  }
  if (typeof rawDefinition !== "string" || !rawDefinition.trim()) {
    return { ok: false, status: 400, error: "Definition is required" };
  }

  // Glossary terms are stored lower-cased by convention (see the interface
  // comment in shared/glossary.ts) so lookups can match case-insensitively.
  const term = rawTerm.trim().toLowerCase();
  const definition = rawDefinition.trim();

  if (GLOSSARY_MAP.has(term)) {
    return { ok: false, status: 409, error: `"${term}" is already in the glossary` };
  }

  // Persist first — an entry that "succeeded" in memory but was never
  // written to the DB would silently vanish on the next restart.
  const [inserted] = await db
    .insert(glossaryOverrides)
    .values({ term, definition })
    .onConflictDoNothing({ target: glossaryOverrides.term })
    .returning();

  if (!inserted) {
    // Someone else promoted the exact same term between our GLOSSARY_MAP
    // check and this insert.
    return { ok: false, status: 409, error: `"${term}" is already in the glossary` };
  }

  const entry: GlossaryEntry = { term, definition };
  GLOSSARY.push(entry);
  GLOSSARY_MAP.set(term, definition);

  // The term now has a real definition, so it's no longer an open "gap" —
  // stop surfacing it on future admin page loads. isKnownTerm() in
  // jargonGaps.ts reads GLOSSARY_MAP live, so future findings containing
  // this term won't be re-flagged either.
  removeJargonGap(term);

  return { ok: true, entry };
}
