import { callGroq, shortErrorReason } from "./ai/model.js";
import type { ProviderId } from "./ai/circuitBreaker.js";
import { classifyReport, type ParsedLab } from "./analysis/deterministic.js";
import { getFindingSeverity, applyPanelCorrelations, type ClassifiedFinding, type SeverityBand } from "./lib/severity.js";
import { TEST_META, toTestKey } from "./lib/testMeta.js";
import { generatePlainLanguage } from "./findings/plainLanguage.js";
import { normalizeSex } from "./lib/identityMatch.js";

export interface Finding {
  id: string;
  parameter: string;
  value: string;
  normalRange: string;
  status: "normal" | "warning" | "critical";
  explanation: string;
  cause?: string;
  precautions: string[];
  diet: string[];
  risks: string[];
  futureAnalysis: string;
  severityTag?: string;
  // Populated by the panel-level severity pass (SEVERITY-PATTERNS-EXTENDED.md).
  // Purely additive — nothing above is removed or overwritten.
  contextNote?: string;
  clusterId?: string;
  explainedBy?: string[];
  needsConfirmation?: boolean;
  likelyArtifact?: boolean;
  // Plain-language redesign (FINDING-CARD-PLAIN-LANGUAGE.md). `band` is the
  // exact same severity value getFindingSeverity() already computed —
  // exposed here so the client can render the normal/monitor/discuss/urgent
  // vocabulary directly instead of re-deriving it from status/severityTag.
  band?: SeverityBand;
  // Only generated for categorical/descriptive findings (e.g. imaging) that
  // have no numeric value to gauge — see attachPlainLanguage() below.
  plainHeadline?: string;
}

/**
 * Record of the Tier-3 safety re-read (see PASS 3 in `analyzeWithAI`). Purely
 * a record of what the check did — it can never alter, downgrade or remove a
 * finding. Present only when the report had at least one critical finding.
 */
export interface VerificationRecord {
  /** "passed"/"flagged" = the check ran; "skipped" = no slot could serve it. */
  status: "passed" | "flagged" | "skipped";
  /** Slot that served the check, when it ran. */
  provider?: string;
  /** True when the check ran somewhere other than the independent provider,
   * i.e. it re-read the analysis using the same vendor that wrote it. */
  degraded?: boolean;
  /** Contradictions the checker reported, when status is "flagged". */
  issues?: string[];
  /** Short, stack-free reason when status is "skipped". */
  reason?: string;
}

export interface AnalysisResults {
  reportType: string;
  findings: Finding[];
  patientName?: string;
  patientAge?: string;
  /** Sex/gender exactly as stated on the report (e.g. "F", "Male"); undefined
   * when the report does not explicitly state it — never inferred. */
  patientSex?: string;
  patientInfo?: { name?: string; age?: string; date?: string };
  reportDate?: string;
  labProvider?: string;
  referredByDoctor?: string;
  aiAccuracy?: number;
  keyInsights?: string[];
  /** Outcome of the Tier-3 verification pass; absent when no finding was
   * critical, so the pass never ran. Recorded on the report so a skipped or
   * degraded safety check is visible afterwards, not only in the logs. */
  verification?: VerificationRecord;
}

/** Matches a (possibly comma-grouped) number, e.g. "165,000", "11,200", "4.1",
 * "228". Large lab counts (platelet/WBC) are routinely printed with thousands
 * separators — without allowing commas inside the digit run, `[\d.]+` alone
 * stops at the first comma and silently truncates e.g. "165,000" to "165". */
const NUMBER = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;

/** Parses a comma-grouped number string (as matched by NUMBER) into a float. */
function toFloat(raw: string): number {
  return parseFloat(raw.replace(/,/g, ""));
}

function calculateDeviation(value: string, normalRange: string): number {
  const num = parseFloat(value.replace(/[^\d.-]/g, ""));
  if (isNaN(num)) return 0;
  const range = normalRange.match(new RegExp(`(${NUMBER})\\s*-\\s*(${NUMBER})`));
  if (range) {
    const mid = (toFloat(range[1]) + toFloat(range[2])) / 2;
    return Math.abs(((num - mid) / mid) * 100);
  }
  const single = normalRange.match(new RegExp(`[<>]?\\s*(${NUMBER})`));
  if (single) {
    const ref = toFloat(single[1]);
    return Math.abs(((num - ref) / ref) * 100);
  }
  return 0;
}

/** Parses "136-145" / "<73" / ">150" style range strings into numeric bounds. */
function parseRange(normalRange: string): { low: number | null; high: number | null } {
  const between = normalRange.match(new RegExp(`(${NUMBER})\\s*-\\s*(${NUMBER})`));
  if (between) return { low: toFloat(between[1]), high: toFloat(between[2]) };
  const lessThan = normalRange.match(new RegExp(`<\\s*(${NUMBER})`));
  if (lessThan) return { low: null, high: toFloat(lessThan[1]) };
  const greaterThan = normalRange.match(new RegExp(`>\\s*(${NUMBER})`));
  if (greaterThan) return { low: toFloat(greaterThan[1]), high: null };
  return { low: null, high: null };
}

function parseNumericValue(value: string): number | null {
  const num = parseFloat(String(value).replace(/[^\d.-]/g, ""));
  return isNaN(num) ? null : num;
}

/**
 * Applies the SEVERITY-PATTERNS-EXTENDED.md classification (per-finding
 * baseline + panel-level correlation pass) on top of the findings the AI
 * already produced. Purely additive: `status`/`severityTag`/`explanation`
 * are refined to reflect the more nuanced `band`, never overwritten wholesale
 * — and a finding's `band` can never end up softer than its raw AI-assigned
 * status would allow for `critical`/`warning` results (see
 * `clampNeverSoftensUrgent` in lib/severity.ts).
 */
function applySeverityPatterns(findings: Finding[], patientAge?: string): Finding[] {
  const ageMatch = patientAge?.match(/(\d{1,3})/);
  const patientContext = { age: ageMatch ? parseInt(ageMatch[1], 10) : undefined };

  const classified: ClassifiedFinding[] = findings.map((f) => {
    const testKey = toTestKey(f.parameter);
    const { low, high } = parseRange(f.normalRange);
    return getFindingSeverity(
      { testKey, value: parseNumericValue(f.value), refLow: low, refHigh: high, rawFlag: f.status },
      patientContext,
      TEST_META[testKey],
    );
  });

  applyPanelCorrelations(classified);

  return findings.map((f, i) => {
    const c = classified[i];
    // Map the refined band back onto the status/severityTag the existing UI
    // already renders, so the extra rules actually change what a patient
    // sees without touching any rendering component.
    const bandToStatus: Record<string, Finding["status"]> = {
      urgent: "critical",
      discuss: "warning",
      monitor: "warning",
      normal: "normal",
    };
    const bandToTag: Record<string, string> = {
      urgent: "danger",
      discuss: "below_line",
      monitor: "average",
    };
    const status = bandToStatus[c.band];
    const severityTag = c.band === "normal" ? calculateSeverityTag(f.value, f.normalRange, "normal") : bandToTag[c.band];
    return {
      ...f,
      status,
      severityTag,
      band: c.band,
      explanation: c.contextNote ? `${f.explanation} ${c.contextNote}`.trim() : f.explanation,
      contextNote: c.contextNote,
      clusterId: c.clusterId,
      explainedBy: c.explainedBy,
      needsConfirmation: c.needsConfirmation,
      likelyArtifact: c.likelyArtifact,
    };
  });
}

/** True for a categorical/descriptive finding (e.g. an imaging result like
 * "Diffuse disc bulge...") rather than a numeric lab value — mirrors the
 * exact condition under which the frontend's ReferenceRangeBar gauge already
 * falls back to a meaningless dot position instead of a real gauge. */
function isCategoricalFinding(finding: Finding): boolean {
  const { low, high } = parseRange(finding.normalRange);
  const hasNumericValue = parseNumericValue(finding.value) !== null;
  const hasNumericRange = low !== null || high !== null;
  return !hasNumericValue || !hasNumericRange;
}

/**
 * Generates the plain-language headline for categorical findings (see
 * server/findings/plainLanguage.ts). Best-effort only: a failed/slow model
 * call must never block or fail the whole report — a finding simply renders
 * without `plainHeadline` and the client falls back to the parameter name.
 * Purely additive: never touches `band`, `status`, `severityTag`, or
 * `explanation` — severity/plain-language stay two separate concerns.
 */
async function attachPlainLanguage(findings: Finding[]): Promise<Finding[]> {
  const results = await Promise.allSettled(
    findings.map(async (f) => {
      if (!isCategoricalFinding(f)) return f;
      const { headline } = await generatePlainLanguage(f.value, f.parameter);
      return { ...f, plainHeadline: headline };
    }),
  );
  return results.map((r, i) => (r.status === "fulfilled" ? r.value : findings[i]));
}

function calculateSeverityTag(value: string, normalRange: string, status: string): string {
  if (status === "normal") {
    const dev = calculateDeviation(value, normalRange);
    if (dev <= 5) return "optimal";
    if (dev <= 10) return "normal";
    return "average";
  }
  if (status === "warning") {
    return calculateDeviation(value, normalRange) <= 20 ? "average" : "below_line";
  }
  return "danger";
}

function generateInsights(findings: Finding[]): string[] {
  const insights: string[] = [];
  const critical = findings.filter((f) => f.status === "critical");
  const warning = findings.filter((f) => f.status === "warning");
  if (critical.length > 0) insights.push(`Critical attention needed: ${critical.map((f) => f.parameter).join(", ")}`);
  if (warning.length > 0) insights.push(`Monitor closely: ${warning.slice(0, 2).map((f) => f.parameter).join(", ")}`);
  const danger = findings.filter((f) => f.severityTag === "danger");
  if (danger.length > 0) insights.push(`${danger.length} parameter(s) require immediate medical attention`);
  const normal = findings.filter((f) => f.status === "normal").length;
  if (normal > 0) insights.push(`${normal} parameter(s) within normal range`);
  return insights.slice(0, 5);
}

// Static (cacheable) prompt for the cheap normal-report path. It only rephrases
// facts the deterministic pass already established — it must never diagnose.
const NORMAL_SUMMARY_PROMPT = `You are a friendly medical assistant writing a short, reassuring summary for a patient whose lab report has ALREADY been verified in code to be entirely within normal reference ranges. Every value the user lists is confirmed normal.

Rules:
- Do NOT diagnose, do NOT invent findings, do NOT mention any abnormality, risk, or disease.
- Keep it warm, brief, and non-alarming.
Return ONLY valid JSON: { "summary": "2-3 sentence reassuring overview", "tips": ["short general wellness tip", "another", "another"] }`;

/**
 * Running counts of verification passes that had to degrade to a non-
 * independent provider, or could not run at all.
 *
 * The failure this replaces printed a full stack trace per report, which made
 * "every critical report is going unverified" look like ordinary log noise. A
 * single counted line per occurrence surfaces the same fact at a glance.
 */
const verifyCounts = { degraded: 0, skipped: 0 };

/** Read the running verification counters (for health reporting and tests). */
export function getVerificationCounts(): { degraded: number; skipped: number } {
  return { ...verifyCounts };
}

// Static (cacheable) verification prompt for Tier 3 (urgent findings only).
const VERIFY_PROMPT = `You are a clinical safety checker. You are given the source values from a report and the analysis that was generated from them. Check ONLY whether the analysis CONTRADICTS the source values (e.g. calls a clearly out-of-range value "normal", or misstates a number).
Return ONLY valid JSON: { "consistent": true|false, "issues": ["short description of any contradiction"] }. If everything is consistent, return { "consistent": true, "issues": [] }.`;

/** The slot a Tier-3 check is meant to run on: a vendor independent of the one
 * that produced the analysis being checked. Anything else is a degraded check. */
const INDEPENDENT_VERIFY_PROVIDER: ProviderId = "claude";

/**
 * PASS 3 — the safety re-read of critical findings.
 *
 * Runs the generated analysis back past a checker to see whether it
 * contradicts the source values. It is a safety net, not a gate: it may only
 * warn, log and record. It never alters, downgrades or removes a finding, and
 * it never blocks or fails the analysis — the patient always gets the report.
 *
 * The routing (Claude first, then the Groq accounts) lives in TIER_CHAINS in
 * server/ai/model.ts. Whichever slot actually served the check comes back via
 * `providerRef`, so a check that fell back to the same vendor that wrote the
 * analysis is recorded as degraded rather than passed off as independent.
 */
async function verifyCriticalFindings(critical: Finding[]): Promise<VerificationRecord> {
  const verifyRef: { provider?: ProviderId } = {};
  try {
    const check = await callGroq({
      task: "verify_output",
      temperature: 0,
      system: VERIFY_PROMPT,
      user: JSON.stringify({
        sourceValues: critical.map((f) => ({ parameter: f.parameter, value: f.value, normalRange: f.normalRange })),
        generatedAnalysis: critical.map((f) => ({ parameter: f.parameter, status: f.status, explanation: f.explanation })),
      }),
      providerRef: verifyRef,
    });

    const provider = verifyRef.provider;
    const degraded = provider !== INDEPENDENT_VERIFY_PROVIDER;
    if (degraded) {
      verifyCounts.degraded++;
      console.warn(
        `[cascade] tier=3 verification DEGRADED (x${verifyCounts.degraded}) — ran on ${provider ?? "unknown"} ` +
        `instead of ${INDEPENDENT_VERIFY_PROVIDER}, so it is not an independent second opinion`,
      );
    }

    const j = JSON.parse(check);
    if (j && j.consistent === false) {
      const issues = Array.isArray(j.issues) ? j.issues.map(String) : [];
      console.warn("[cascade] tier=3 verification flagged possible contradiction:", issues);
      return { status: "flagged", provider, degraded, issues };
    }
    console.log(`[cascade] tier=3 verification passed for critical finding(s) via ${provider ?? "unknown"}`);
    return { status: "passed", provider, degraded };
  } catch (err) {
    // Every slot in the Tier-3 chain was unavailable (or the checker returned
    // something unparseable). The finding stands exactly as analysed — record
    // that it went unverified instead of swallowing the failure, and keep the
    // log to one counted line rather than a stack trace per report.
    const reason = shortErrorReason(err);
    verifyCounts.skipped++;
    console.warn(
      `[cascade] tier=3 verification SKIPPED (x${verifyCounts.skipped}) — ` +
      `${critical.length} critical finding(s) went unverified: ${reason}`,
    );
    return { status: "skipped", reason };
  }
}

/** Build a full AnalysisResults deterministically for a report the Pass-0
 * classifier confirmed is entirely normal, then add a friendly Tier-1 summary.
 * Findings themselves cost ZERO tokens; only the short summary uses the 8B model. */
async function buildNormalAnalysis(
  parsed: ParsedLab[],
  extractedText: string,
  targetLanguage: string,
  providerRef?: { provider?: ProviderId },
): Promise<AnalysisResults> {
  const findings: Finding[] = parsed.map((p, i) => ({
    id: String(i + 1),
    parameter: p.name,
    value: p.unit ? `${p.value} ${p.unit}` : `${p.value}`,
    normalRange: p.range,
    status: "normal",
    explanation: "This value is within the normal reference range.",
    cause: "",
    precautions: ["Maintain your current healthy routine", "Stay physically active", "Attend routine check-ups"],
    diet: ["Eat a balanced, varied diet", "Stay well hydrated", "Limit processed and sugary foods"],
    risks: [],
    futureAnalysis: "No action needed beyond routine monitoring at your next check-up.",
    severityTag: calculateSeverityTag(String(p.value), p.range, "normal"),
  }));

  const patient = extractPatientInfo(extractedText);

  let keyInsights = generateInsights(findings);
  try {
    const raw = await callGroq({
      task: "normal_summary",
      system: NORMAL_SUMMARY_PROMPT,
      user:
        (targetLanguage !== "English" ? `Write the summary and tips in ${targetLanguage}.\n\n` : "") +
        `All of these values are confirmed within normal range:\n` +
        parsed.map((p) => `- ${p.name}: ${p.value}${p.unit ? " " + p.unit : ""} (normal ${p.range})`).join("\n"),
      providerRef,
    });
    const j = JSON.parse(raw);
    const tips = Array.isArray(j.tips) ? j.tips.slice(0, 3) : [];
    if (typeof j.summary === "string" && j.summary.trim()) {
      keyInsights = [j.summary.trim(), ...tips].slice(0, 5);
    }
  } catch (err) {
    // Summary is a nicety; the deterministic findings + insights already stand.
    console.error("[cascade] normal_summary failed, using deterministic insights:", err);
  }

  return {
    reportType: "Blood/Lab Test",
    patientName: patient.name,
    patientAge: patient.age,
    patientSex: patient.sex,
    reportDate: patient.date || new Date().toISOString().split("T")[0],
    labProvider: "Medical Laboratory",
    referredByDoctor: "Not specified",
    patientInfo: { name: patient.name, age: patient.age, date: new Date().toLocaleDateString() },
    findings,
    aiAccuracy: 100,
    keyInsights,
  };
}

/** Lightweight patient-header extraction for the deterministic path. */
function extractPatientInfo(text: string): { name: string; age: string; sex?: string; date?: string } {
  const nameM = text.match(/(?:patient\s*name|name)\s*[:\-]\s*([A-Za-z][A-Za-z .]{1,40})/i);
  const ageM = text.match(/age\s*[:\-]?\s*(\d{1,3})\s*(?:years|yrs|y)?/i);
  const dateM = text.match(/(\d{4}-\d{2}-\d{2})|(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/);
  // Only explicit statements count ("Sex: F", "Gender: Male", "Age/Sex: 29/F");
  // absence simply leaves sex undefined — never guessed.
  const sexM =
    text.match(/(?:sex|gender)\s*[:\-]\s*(male|female|m|f)\b/i) ||
    text.match(/age\s*\/\s*sex\s*[:\-]?\s*\d{1,3}\s*\/\s*(male|female|m|f)\b/i);
  return {
    name: nameM ? nameM[1].trim() : "Patient",
    age: ageM ? `${ageM[1]} years` : "Not specified",
    sex: sexM ? sexM[1] : undefined,
    date: dateM ? dateM[0] : undefined,
  };
}

function preprocessText(text: string): string {
  let processed = text.replace(/\s+/g, " ");
  processed = processed.replace(/_{3,}|={3,}|-{3,}|\*{3,}/g, "");
  const patterns = [/page \d+ of \d+/gi, /printed on:.*/gi, /confidential.*/gi, /©.*rights reserved/gi, /www\.\S+/gi, /https?:\/\/\S+/gi];
  patterns.forEach((p) => (processed = processed.replace(p, "")));
  const lines = processed.split("\n").filter((l) => l.trim().length > 5);
  processed = [...new Set(lines)].join("\n").replace(/\n{3,}/g, "\n\n");
  // The model (gpt-oss-120b) has a context window far larger than any real
  // report text, so this cap only exists to stop a truly pathological input
  // from blowing up cost/latency — it must never bite a normal multi-page
  // report. A 10,000-char cap used to silently drop everything past ~page 5
  // of a dense multi-page lab report (e.g. an 11-page report can easily
  // extract to ~20,000+ chars), so later pages' findings were never sent to
  // the AI at all. Raised well above any realistic report length.
  if (processed.length > 120000) {
    processed = processed.slice(0, 120000);
  }
  return processed.trim();
}

/**
 * Groq's max_tokens cap can cut the report_analysis response off mid-JSON on
 * a long or heavily-garbled report — image-based (OCR) uploads hit this more
 * often because the model spends extra tokens reconstructing noisy text. A
 * hard JSON.parse() failure there used to surface as an opaque, generic
 * "Failed to analyze report" with zero findings, even when most of the
 * report had already been analyzed before the cutoff. Recover what's usable
 * instead: parse normally first, then salvage whichever finding objects
 * completed before the truncation so the patient gets a partial-but-real
 * result rather than nothing.
 */
function parseAnalysisJson(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    // fall through to salvage below
  }

  const findingsKeyIndex = raw.indexOf('"findings"');
  const arrayStart = findingsKeyIndex === -1 ? -1 : raw.indexOf("[", findingsKeyIndex);
  if (arrayStart === -1) {
    throw new Error("AI response was truncated before returning valid JSON.");
  }

  // Walk the findings array in the raw text, keeping only complete
  // top-level `{ ... }` objects and discarding whatever was cut off
  // mid-object at the very end.
  let depth = 0;
  let objStart = -1;
  const completeObjects: string[] = [];
  for (let i = arrayStart + 1; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "{") {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0 && objStart !== -1) {
        completeObjects.push(raw.slice(objStart, i + 1));
        objStart = -1;
      }
    } else if (ch === "]" && depth === 0) {
      break; // reached the real end of the array — nothing was truncated
    }
  }
  if (completeObjects.length === 0) {
    throw new Error("AI response was truncated before any finding completed.");
  }

  // Header fields (patientName, reportType, etc.) always precede "findings"
  // in the prompted output shape, so they're intact even when the array
  // itself got cut off — recover them best-effort; missing them still
  // leaves the salvaged findings usable.
  let headerData: any = {};
  try {
    headerData = JSON.parse(`${raw.slice(0, findingsKeyIndex).replace(/,\s*$/, "")}}`);
  } catch {
    // best-effort only
  }

  const parsedFindings: any[] = [];
  for (const objText of completeObjects) {
    try {
      parsedFindings.push(JSON.parse(objText));
    } catch {
      // skip the rare individually-malformed object rather than failing everything
    }
  }
  console.warn(
    `[analyze] report_analysis response was truncated — salvaged ${parsedFindings.length} finding(s) instead of failing the whole report.`,
  );

  return { ...headerData, findings: parsedFindings };
}

export async function analyzeMedicalReport(
  extractedText: string,
  fileType: string,
  isImageBased: boolean,
  preferredLanguage: string = "English",
  /** Optional out-param: set to the AI provider that served the dominant
   * (report_analysis / normal_summary) call, for callers that want to record
   * it — e.g. the background queue processor persisting analysis_provider. */
  providerRef?: { provider?: ProviderId },
): Promise<AnalysisResults> {
  const processedText = preprocessText(extractedText);
  const targetLanguage = preferredLanguage || "English";

  // ── PASS 0 — deterministic triage (0 tokens) ──────────────────────────────
  // A report we can fully account for AND that is entirely in range fast-paths
  // to the cheap Tier-1 summary. Everything else escalates to the 70B model.
  // NB: triage runs on the RAW text — preprocessText() collapses newlines, which
  // the line-based classifier depends on.
  const triage = classifyReport(extractedText);
  if (triage.safeNormal) {
    console.log(`[cascade] tier=1 normal report — ${triage.reason}`);
    return buildNormalAnalysis(triage.parsed, extractedText, targetLanguage, providerRef);
  }
  console.log(`[cascade] tier=2 escalating to 70B — ${triage.reason}`);
  const languageInstruction =
    targetLanguage !== "English"
      ? `\n\nCRITICAL LANGUAGE REQUIREMENT: Translate ALL explanations, causes, precautions, diet recommendations, risks, and future analysis into ${targetLanguage}. Keep medical terms accurate.`
      : "";

  const ocrNote = isImageBased
    ? `\n\nOCR DOCUMENT NOTE: This text was extracted via OCR from a scanned/photographed medical document. It may contain:
- Character substitution errors (e.g., '0' vs 'O', 'l' vs '1', 'rn' vs 'm')
- Merged or split words due to scanner artifacts
- Missing punctuation or irregular spacing
- Partial words or incomplete lines at page edges
INSTRUCTION: Reconstruct the intended medical content intelligently. Use your knowledge of standard medical terminology, lab values, and report formats to interpret ambiguous text. Do NOT discard any section — attempt to extract every finding even if the text is imperfect.`
    : '';

  const systemPrompt = `You are a highly experienced medical report analyzer with expertise in interpreting all types of medical documents including handwritten, scanned, low-quality, and printed reports. Your job is to extract EVERY SINGLE finding from the report — do not skip or summarize any organ, test, or section. Any language or OCR notes are provided in the user message.

CRITICAL INSTRUCTIONS:

1. Extract patient details from the report header:
   - Patient name, age, report date, lab/clinic name, referring doctor
   - Patient sex/gender ONLY if it is explicitly stated on the report (e.g. "Sex: F", "Age/Sex: 29/F", "Gender: Male"). If the report does not explicitly state it, set patientSex to null — NEVER infer it from the name, findings, or anything else
   - If OCR text is unclear, make your best inference based on context and common formats

2. COMPREHENSIVELY extract ALL findings. For a multi-organ report (ultrasound, CT scan, MRI, full body checkup), you MUST include a separate finding entry for EVERY organ/region examined, including:
   - All organs with normal findings (e.g. "Gallbladder - Normal", "Spleen - Normal")
   - All organs with abnormal findings with full detail
   - All blood/urine test parameters (even if partially readable)
   - All imaging findings (each organ separately)
   - Do NOT combine multiple organs into one finding
   - Do NOT skip organs just because they are normal
   - For scanned reports: if a value looks corrupted (e.g., "1O" instead of "10"), correct it and use the most likely medical value
   - For a CBC/complete blood count panel specifically, calculated red-cell indices are NOT redundant with Hemoglobin/RBC Count/Hematocrit — they describe cell size, colour, and uniformity and drive a dedicated visualization. If the report prints them, you MUST extract EACH of the following as its own separate finding whenever present, even when normal: MCV (Mean Corpuscular Volume), MCH (Mean Corpuscular Hemoglobin), MCHC (Mean Corpuscular Hemoglobin Concentration), and RDW/RDW-CV (Red Cell Distribution Width). Do not fold them into the RBC Count finding or omit them as "already covered".

3. For EACH finding provide:
   - parameter: organ/test name (e.g. "Liver", "Right Kidney", "Hemoglobin")
   - value: measured finding or observed value with units (correct OCR errors intelligently)
   - normalRange: expected normal value or appearance
   - status: "normal", "warning", or "critical"
   - explanation: 1-2 plain-language sentences explaining what this means for the patient
   - cause: 1-2 sentences explaining WHY or HOW this condition typically develops (root cause/origin)
   - precautions: 3 practical precautions the patient should take
   - diet: 3 specific dietary recommendations for this condition
   - risks: 3 potential risks if left untreated
   - futureAnalysis: 2-sentence future outlook for this parameter

4. Determine report type (Ultrasound, Blood Test, CT Scan, MRI, etc.)
5. If the document is a handwritten or low-quality scan, still extract as much as possible — do not return empty findings

Return ONLY valid JSON with no markdown, no code blocks, no extra text — just the raw JSON object in this exact format:
{
  "reportType": "Abdominal Ultrasound",
  "patientName": "Full Name",
  "patientAge": "XX years",
  "patientSex": "Male | Female | null (null unless explicitly stated on the report)",
  "reportDate": "YYYY-MM-DD",
  "labProvider": "Lab/Clinic Name",
  "referredByDoctor": "Doctor Name",
  "findings": [
    {
      "parameter": "Liver",
      "value": "Mildly enlarged (14.8 cm) with increased echogenicity",
      "normalRange": "Normal size (up to 15 cm) and echogenicity",
      "status": "warning",
      "explanation": "The liver is slightly enlarged and shows signs of fatty infiltration.",
      "cause": "Fatty liver typically develops due to excess fat accumulation from high-calorie diets, obesity, alcohol consumption, or metabolic conditions like diabetes.",
      "precautions": ["Avoid alcohol", "Exercise regularly", "Monitor liver enzymes"],
      "diet": ["Reduce fatty foods", "Increase vegetables", "Stay hydrated"],
      "risks": ["Progression to cirrhosis", "Liver failure", "Impaired liver function"],
      "futureAnalysis": "Regular follow-up recommended. Lifestyle changes can reverse early fatty liver."
    }
  ]
}`;

  const analysisText = await callGroq({
    task: "report_analysis",
    // Image OCR reports need more room to reconstruct; text reports use the
    // task default (8000).
    maxTokens: isImageBased ? 10000 : undefined,
    temperature: 0.1,
    system: systemPrompt,
    // Variable per-request context (language + OCR notes + the report itself)
    // goes here so the system prompt above stays byte-identical and cacheable.
    user: `${languageInstruction}${ocrNote}\n\nAnalyze this medical report comprehensively. Extract EVERY finding for EVERY organ/parameter mentioned:\n\n${processedText}\n\nReturn only valid JSON. Include all organs/parameters, even normal ones.`,
    providerRef,
  });
  if (!analysisText) throw new Error("No response from Groq");

  const analysisData = parseAnalysisJson(analysisText);

  let findings: Finding[] = (analysisData.findings || []).map((f: any, i: number) => {
    const finding: Finding = {
      id: String(i + 1),
      parameter: f.parameter || "Unknown",
      value: f.value || "N/A",
      normalRange: f.normalRange || "N/A",
      status: f.status || "normal",
      explanation: f.explanation || "",
      cause: f.cause || "",
      precautions: Array.isArray(f.precautions) ? f.precautions.slice(0, 3) : [],
      diet: Array.isArray(f.diet) ? f.diet.slice(0, 3) : [],
      risks: Array.isArray(f.risks) ? f.risks.slice(0, 3) : [],
      futureAnalysis: f.futureAnalysis || "",
      severityTag: calculateSeverityTag(f.value, f.normalRange, f.status),
    };
    return finding;
  });

  // Panel-level severity refinement (magnitude/direction/clusters/pairs/
  // families/confirmation/artifact rules) — see server/lib/severity.ts.
  findings = applySeverityPatterns(findings, analysisData.patientAge);

  // Plain-language headline for categorical/descriptive findings (imaging,
  // etc.) — see server/findings/plainLanguage.ts and
  // attached_assets/FINDING-CARD-PLAIN-LANGUAGE.md. Runs after severity so it
  // never influences band/status; best-effort, never blocks the report.
  findings = await attachPlainLanguage(findings);

  const totalParams = findings.length;
  const extractedParams = findings.filter((f) => f.value !== "N/A").length;
  const aiAccuracy = totalParams > 0 ? Math.round((extractedParams / totalParams) * 100) : 85;

  // ── PASS 3 — verification, urgent findings only ────────────────────────────
  // Rare by design: only when a finding is critical do we spend a second short
  // pass checking the analysis does not contradict the source values. This can
  // only surface a warning; it NEVER downgrades or removes a finding.
  const critical = findings.filter((f) => f.status === "critical");
  const verification = critical.length > 0 ? await verifyCriticalFindings(critical) : undefined;

  return {
    reportType: analysisData.reportType || "Medical Report",
    patientName: analysisData.patientName || "Patient",
    patientAge: analysisData.patientAge || "Not specified",
    // Only pass through a value that normalizes to a real stated sex — a
    // model returning "null"/"unknown"/etc. must not masquerade as a signal.
    patientSex: typeof analysisData.patientSex === "string" && normalizeSex(analysisData.patientSex) ? analysisData.patientSex : undefined,
    reportDate: analysisData.reportDate || new Date().toISOString().split("T")[0],
    labProvider: analysisData.labProvider || "Medical Laboratory",
    referredByDoctor: analysisData.referredByDoctor || "Not specified",
    patientInfo: {
      name: analysisData.patientName || "Patient",
      age: analysisData.patientAge || "Not specified",
      date: new Date().toLocaleDateString(),
    },
    findings,
    aiAccuracy,
    keyInsights: generateInsights(findings),
    verification,
  };
}
