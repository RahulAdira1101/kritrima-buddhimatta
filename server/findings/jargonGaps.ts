/**
 * Jargon-gap tracker: identifies medical/Latin/Greek-root tokens in technical
 * findings that are not yet covered by the glossary.
 *
 * Call `trackJargonGaps(technicalFinding)` from generatePlainLanguage() each
 * time a finding is processed.  Gaps accumulate in memory for fast reads and
 * are surfaced via `getTopJargonGaps()` which backs the GET /api/admin/jargon-gaps
 * endpoint so a reviewer can decide which terms to add to the glossary next.
 *
 * Accumulator updates are NOT written to the `jargon_gaps` DB table one at a
 * time — under high report volume that was a steady trickle of small writes
 * (one upsert per distinct term per finding). Instead, each update is queued
 * in a small in-memory delta buffer that is flushed to the DB as a single
 * batched write, either on a periodic timer or once the buffer grows past a
 * size threshold (so a burst of many distinct new terms doesn't sit
 * unpersisted for a full interval). `loadPersistedJargonGaps()` seeds the
 * in-memory map from that table at server startup — so counts survive a
 * restart instead of resetting to zero every time.
 */

import { sql } from "drizzle-orm";
import { db } from "../db.js";
import { jargonGaps as jargonGapsTable } from "../../shared/schema.js";
import { GLOSSARY_MAP } from "./glossary.js";

// ── Glossary lookup ───────────────────────────────────────────────────────────
// Checked live against GLOSSARY_MAP (not a Set snapshotted at module load) so
// a term promoted at runtime via the admin page — see glossaryAdmin.ts, which
// mutates this same Map — immediately stops being flagged as a gap, instead
// of getting re-flagged by the next report until the process restarts.
function isKnownTerm(text: string): boolean {
  return GLOSSARY_MAP.has(text);
}

// ── Heuristic: Latin/Greek medical suffixes ───────────────────────────────────
// A single token ending in any of these is treated as potential jargon.

const MEDICAL_SUFFIXES: string[] = [
  "algia",
  "cele",
  "desis",
  "ectasia",
  "ectasis",
  "ectomy",
  "emia",
  "genesis",
  "graphy",
  "itis",
  "lithiasis",
  "logy",
  "lysis",
  "malacia",
  "megaly",
  "myelia",
  "oid",
  "oma",
  "opathy",
  "osis",
  "otomy",
  "pathy",
  "penia",
  "pexy",
  "phagia",
  "phobia",
  "plasty",
  "plegia",
  "ptosis",
  "rrhagia",
  "rrhaphy",
  "rrhea",
  "sclerosis",
  "scopy",
  "stenosis",
  "thorax",
  "tomy",
  "trophy",
  "uria",
];

// ── Words to ignore ───────────────────────────────────────────────────────────
// Very common English words, directional/positional adjectives, and report
// boilerplate that should never surface as jargon gaps.

const IGNORED_WORDS = new Set<string>([
  // Articles / connectives
  "the", "and", "with", "from", "that", "this", "have", "has",
  "are", "was", "were", "will", "been", "being", "which", "where",
  "there", "their", "they", "them", "then", "than", "when", "what",
  "more", "some", "also", "into", "through", "between", "along",
  "without", "within", "above", "below", "after", "before",
  // Common radiology modifiers / directionals
  "mild", "moderate", "severe", "small", "large", "right", "left",
  "bilateral", "central", "lateral", "medial", "posterior", "anterior",
  "superior", "inferior", "minimal", "diffuse", "focal",
  // Common report verbs / adjectives
  "normal", "abnormal", "noted", "seen", "show", "shows", "showing",
  "finding", "findings", "report", "level", "levels", "may", "can",
  "not", "does", "high", "low", "new", "old", "age", "size", "area",
  "side", "both", "present", "absent", "increased", "decreased",
  "consistent", "compatible", "associated", "related", "adjacent",
  "surrounding", "involving", "affecting", "multiple", "single",
  "partial", "complete", "minor", "major", "chronic", "acute",
]);

// ── In-memory accumulator, seeded from and mirrored into the DB ────────────────
//
// The accumulator itself stays in memory for fast reads (getTopJargonGaps is
// called on every admin page load). Mutations are NOT written through to the
// `jargon_gaps` table one at a time — instead they accumulate in a small
// delta buffer (`pendingDeltas`) that gets flushed to the DB as a single
// batched write, either periodically or once it grows past a size threshold.
// On startup, `loadPersistedJargonGaps()` seeds the in-memory map from that
// table.

/** term (lower-cased) → number of findings it appeared in */
const gapAccumulator = new Map<string, number>();

/**
 * term (lower-cased) → number of hits seen since the last successful flush.
 * Drained and reset by `flushPendingJargonGaps()`. Kept separate from
 * `gapAccumulator` (which is the all-time in-memory total) so a flush only
 * ever ships the delta, never a resend of history already persisted.
 */
const pendingDeltas = new Map<string, number>();

let persistenceReady = false;
let flushTimer: NodeJS.Timeout | null = null;

// Flush eagerly once this many distinct terms are pending, instead of
// waiting for the next timer tick — protects a burst of many new terms
// (e.g. a spike of unusual reports) from sitting unpersisted too long.
const FLUSH_SIZE_THRESHOLD = 25;
// Otherwise, flush on a fixed cadence. This is the main lever that turns
// "one write per finding" into "one batched write every N seconds".
const FLUSH_INTERVAL_MS = 30_000;

/**
 * Seed the in-memory accumulator from the persisted store. Call once at
 * server startup, before any report processing begins. Non-throwing — if the
 * DB read fails, the tracker just starts from an empty accumulator (same as
 * before this feature existed) rather than blocking startup.
 *
 * Also starts the periodic flush timer (idempotent — safe to call more than
 * once; only the first call schedules a timer).
 */
export async function loadPersistedJargonGaps(): Promise<void> {
  try {
    const rows = await db.select().from(jargonGapsTable);
    for (const row of rows) {
      gapAccumulator.set(row.term, row.count);
    }
    console.log(`[jargon-gaps] loaded ${rows.length} persisted term(s) from DB`);
  } catch (err) {
    console.warn("[jargon-gaps] failed to load persisted gaps (starting empty):", err);
  } finally {
    // Even on failure, mark ready so writes still attempt to persist going
    // forward instead of permanently skipping persistence for the process.
    persistenceReady = true;
  }

  if (!flushTimer) {
    flushTimer = setInterval(() => {
      flushPendingJargonGaps().catch((err) =>
        console.warn("[jargon-gaps] periodic flush failed (suppressed):", err),
      );
    }, FLUSH_INTERVAL_MS);
    // Don't let this timer keep the process alive on its own.
    flushTimer.unref?.();
  }
}

/**
 * Queue a +1 hit for each of the given terms in the pending delta buffer.
 * Nothing is written to the DB synchronously — the write happens later, in
 * a single batched statement, via `flushPendingJargonGaps()`.
 *
 * Only queues once the module has been explicitly initialized via
 * `loadPersistedJargonGaps()` (real server startup). This is purely to keep
 * unit tests — which call trackJargonGaps()/clearJargonGaps() directly and
 * never initialize persistence — from writing rows to a real database.
 */
function queueForPersistence(terms: Iterable<string>): void {
  if (!persistenceReady) return;
  for (const term of terms) {
    pendingDeltas.set(term, (pendingDeltas.get(term) ?? 0) + 1);
  }
  if (pendingDeltas.size >= FLUSH_SIZE_THRESHOLD) {
    flushPendingJargonGaps().catch((err) =>
      console.warn("[jargon-gaps] size-triggered flush failed (suppressed):", err),
    );
  }
}

/**
 * Flush the pending delta buffer to the DB as a single batched upsert
 * statement (one row per distinct pending term, not one statement per term).
 *
 * Each row's count is still applied as an atomic database-side increment
 * (`count = jargon_gaps.count + excluded.count`), not a process-local
 * absolute value — for the same reason as before batching: a stale/zero
 * local view (e.g. after a failed `loadPersistedJargonGaps()`, or a second
 * app instance with its own independently-seeded map) must never clobber a
 * larger persisted count. Batching only changes how many statements are
 * sent, not the correctness of each row's write.
 *
 * If the write fails, the drained deltas are merged back into the buffer so
 * the next flush retries them instead of losing the counts.
 */
export async function flushPendingJargonGaps(): Promise<void> {
  if (pendingDeltas.size === 0) return;

  const snapshot = new Map(pendingDeltas);
  pendingDeltas.clear();

  const rows = [...snapshot.entries()].map(([term, count]) => ({
    term,
    count,
    updated_at: new Date(),
  }));

  try {
    await db
      .insert(jargonGapsTable)
      .values(rows)
      .onConflictDoUpdate({
        target: jargonGapsTable.term,
        set: {
          count: sql`${jargonGapsTable.count} + excluded.count`,
          updated_at: sql`excluded.updated_at`,
        },
      });
  } catch (err) {
    console.warn(
      `[jargon-gaps] failed to flush ${rows.length} pending term(s) (will retry next flush):`,
      err,
    );
    // Put the deltas back so they aren't lost — merge rather than overwrite
    // in case more hits queued up while this flush was in flight.
    for (const [term, count] of snapshot) {
      pendingDeltas.set(term, (pendingDeltas.get(term) ?? 0) + count);
    }
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function looksLikeMedicalJargon(token: string): boolean {
  if (token.length < 5) return false;
  const lower = token.toLowerCase();
  if (IGNORED_WORDS.has(lower)) return false;
  return MEDICAL_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

function isUsableWord(token: string): boolean {
  return token.length >= 3 && !IGNORED_WORDS.has(token.toLowerCase());
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Scan `technicalFinding` for tokens/phrases that look like medical jargon but
 * are not yet in the glossary.  Updates the in-memory accumulator and logs the
 * candidates so they appear in server logs for ad-hoc review.
 *
 * This is synchronous and non-throwing — it must never disrupt the calling path.
 */
export function trackJargonGaps(technicalFinding: string): void {
  try {
    const text = technicalFinding.toLowerCase();
    const words = text.match(/[a-z][a-z'-]*/g) ?? [];

    const candidates = new Set<string>();

    // 1-word candidates: must end with a medical suffix
    for (const word of words) {
      if (!isKnownTerm(word) && looksLikeMedicalJargon(word)) {
        candidates.add(word);
      }
    }

    // 2-word candidates: at least one word must look medical, neither ignored
    for (let i = 0; i < words.length - 1; i++) {
      const w1 = words[i];
      const w2 = words[i + 1];
      const phrase = `${w1} ${w2}`;
      if (
        !isKnownTerm(phrase) &&
        isUsableWord(w1) &&
        isUsableWord(w2) &&
        (looksLikeMedicalJargon(w1) || looksLikeMedicalJargon(w2))
      ) {
        candidates.add(phrase);
      }
    }

    // 3-word candidates: at least one word must look medical, all non-ignored
    for (let i = 0; i < words.length - 2; i++) {
      const w1 = words[i];
      const w2 = words[i + 1];
      const w3 = words[i + 2];
      const phrase = `${w1} ${w2} ${w3}`;
      if (
        !isKnownTerm(phrase) &&
        isUsableWord(w1) &&
        isUsableWord(w2) &&
        isUsableWord(w3) &&
        [w1, w2, w3].some(looksLikeMedicalJargon)
      ) {
        candidates.add(phrase);
      }
    }

    for (const candidate of candidates) {
      gapAccumulator.set(candidate, (gapAccumulator.get(candidate) ?? 0) + 1);
    }

    if (candidates.size > 0) {
      queueForPersistence(candidates);
      console.log(
        `[jargon-gaps] ${candidates.size} unrecognised jargon candidate(s):`,
        [...candidates].sort().join(", "),
      );
    }
  } catch (err) {
    // Never let tracking errors propagate to the caller
    console.warn("[jargon-gaps] tracking error (suppressed):", err);
  }
}

/**
 * Return the top-N unrecognised jargon candidates seen across recent findings,
 * sorted by frequency descending.  Backs the GET /api/admin/jargon-gaps endpoint.
 */
export function getTopJargonGaps(
  n = 50,
): Array<{ term: string; count: number }> {
  return [...gapAccumulator.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([term, count]) => ({ term, count }));
}

/**
 * Total number of distinct gap candidates tracked so far.
 */
export function getJargonGapTotal(): number {
  return gapAccumulator.size;
}

/**
 * Clear the accumulator.  Intended for use in tests.
 */
export function clearJargonGaps(): void {
  gapAccumulator.clear();
  pendingDeltas.clear();
}

/**
 * Remove a single term from the gap accumulator (in-memory and, best-effort,
 * the persisted table). Call this once a reviewer promotes the term into the
 * glossary via the admin page — it's no longer a "gap" once it has a
 * definition, so it should stop showing up in future GET /api/admin/jargon-gaps
 * responses instead of lingering until the next server restart re-seeds it.
 *
 * Non-throwing: the DB delete is best-effort. If it fails, the term
 * disappears from the in-memory list immediately (what the admin page reads)
 * and — since it's now in KNOWN_TERMS territory going forward — will simply
 * stop accumulating new hits; a stale persisted row is harmless.
 */
export function removeJargonGap(term: string): void {
  const key = term.toLowerCase();
  gapAccumulator.delete(key);
  pendingDeltas.delete(key);

  if (!persistenceReady) return;
  db.delete(jargonGapsTable)
    .where(sql`${jargonGapsTable.term} = ${key}`)
    .catch((err) =>
      console.warn(`[jargon-gaps] failed to delete persisted row for "${key}" (suppressed):`, err),
    );
}
