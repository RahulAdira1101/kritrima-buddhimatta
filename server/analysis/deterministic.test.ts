/**
 * Safety regression tests for the Pass-0 report classifier.
 *
 * The invariant under test: it is only ever safe to ESCALATE. Every abnormal,
 * ambiguous, imaging, or unparseable report MUST return safeNormal:false. Only a
 * report whose every line is either a cleanly-parsed in-range numeric lab
 * result, a recognised identity/admin line, or pure header boilerplate may
 * fast-path to the cheap tier.
 *
 * Run: npx vitest run server/analysis/deterministic.test.ts
 */
import { describe, expect, it } from "vitest";
import { classifyReport } from "./deterministic.js";

const CASES: Array<[string, string, boolean]> = [
  ["normal panel", "Patient Name: John Doe\nAge: 34 years\nDate: 2026-01-10\nHemoglobin 14.2 g/dL 13.0 - 17.0\nTSH 2.1 uIU/mL 0.4 - 4.0\nGlucose 88 mg/dL 70 - 100\nTotal Cholesterol 180 mg/dL < 200", true],
  ["normal with header row", "Test Value Unit Reference Range\nHemoglobin 14 g/dL 13-17\nTSH 2 uIU/mL 0.4-4", true],
  ["normal parenthesised ranges", "Name: Jane\nAge/Sex : 29/F\nHemoglobin: 13.5 (12.0-16.0)\nPlatelet: 250 (150-410)\nWBC: 7.2 (4.0-11.0)", true],
  ["admin substring collision (Average)", "Average Glucose 5 mmol/L 4-6\nHbA1c 5.4 % 4-6", true],
  ["admin prefix collision (Age-adjusted)", "Age-adjusted eGFR: 90 mL 60-120\nCreatinine 0.9 mg/dL 0.6-1.2", true],
  // Must escalate:
  ["out-of-range value", "Hemoglobin 9.1 g/dL 13.0 - 17.0\nTSH 2.1 uIU/mL 0.4 - 4.0\nGlucose 88 mg/dL 70 - 100", false],
  ["qualitative narrative finding", "Hemoglobin 14 g/dL 13-17\nTSH 2 uIU/mL 0.4-4\nImpression: fatty infiltration of liver", false],
  ["qualitative finding, no digit", "Hemoglobin 14 g/dL 13-17\nTSH 2 uIU/mL 0.4-4\nColour: turbid appearance", false],
  ["strict cutoff equality", "LDL 200 mg/dL < 200\nHDL 50 mg/dL > 40", false],
  ["imaging report", "Abdominal Ultrasound\nLiver normal", false],
  ["red-flag term", "Hemoglobin 14 g/dL 13-17\nTSH 2 uIU/mL 0.4-4\nThyroid nodule seen", false],
  ["value with no printed range", "Hemoglobin 14 g/dL\nTSH 2 uIU/mL\nGlucose 88 mg/dL", false],
  ["too few parsed values", "Hemoglobin 14 g/dL 13-17", false],
];

describe("classifyReport escalation safety", () => {
  it.each(CASES)("%s", (_name, text, expected) => {
    const result = classifyReport(text);
    expect(result.safeNormal, result.reason).toBe(expected);
  });
});
