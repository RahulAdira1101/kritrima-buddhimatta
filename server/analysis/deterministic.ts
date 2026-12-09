/**
 * Pass 0 — deterministic report triage (Tier 0, zero tokens).
 *
 * Decides whether a report is safe to fast-path to the cheap Tier-1 summary, or
 * must escalate to the 70B model. The ONLY safe direction to be wrong is
 * escalation. Marking an abnormal or ambiguous report "normal" is the most
 * dangerous failure this system can have, so the design is ESCALATION-FIRST:
 * any line we cannot positively account for as either (a) a cleanly-parsed,
 * in-range numeric lab result, (b) a recognised identity/header line, or
 * (c) pure column-header/units boilerplate, forces escalation.
 *
 * Reference ranges come from the report text itself (most lab reports print them
 * per line) rather than a hardcoded table — this avoids age/sex range
 * mismatches. A value with no printed range is unverifiable and escalates.
 */

export interface ParsedLab {
  name: string;
  value: number;
  unit: string;
  range: string;
  inRange: boolean;
  raw: string;
}

export interface Classification {
  safeNormal: boolean;
  parsed: ParsedLab[];
  reason: string;
}

// Narrative words that strongly indicate a real finding. Any occurrence
// anywhere forces escalation (secondary net; the line-accounting rule below is
// the primary one).
const RED_FLAG_WORDS = [
  "mass", "lesion", "nodule", "tumor", "tumour", "malignan", "carcinoma",
  "metasta", "positive", "reactive", "hemorrhage", "haemorrhage", "fracture",
  "thrombos", "embol", "effusion", "stenos", "occlusion", "aneurysm", "abscess",
  "cyst", "calcul", "hepatomegaly", "splenomegaly", "cirrhos", "suspicious",
  "atypical", "dysplas", "necros", "ischaem", "ischem", "infarct", "abnormal",
];

// Imaging / narrative modalities have no numeric values to range-check → always
// escalate.
const IMAGING_WORDS = [
  "ultrasound", "ultrasonograph", "sonograph", "usg", "ct scan", "ct-scan",
  "mri", "x-ray", "xray", "radiograph", "doppler", "echocardio", "biopsy",
  "histopath", "cytolog", "endoscop", "colonoscop", "mammograph", "angiograph",
  "scan report", "imaging",
];

// Identity/admin field labels. A line is skipped as admin ONLY when it begins
// with one of these labels followed by a field colon within a short distance —
// anchored, not substring, so "Average" never matches "age".
const ADMIN_LABELS = [
  "patient name", "patient", "name", "age/sex", "age", "sex", "gender", "dob",
  "date of birth", "date", "sample", "collected", "collection", "received",
  "reported", "ref by", "referred by", "referred", "referring", "referral",
  "doctor", "consultant", "lab no", "lab id", "lab", "laboratory", "clinic",
  "hospital", "address", "phone", "mobile", "email", "uhid", "mrn", "reg no",
  "registration", "barcode", "page", "printed", "generated on", "generated",
  "invoice", "bill no", "bill", "signature", "authorized", "authorised",
  "verified", "pathologist", "technician", "specimen", "department",
  "disclaimer", "comments", "comment", "remarks", "remark", "method",
];

// Words allowed to appear in a pure column-header / boilerplate line. If EVERY
// alphabetic run of length >= 3 on a leftover line is one of these, the line is
// benign header text; otherwise the line is treated as a potential finding.
const SAFE_HEADER_WORDS = new Set([
  "test", "tests", "value", "values", "result", "results", "unit", "units",
  "range", "ranges", "reference", "references", "normal", "parameter",
  "parameters", "investigation", "investigations", "method", "methods", "flag",
  "flags", "interval", "biological", "bio", "ref", "observation",
  "observations", "description", "particulars", "sno", "and", "the", "with",
]);

const MIN_PARSED = 2;

// Anchored admin-label matcher: start of line, a known label, an optional
// "/qualifier" (Age/Sex) or "(...)", then a field colon. The label must be the
// field key itself — it cannot be a prefix of a longer parameter name (so
// "Age-adjusted eGFR:" is NOT treated as admin and its value is still checked).
const ADMIN_LABEL_RE = new RegExp(
  "^\\s*(?:" +
    ADMIN_LABELS.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")).join("|") +
    ")(?:\\s*/\\s*\\w+)?(?:\\s*\\([^)]*\\))?\\s*:",
  "i",
);

/** Matches: <name> <value> [unit] <range> where range is `a - b`, `< b`, or `> a`. */
const LAB_LINE = new RegExp(
  "^\\s*" +
    "(?<name>[A-Za-z][A-Za-z0-9 ()/%.,'+-]{1,48}?)" +
    "[:\\s]+" +
    "(?<value>\\d+(?:\\.\\d+)?)" +
    // unit: either scientific-notation counts (10^3/uL, x10^9/L, million/cmm) or
    // an ordinary letter-first unit (g/dL, mg/dL, %, uIU/mL).
    "\\s*(?<unit>(?:x?\\s*10\\s*\\^?\\s*\\d+\\s*/\\s*[A-Za-zµμ]+)|[A-Za-zµμ%/][A-Za-zµμ%/0-9.^-]{0,14})?" +
    "\\s*[\\(\\[]?\\s*" +
    "(?<range>" +
      "(?:\\d+(?:\\.\\d+)?\\s*(?:[-–]|to)\\s*\\d+(?:\\.\\d+)?)" +
      "|(?:[<>]=?\\s*\\d+(?:\\.\\d+)?)" +
    ")",
  "i",
);

/** Returns true (in range), false (out of range), or null (unverifiable). */
function parseRange(range: string, value: number): boolean | null {
  const between = range.match(/(\d+(?:\.\d+)?)\s*(?:[-–]|to)\s*(\d+(?:\.\d+)?)/i);
  if (between) {
    const lo = parseFloat(between[1]);
    const hi = parseFloat(between[2]);
    if (isNaN(lo) || isNaN(hi) || hi < lo) return null;
    return value >= lo && value <= hi; // inclusive endpoints are normal
  }
  const le = range.match(/<\s*=\s*(\d+(?:\.\d+)?)/);
  if (le) { const hi = parseFloat(le[1]); return isNaN(hi) ? null : value <= hi; }
  const lt = range.match(/<\s*(\d+(?:\.\d+)?)/);
  if (lt) { const hi = parseFloat(lt[1]); return isNaN(hi) ? null : value < hi; } // strict
  const ge = range.match(/>\s*=\s*(\d+(?:\.\d+)?)/);
  if (ge) { const lo = parseFloat(ge[1]); return isNaN(lo) ? null : value >= lo; }
  const gt = range.match(/>\s*(\d+(?:\.\d+)?)/);
  if (gt) { const lo = parseFloat(gt[1]); return isNaN(lo) ? null : value > lo; } // strict
  return null;
}

function hasAny(haystack: string, needles: string[]): string | null {
  for (const n of needles) if (haystack.includes(n)) return n.trim();
  return null;
}

/** A leftover (non-lab, non-admin) line is benign only if every alphabetic run
 * of length >= 3 is a recognised header word. Anything else is a potential
 * finding and must escalate. */
function isBenignHeaderLine(line: string): boolean {
  const words = line.toLowerCase().match(/[a-zµμ]{3,}/g);
  if (!words) return true; // only numbers/units/symbols — harmless
  return words.every((w) => SAFE_HEADER_WORDS.has(w));
}

export function classifyReport(text: string): Classification {
  const lower = text.toLowerCase();

  const imaging = hasAny(lower, IMAGING_WORDS);
  if (imaging) return { safeNormal: false, parsed: [], reason: `imaging/narrative report (matched "${imaging}")` };

  const redFlag = hasAny(lower, RED_FLAG_WORDS);
  if (redFlag) return { safeNormal: false, parsed: [], reason: `red-flag term present ("${redFlag}")` };

  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);
  const parsed: ParsedLab[] = [];

  for (const line of lines) {
    // 1) Recognised identity/admin field line → skip (before lab parsing so a
    //    date/age line is never mis-read as a measurement).
    if (ADMIN_LABEL_RE.test(line)) continue;

    // 2) A cleanly-parsed numeric lab result.
    const m = line.match(LAB_LINE);
    if (m && m.groups) {
      const value = parseFloat(m.groups.value);
      const range = m.groups.range.replace(/\s+/g, " ").trim();
      const inRange = parseRange(range, value);
      if (inRange === null) {
        return { safeNormal: false, parsed, reason: `unverifiable range on "${m.groups.name.trim()}"` };
      }
      if (!inRange) {
        return { safeNormal: false, parsed, reason: `out-of-range value: ${m.groups.name.trim()} ${value} (${range})` };
      }
      parsed.push({
        name: m.groups.name.trim().replace(/[:\s]+$/, ""),
        value,
        unit: (m.groups.unit || "").trim(),
        range,
        inRange: true,
        raw: line,
      });
      continue;
    }

    // 3) Pure column-header / boilerplate line → skip.
    if (isBenignHeaderLine(line)) continue;

    // 4) Anything else is unaccounted for — escalate (covers narrative findings
    //    with or without numbers, and values we failed to range-check).
    return { safeNormal: false, parsed, reason: `unaccounted content line: "${line.slice(0, 60)}"` };
  }

  if (parsed.length < MIN_PARSED) {
    return { safeNormal: false, parsed, reason: `only ${parsed.length} verifiable value(s) parsed` };
  }

  return { safeNormal: true, parsed, reason: `${parsed.length} values parsed, all in range` };
}
