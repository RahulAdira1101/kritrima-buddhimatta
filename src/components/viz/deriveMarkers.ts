// Turns the existing `Finding[]` this app already produces into the typed
// `Marker[]` the panel registry/dispatcher work with. Presentation-layer only:
// every `band` is copied straight from the finding the severity engine
// already classified (server/lib/severity.ts) — nothing here recomputes it.
import type { Finding } from '../LandingPage';
import { bandFromFinding } from '../findings/FindingCard';
import type { Marker } from './types';

/**
 * Free-text finding names → the canonical keys PANEL_REGISTRY uses. This is
 * intentionally a separate, more complete table than server/lib/testMeta.ts's
 * ALIASES — that one only needs to cover tests with special severity rules,
 * this one needs to cover every marker any registered panel looks for.
 * A name with no match here still gets a Marker (via a generic slugify), it
 * just won't be claimed by a registered panel — see the fallback chain in
 * PanelRenderer.tsx.
 */
const ALIASES: Array<[RegExp, string]> = [
  // Red cell indices. MCHC needs its own entry — it's a standard, near-universal
  // CBC line (colour *concentration*, alongside MCH's colour *content*) and was
  // previously left to fall through to "Other results" even though the MCH
  // pattern already special-cased around it.
  [/\bmcv\b|mean\s*corpuscular\s*volume/i, 'mcv'],
  [/\bmchc\b|mean\s*corpuscular\s*h(a)?emoglobin\s*conc/i, 'mchc'],
  [/\bmch\b(?!c)|mean\s*corpuscular\s*h(a)?emoglobin(?!\s*conc)/i, 'mch'],
  [/\brdw\b|red\s*cell\s*distribution\s*width/i, 'rdw'],
  // Hemoglobin and hematocrit/PCV are the two most commonly printed CBC values
  // of all and were missing entirely — every real CBC report has them.
  [/\bh(a)?emoglobin\b(?!.*a1c)|\bhgb\b|\bhb\b(?!\s*-?\s*a1c)/i, 'hemoglobin'],
  [/\bh(a)?ematocrit\b|\bpcv\b|packed\s*cell\s*volume/i, 'hematocrit'],
  [/platelet\s*count/i, 'platelet_count'],
  [/\bmpv\b|mean\s*platelet\s*volume/i, 'mpv'],
  [/\bpdw\b|platelet\s*distribution\s*width/i, 'pdw'],
  // WBC differential: real reports print BOTH a percentage row ("Neutrophils")
  // and a separate absolute-count row ("Absolute Neutrophil Count", cells/cumm)
  // for each cell type. Without excluding "absolute", the absolute-count row
  // (wrong scale entirely) would silently overwrite the percentage the
  // composition (stacked-bar-to-100%) panel needs.
  [/^(?!.*\babsolute\b).*\bneutrophil/i, 'neutrophils'],
  [/^(?!.*\babsolute\b).*\blymphocyte/i, 'lymphocytes'],
  [/^(?!.*\babsolute\b).*\bmonocyte/i, 'monocytes'],
  [/^(?!.*\babsolute\b).*\beosinophil/i, 'eosinophils'],
  [/^(?!.*\babsolute\b).*\bbasophil/i, 'basophils'],
  [/\btsh\b|thyroid\s*stimulating\s*hormone/i, 'tsh'],
  [/free\s*t4|ft4/i, 'free_t4'],
  [/free\s*t3|ft3/i, 'free_t3'],
  [/total\s*t3\b/i, 'total_t3'],
  [/total\s*t4\b/i, 'total_t4'],
  // Plain "T3"/"T4" (no free/total qualifier) conventionally means the total
  // assay — checked last so "Free T3"/"Free T4" above still win first.
  [/\bt3\b/i, 'total_t3'],
  [/\bt4\b/i, 'total_t4'],
  // "BUN/Creatinine Ratio" contains the word "creatinine" and would otherwise
  // silently overwrite the actual serum creatinine reading with the ratio.
  [/\bcreatinine\b(?!.*\bratio\b)/i, 'creatinine'],
  [/\begfr\b|estimated\s*gfr/i, 'egfr'],
  [/(\burea\b|\bbun\b)(?!.*\bratio\b)/i, 'urea'],
  [/\bsodium\b/i, 'sodium'],
  [/\bpotassium\b/i, 'potassium'],
  [/\bchloride\b/i, 'chloride'],
  [/uric\s*acid(?!.*crystal)/i, 'uric_acid'],
  // "SGOT/SGPT Ratio" contains both marker names — exclude it the same way.
  [/(\bsgot\b|\bast\b)(?!.*\bratio\b)/i, 'sgot'],
  [/(\bsgpt\b|\balt\b)(?!.*\bratio\b)/i, 'sgpt'],
  [/alkaline\s*phosphatase|\balp\b/i, 'alkaline_phosphatase'],
  [/\bggt\b|gamma[\s-]?gt/i, 'ggt'],
  [/bilirubin.*total|total.*bilirubin/i, 'bilirubin_total'],
  [/\balbumin\b(?!.*creatinine)(?!.*\bratio\b)/i, 'albumin'],
  // "LDL/HDL Ratio" and "Total Cholesterol/HDL Ratio" both contain "hdl"/"ldl"
  // and would otherwise overwrite the plain LDL/HDL readings the ratio_pair
  // panel needs. "Non-HDL Cholesterol" is a distinct test from HDL itself.
  [/^(?!.*\bratio\b).*\bldl\b/i, 'ldl'],
  [/^(?!.*(\bratio\b|non[\s-]?hdl)).*\bhdl\b/i, 'hdl'],
  // "Cholesterol/HDL Ratio" (also printed as "Total Cholesterol/HDL Ratio")
  // previously had no alias at all and fell through to the generic
  // "Other results" fallback. Matched *before* the plain ldl/hdl/total
  // cholesterol entries above would otherwise be reached, but those already
  // exclude "ratio" themselves so ordering here doesn't matter in practice —
  // this just gives the ratio its own canonical key instead of none.
  [/(total\s*)?cholesterol\s*\/\s*hdl\s*ratio/i, 'cholesterol_hdl_ratio'],
  // The rest of a standard lipid profile — previously unmapped entirely, so
  // these fell through to the generic "Other results" fallback instead of
  // showing up alongside LDL/HDL where a patient is already looking.
  // "Total Cholesterol/HDL Ratio" contains "total cholesterol" too, so it
  // needs the same ratio exclusion as the LDL/HDL entries above.
  [/^(?!.*\bratio\b).*total\s*cholesterol/i, 'total_cholesterol'],
  [/triglyceride/i, 'triglycerides'],
  [/\bvldl\b/i, 'vldl'],
  [/non[\s-]?hdl\s*cholesterol|non[\s-]?hdl\b/i, 'non_hdl_cholesterol'],
  [/pus\s*cell/i, 'pus_cells'],
  [/(urine|urinary).*\brbc\b|\brbc\b.*urine/i, 'urine_rbc'],
  [/epithelial\s*cell/i, 'epithelial_cells'],
  [/uric\s*acid\s*crystal/i, 'urine_uric_acid_crystals'],
  [/triple\s*phosphate/i, 'urine_triple_phosphate_crystals'],
];

export function toPanelKey(parameter: string): string {
  for (const [pattern, key] of ALIASES) {
    if (pattern.test(parameter)) return key;
  }
  return parameter
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

interface ParsedNumeric {
  value: number;
  unit?: string;
  refLow?: number;
  refHigh?: number;
}

/** Matches a (possibly comma-grouped) number, e.g. "165,000", "11,200", "4.1",
 * "228". Large lab counts (platelet/WBC) are routinely printed with thousands
 * separators — without allowing commas inside the digit run, `[\d.]+` alone
 * stops at the first comma and silently truncates e.g. "165,000" to "165". */
const NUMBER = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;

/** Parses a comma-grouped number string (as matched by NUMBER) into a float. */
function toFloat(raw: string): number {
  return parseFloat(raw.replace(/,/g, ''));
}

/** Parses a raw finding's value + reference-range text into the numeric
 * shape RangeGaugeBar needs to draw its gauge. */
function parseNumeric(value: string, normalRange: string): ParsedNumeric | null {
  const valueMatch = value.match(new RegExp(`(${NUMBER})\\s*([a-zA-Z/%]*)`));
  if (!valueMatch) return null;
  const numericValue = toFloat(valueMatch[1]);
  const unit = valueMatch[2] || undefined;

  const rangeMatch = normalRange.match(new RegExp(`(${NUMBER})\\s*-\\s*(${NUMBER})`));
  if (rangeMatch) {
    return { value: numericValue, unit, refLow: toFloat(rangeMatch[1]), refHigh: toFloat(rangeMatch[2]) };
  }
  const lessThan = normalRange.match(new RegExp(`<\\s*(${NUMBER})`));
  if (lessThan) {
    return { value: numericValue, unit, refLow: 0, refHigh: toFloat(lessThan[1]) };
  }
  const greaterThan = normalRange.match(new RegExp(`>\\s*(${NUMBER})`));
  if (greaterThan) {
    return { value: numericValue, unit, refLow: toFloat(greaterThan[1]) };
  }
  // A bare number with no range at all — still a usable value, just no band drawn.
  return { value: numericValue, unit };
}

/**
 * Mirrors ResultsPage.tsx's own `isCategoricalFinding` exactly (duplicated,
 * not imported, for the same reason FindingCard duplicates it: so neither
 * component's behaviour can drift from an edit made for the other's sake).
 * A finding only gets numeric shape treatment when BOTH its value AND its
 * range look like numbers — a stray digit inside descriptive text (e.g.
 * "L4-L5" in an imaging finding) must not be mistaken for a lab value.
 */
function isNumericShaped(value: string, normalRange: string): boolean {
  const hasNumericValue = new RegExp(`(${NUMBER})\\s*([a-zA-Z/%]*)`).test(value);
  const hasNumericRange =
    new RegExp(`(${NUMBER})\\s*-\\s*(${NUMBER})`).test(normalRange) ||
    new RegExp(`[<>]\\s*(${NUMBER})`).test(normalRange);
  return hasNumericValue && hasNumericRange;
}

export function deriveMarker(finding: Finding): Marker {
  const parsed = isNumericShaped(finding.value, finding.normalRange)
    ? parseNumeric(finding.value, finding.normalRange)
    : null;
  return {
    key: toPanelKey(finding.parameter),
    id: finding.id,
    label: finding.parameter,
    value: parsed?.value,
    rawValue: finding.value,
    rawRange: finding.normalRange,
    unit: parsed?.unit,
    refLow: parsed?.refLow,
    refHigh: parsed?.refHigh,
    band: bandFromFinding(finding),
    status: finding.status,
    sourceFinding: finding,
  };
}

export function deriveMarkers(findings: Finding[]): Marker[] {
  return findings.map(deriveMarker);
}
