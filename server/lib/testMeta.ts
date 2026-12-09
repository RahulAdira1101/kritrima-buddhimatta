/**
 * Rule tables for the severity-classification extension (SEVERITY-PATTERNS-EXTENDED.md).
 *
 * This is what keeps the classifier general instead of hardcoded: adding a new
 * test's special handling means adding a row here, never touching the
 * classification logic in `severity.ts`.
 *
 * CLINICIAN CAVEAT (unavoidable, repeated from the spec): every row below —
 * which direction is concerning, which tests are artifact-prone, which
 * clusters/pairs/families are "known" — is a placeholder informed by one
 * sample report's own printed reference text, not independent clinical
 * judgment. These must be reviewed and adjusted by a clinician before they
 * drive what any real patient sees.
 */

import type { ClassifiedFinding } from "./severity.js";

export interface TestMeta {
  testKey: string;
  concerningDirection: "low" | "high" | "both";
  needsConfirmation?: boolean;
  /** testKeys of findings elsewhere in the same panel that can explain a false/borderline result. */
  confirmationConfounders?: string[];
  artifactProne?: boolean;
}

export const TEST_META: Record<string, TestMeta> = {
  sodium: { testKey: "sodium", concerningDirection: "both" },
  chloride: { testKey: "chloride", concerningDirection: "both" },
  potassium: { testKey: "potassium", concerningDirection: "both" },
  // Low creatinine in an older adult usually reflects lower muscle mass, not
  // kidney function — only the high direction (reduced filtration) is a risk.
  creatinine: { testKey: "creatinine", concerningDirection: "high" },
  hba1c: { testKey: "hba1c", concerningDirection: "high" },
  ldl: { testKey: "ldl", concerningDirection: "high" },
  systolic_bp: { testKey: "systolic_bp", concerningDirection: "high" },
  absolute_basophil_count: { testKey: "absolute_basophil_count", concerningDirection: "high" },
  microalbumin: {
    testKey: "microalbumin",
    concerningDirection: "high",
    needsConfirmation: true,
    confirmationConfounders: ["glucose_fasting", "hba1c"],
  },
  acr: {
    testKey: "acr",
    concerningDirection: "high",
    needsConfirmation: true,
    confirmationConfounders: ["glucose_fasting", "hba1c"],
  },
  urine_amorphous_material: {
    testKey: "urine_amorphous_material",
    concerningDirection: "high",
    artifactProne: true,
  },
  urine_triple_phosphate_crystals: {
    testKey: "urine_triple_phosphate_crystals",
    concerningDirection: "high",
    artifactProne: true,
  },
  urine_uric_acid_crystals: {
    testKey: "urine_uric_acid_crystals",
    concerningDirection: "high",
    artifactProne: true,
  },
  // ...extend per test as the app ingests more panel types. A test with no
  // entry here simply skips every rule in this file and falls through to the
  // original per-finding baseline unchanged.
};

/** Free-text finding names → canonical testKey. Checked before falling back
 * to a generic slugify, since real report text ("Microalbumin-Albumin",
 * "Amorphous Material") rarely matches a clean key on its own. */
const ALIASES: Array<[RegExp, string]> = [
  [/\bhba1c\b|glycated\s*h(a)?emoglobin/i, "hba1c"],
  [/\bldl\b/i, "ldl"],
  [/systolic/i, "systolic_bp"],
  [/\bcreatinine\b/i, "creatinine"],
  [/\bsodium\b/i, "sodium"],
  [/\bchloride\b/i, "chloride"],
  [/\bpotassium\b/i, "potassium"],
  [/absolute\s*basophil/i, "absolute_basophil_count"],
  [/microalbumin/i, "microalbumin"],
  [/\bacr\b|albumin.{0,15}creatinine\s*ratio/i, "acr"],
  [/fasting\s*glucose|glucose.{0,10}fasting/i, "glucose_fasting"],
  [/homocysteine/i, "homocysteine"],
  [/vitamin\s*b.?12|\bb12\b/i, "vitamin_b12"],
  [/vitamin\s*b.?9|folate|folic\s*acid/i, "vitamin_b9"],
  [/alkaline\s*phosphatase|\balp\b/i, "alkaline_phosphatase"],
  [/\bggt\b|gamma[\s-]?gt/i, "ggt"],
  [/platelet\s*count/i, "platelet_count"],
  [/\bpdw\b|platelet\s*distribution\s*width/i, "pdw"],
  [/\bmpv\b|mean\s*platelet\s*volume/i, "mpv"],
  [/amorphous\s*material/i, "urine_amorphous_material"],
  [/triple\s*phosphate/i, "urine_triple_phosphate_crystals"],
  [/uric\s*acid\s*crystal/i, "urine_uric_acid_crystals"],
];

export function toTestKey(parameter: string): string {
  for (const [pattern, key] of ALIASES) {
    if (pattern.test(parameter)) return key;
  }
  return parameter
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export interface Cluster {
  id: string;
  members: string[];
  minMembersToTrigger: number;
  combinedMessage: (present: ClassifiedFinding[]) => string;
  overallBand: (present: ClassifiedFinding[]) => ClassifiedFinding["band"];
}

export const KNOWN_CLUSTERS: Cluster[] = [
  {
    id: "b12_folate_homocysteine",
    members: ["homocysteine", "vitamin_b12", "vitamin_b9"],
    minMembersToTrigger: 2, // homocysteine + at least one low B-vitamin
    combinedMessage: () =>
      "Your homocysteine is elevated, and it's very likely explained by the vitamin B12/folate levels also seen in this panel — these usually respond well to supplementation, rather than being three separate concerns.",
    overallBand: () => "discuss",
  },
];

export interface PairedMarker {
  primary: string;
  companion: string;
  interpret: (primary: ClassifiedFinding, companion: ClassifiedFinding) => string;
}

export const PAIRED_MARKERS: PairedMarker[] = [
  {
    primary: "alkaline_phosphatase",
    companion: "ggt",
    interpret: (_alp, ggt) =>
      ggt.band === "normal"
        ? "This is elevated, but a related liver marker (GGT) is normal — which points more toward a bone-related cause than a liver one."
        : "This is elevated alongside another liver marker, which points more toward a liver or bile-duct cause.",
  },
];

export interface TestFamily {
  primary: string;
  primaryLabel: string;
  secondary: string[];
}

export const TEST_FAMILIES: TestFamily[] = [
  { primary: "platelet_count", primaryLabel: "Your platelet count", secondary: ["pdw", "mpv"] },
];
