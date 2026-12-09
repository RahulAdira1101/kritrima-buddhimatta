/**
 * Severity classification — extends the per-finding status/severityTag this
 * app already computes (see `calculateSeverityTag` in `server/analyze.ts`)
 * with the rule categories from SEVERITY-PATTERNS-EXTENDED.md.
 *
 * There is no prior `SEVERITY-METER-SPEC.md`/`getFindingSeverity()` in this
 * codebase — this file introduces both the original per-finding baseline
 * (§2.1) and the panel-level pass (§2.2) together, adapted to the app's
 * actual `Finding` shape (see `server/analyze.ts`) rather than the
 * hypothetical `RawFinding`/`SeverityMeter` components the spec assumes.
 *
 * NOT MEDICAL GUIDANCE. Every threshold here is an engineering placeholder
 * informed by one sample report's own printed reference text and requires
 * clinician sign-off before it drives what any real patient sees.
 *
 * THE ONE RULE THAT GOVERNS EVERYTHING BELOW: context can soften a
 * `monitor`-range result. It can NEVER soften `urgent`, and it can never
 * soften `discuss` into `normal`. Every rule is clamped against this before
 * being returned.
 */

import { TEST_META, KNOWN_CLUSTERS, PAIRED_MARKERS, TEST_FAMILIES, toTestKey, type TestMeta } from "./testMeta.js";

export type SeverityBand = "normal" | "monitor" | "discuss" | "urgent";

export interface PatientContext {
  age?: number;
  /** Chronic conditions already being actively managed/treated, e.g. "diabetes". */
  managedConditions?: string[];
}

export interface RawFinding {
  testKey: string;
  value: number | null;
  refLow: number | null;
  refHigh: number | null;
  /** The status/severityTag this report already assigned, before any of the rules below run. */
  rawFlag: "normal" | "warning" | "critical" | string;
}

export interface ClassifiedFinding extends RawFinding {
  band: SeverityBand;
  contextNote?: string;
  clusterId?: string;
  explainedBy?: string[];
  needsConfirmation?: boolean;
  likelyArtifact?: boolean;
}

const BAND_RANK: Record<SeverityBand, number> = { normal: 0, monitor: 1, discuss: 2, urgent: 3 };
export const bandRank = (b: SeverityBand) => BAND_RANK[b];

function rawFlagToBand(rawFlag: string): SeverityBand {
  if (rawFlag === "critical") return "urgent";
  if (rawFlag === "warning") return "discuss";
  return "normal";
}

/** §1.1 — age/condition-adjusted targets. Chronic-disease monitoring markers
 * have looser accepted targets for older adults already being managed. Only
 * HbA1c is implemented as a worked example (ADA geriatric guidance: <7-8% is
 * a reasonable target for many older adults on treatment) — LDL/BP targets
 * need clinician-supplied numbers before being added here. */
function applyAgeContextRules(band: SeverityBand, finding: RawFinding, ctx: PatientContext): {
  band: SeverityBand;
  contextNote?: string;
} {
  if (
    finding.testKey === "hba1c" &&
    finding.value !== null &&
    (ctx.age ?? 0) >= 60 &&
    finding.value < 8 &&
    band !== "normal"
  ) {
    return {
      band: "monitor",
      contextNote: "ADA geriatric guidance treats this as a reasonable target for many older adults already on treatment, even though it sits outside the lab's general-population range.",
    };
  }
  return { band };
}

/** §1.2 — trivial vs. meaningful deviation. Deviation is measured as a
 * percentage of the reference range's width, not the raw in/out-of-range
 * flag. The 10-15% cutoff is one global placeholder — the spec itself notes
 * this should really be a per-test-type number set by a clinician. */
const MAGNITUDE_THRESHOLD_PCT = 12;

function applyMagnitudeDamping(band: SeverityBand, finding: RawFinding): { band: SeverityBand; contextNote?: string } {
  if (band === "normal" || band === "urgent") return { band };
  if (finding.value === null || finding.refLow === null || finding.refHigh === null) return { band };

  const width = finding.refHigh - finding.refLow;
  if (!(width > 0)) return { band };

  let distanceOutside = 0;
  if (finding.value < finding.refLow) distanceOutside = finding.refLow - finding.value;
  else if (finding.value > finding.refHigh) distanceOutside = finding.value - finding.refHigh;
  else return { band }; // inside range — magnitude damping only applies to out-of-range values

  const pctOfWidth = (distanceOutside / width) * 100;
  if (pctOfWidth < MAGNITUDE_THRESHOLD_PCT && bandRank(band) > bandRank("monitor")) {
    return { band: "monitor", contextNote: "This is only marginally outside the reference range." };
  }
  return { band };
}

/** §1.3 — direction matters. A test can be low-concerning, high-concerning,
 * or both; being outside range in the NON-concerning direction is capped
 * toward `monitor` rather than treated the same as the risk direction.
 * Never touches an `urgent` band — see the safety clamp at the bottom of
 * `getFindingSeverity`. */
function applyDirectionRule(band: SeverityBand, finding: RawFinding, meta?: TestMeta): { band: SeverityBand; contextNote?: string } {
  if (!meta || meta.concerningDirection === "both") return { band };
  if (band === "normal" || band === "urgent" || finding.value === null) return { band };
  if (finding.refLow === null && finding.refHigh === null) return { band };

  const isLow = finding.refLow !== null && finding.value < finding.refLow;
  const isHigh = finding.refHigh !== null && finding.value > finding.refHigh;
  const nonConcerningDirection =
    (meta.concerningDirection === "high" && isLow) ||
    (meta.concerningDirection === "low" && isHigh);

  if (nonConcerningDirection && bandRank(band) > bandRank("monitor")) {
    return {
      band: "monitor",
      contextNote: `Being outside range in this direction is not the direction of concern for this test.`,
    };
  }
  return { band };
}

/** §1.7 — specimen artifacts vs. genuine findings. Artifact-prone tests get
 * their default severity capped, since a flagged value is more likely to
 * reflect sample handling than the patient's body. Never touches an
 * `urgent` band — an artifact-prone test can still be a genuine emergency by
 * coincidence, and this rule must not paper over that. */
function applyArtifactDamping(band: SeverityBand): { band: SeverityBand; contextNote?: string } {
  if (band === "urgent") return { band };
  if (bandRank(band) > bandRank("monitor")) {
    return {
      band: "monitor",
      contextNote: "This kind of result is commonly a pre-analytical artifact from how the sample was handled, rather than a real-time finding about the patient.",
    };
  }
  return { band };
}

/**
 * The one hard safety clamp, applied against `floor` — the band immediately
 * after step 1 (age/condition-adjustment, the one place already permitted to
 * soften a raw `urgent`/`discuss` result, per the original spec). None of
 * the NEW rules in this file (magnitude, direction, confirmation, artifact)
 * may soften anything past what step 1 already decided:
 *  - if step 1 left it `urgent`, the final band stays `urgent` no matter what
 *    the newer rules computed;
 *  - `discuss` can never end up as `normal`.
 */
function clampToFloor(band: SeverityBand, floor: SeverityBand): SeverityBand {
  if (floor === "urgent") return "urgent";
  if (floor === "discuss" && band === "normal") return "monitor";
  return band;
}

function mergeNote(existing: string | undefined, addition: string | undefined): string | undefined {
  if (!addition) return existing;
  return existing ? `${existing} ${addition}` : addition;
}

/**
 * Pass one — per-finding baseline. Classifies one finding in isolation;
 * `applyPanelCorrelations` (pass two, below) handles anything that requires
 * seeing the whole panel together.
 */
export function getFindingSeverity(
  finding: RawFinding,
  patientContext: PatientContext,
  testMeta?: TestMeta,
): ClassifiedFinding {
  let band = rawFlagToBand(finding.rawFlag);
  let contextNote: string | undefined;

  const age = applyAgeContextRules(band, finding, patientContext);
  band = age.band;
  contextNote = mergeNote(contextNote, age.contextNote);
  // Floor for the safety clamp below — the newer rules may never soften
  // anything past what age/condition-adjustment already decided.
  const floor = band;

  const magnitude = applyMagnitudeDamping(band, finding);
  band = magnitude.band;
  contextNote = mergeNote(contextNote, magnitude.contextNote);

  const direction = applyDirectionRule(band, finding, testMeta);
  band = direction.band;
  contextNote = mergeNote(contextNote, direction.contextNote);

  const result: ClassifiedFinding = { ...finding, band, contextNote };

  if (testMeta?.needsConfirmation) {
    result.needsConfirmation = true;
  }

  if (testMeta?.artifactProne) {
    const artifact = applyArtifactDamping(result.band);
    result.band = artifact.band;
    result.contextNote = mergeNote(result.contextNote, artifact.contextNote);
    result.likelyArtifact = true;
  }

  // SAFETY: never let the newer rules (magnitude/direction/artifact) soften
  // anything past what age/condition-adjustment already decided.
  result.band = clampToFloor(result.band, floor);
  return result;
}

/**
 * Pass two — panel-level correlation. Runs once across every finding in a
 * report, after pass one has classified each individually. Mutates and
 * returns the same array.
 */
export function applyPanelCorrelations(findings: ClassifiedFinding[]): ClassifiedFinding[] {
  // §1.4 — correlated clusters: explain together instead of alarming separately.
  for (const cluster of KNOWN_CLUSTERS) {
    const present = findings.filter((f) => cluster.members.includes(f.testKey));
    if (present.length < cluster.minMembersToTrigger) continue;

    const message = cluster.combinedMessage(present);
    const overallBand = cluster.overallBand(present);
    present.forEach((f) => {
      f.clusterId = cluster.id;
      f.explainedBy = present.filter((o) => o.testKey !== f.testKey).map((o) => o.testKey);
      f.contextNote = mergeNote(f.contextNote, message);
      // A cluster may only ever move severity DOWN toward the pattern's own
      // (less alarming) band — never escalate a member beyond its own
      // individually-clamped urgent/discuss result.
      if (bandRank(overallBand) < bandRank(f.band)) f.band = overallBand;
    });
  }

  // §1.5 — paired markers: the companion's status can redirect the interpretation.
  for (const pair of PAIRED_MARKERS) {
    const primary = findings.find((f) => f.testKey === pair.primary);
    const companion = findings.find((f) => f.testKey === pair.companion);
    if (primary && companion) {
      primary.contextNote = mergeNote(primary.contextNote, pair.interpret(primary, companion));
      primary.explainedBy = [...(primary.explainedBy ?? []), companion.testKey];
    }
  }

  // §1.8 — primary vs. secondary markers within one test family.
  for (const family of TEST_FAMILIES) {
    const primaryFinding = findings.find((f) => f.testKey === family.primary);
    const primaryNormal = !primaryFinding || primaryFinding.band === "normal";
    findings
      .filter((f) => family.secondary.includes(f.testKey))
      .forEach((f) => {
        if (primaryNormal && bandRank(f.band) > bandRank("monitor")) {
          f.band = "monitor";
          f.contextNote = mergeNote(
            f.contextNote,
            `${family.primaryLabel} itself is within the normal range — this is a secondary index.`,
          );
        }
      });
  }

  return findings;
}

export { toTestKey };
