/**
 * Cancer staging extraction — real data only, never simulated.
 *
 * A clinical stage (TNM / Stage I-IV) may only ever be displayed when it was
 * stated in the source report's own text. It is never computed, inferred, or
 * guessed by the disease simulation — the simulation's cell counts were never
 * designed to produce a stage. See attached_assets/CANCER-STAGING-SPEC.md.
 *
 * This is deliberately Tier 0 (deterministic pattern matching), not an AI
 * call: staging language is either present in the source text or it isn't.
 * Shared between server (could run at ingest time) and client (runs against
 * already-fetched report text) so both use the exact same, single
 * implementation.
 */

export interface StagingInfo {
  stage?: string; // "Stage II", "Stage IIIA"
  tnm?: { t?: string; n?: string; m?: string }; // "T2", "N1", "M0"
  /** The exact original sentence it came from — always kept, always shown,
   * so a displayed stage can never be mistaken for an AI determination. */
  sourceQuote: string;
}

// Roman-numeral stage only (0/I/II/III/IV, optional A/B/C substage). Deliberately
// excludes plain digits so "stage 1 of treatment" or "stage 2 findings" (referring
// to a process/document stage, not a cancer stage) never match.
const STAGE_PATTERN = /\bstage\s+(0|I{1,3}V?|IV)([A-C])?\b/i;

// Requires all three of T/N/M together (in order, comma/space separated) so a
// lone "M1" used as a document section number can never match on its own.
const TNM_PATTERN = /\b(p?T[0-4isX])\s*,?\s*(p?N[0-3X])\s*,?\s*(p?M[0-1X])\b/i;

export function extractStagingFromReport(rawText: string): StagingInfo | null {
  if (!rawText) return null;

  const stageMatch = rawText.match(STAGE_PATTERN);
  const tnmMatch = rawText.match(TNM_PATTERN);
  if (!stageMatch && !tnmMatch) return null;

  // Capture the full sentence it came from, for the "as stated in your report" citation.
  const sentences = rawText.split(/(?<=[.!?])\s+/);
  const sourceSentence =
    sentences.find(
      (s) => (stageMatch && s.includes(stageMatch[0])) || (tnmMatch && s.includes(tnmMatch[0])),
    ) ?? (stageMatch?.[0] ?? tnmMatch?.[0] ?? '');

  return {
    stage: stageMatch ? `Stage ${stageMatch[1].toUpperCase()}${(stageMatch[2] ?? '').toUpperCase()}` : undefined,
    tnm: tnmMatch ? { t: tnmMatch[1], n: tnmMatch[2], m: tnmMatch[3] } : undefined,
    sourceQuote: sourceSentence.trim(),
  };
}
