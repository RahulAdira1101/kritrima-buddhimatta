import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { payloadContainsChild, requiresProcessingConsent } from "./privacyEligibility.js";

describe("privacy eligibility boundaries", () => {
  it.each([0, 10, "10", "17 years", "18 months", "40 weeks", "3 days"])("recognizes a structured child age %s", age => {
    expect(payloadContainsChild({ analysisData: { patientAge: age } })).toBe(true);
  });
  it("recognizes alternate structured names and broader labeled OCR ages", () => {
    expect(payloadContainsChild({ patient: { patient_age: 10 } })).toBe(true);
    expect(payloadContainsChild({ approx_age: 17 })).toBe(true);
    expect(payloadContainsChild({ patientAge: "17yo" })).toBe(true);
    expect(payloadContainsChild({ extractedText: "Age/Sex 10/M" })).toBe(true);
    expect(payloadContainsChild({ extractedText: "Age: 18 months" })).toBe(true);
    expect(payloadContainsChild({ patientAge: 18 })).toBe(false);
    expect(payloadContainsChild({ patientAge: "40 years", findings: [{ value: "10" }] })).toBe(false);
  });
  it.each([
    { patientAge: 24, ageUnit: "months" },
    { patientAge: "24", patient_age_unit: "months" },
    { ageInMonths: "24" },
    { patient: { ageInMonths: "24" } },
    { patientAge: { value: 24, unit: "months" } },
    { patientAge: 24, ageUnit: "unrecognised" },
    { patientAge: "24 years", ageUnit: "months" },
    { ageYears: 24, ageUnit: "months" },
    { patientAge: "24 months extra" },
    { ageUnit: "months", patient: { patientAge: 24 } },
    { patientAge: 936, ageUnit: "weeks" },
    { patientAge: 939, ageUnit: "weeks" },
    { patientAge: 6574, ageUnit: "days" },
  ])("fails closed for child or ambiguous age quantities: %j", payload => {
    expect(payloadContainsChild(payload)).toBe(true);
  });
  it("keeps consistent adult quantities eligible, including adult ages expressed in months", () => {
    expect(payloadContainsChild({ patientAge: 24, ageUnit: "years" })).toBe(false);
    expect(payloadContainsChild({ ageInMonths: "216" })).toBe(false);
    expect(payloadContainsChild({ ageInMonths: "240" })).toBe(false);
    expect(payloadContainsChild({ patientAge: "24 years", ageUnit: "years" })).toBe(false);
  });
  it("protects all health mutation routes and any new route by default", () => {
    const routes = [...readFileSync("server/routes.ts", "utf8").matchAll(/router\.(post|patch|put)\("([^"]+)"/g)];
    for (const [, method, route] of routes) {
      const exempt = route.startsWith("/auth/") || route.startsWith("/credits/") || route === "/admin/glossary" || route === "/profiles/active";
      expect(requiresProcessingConsent(method.toUpperCase(), route), `${method} ${route}`).toBe(!exempt);
    }
    expect(requiresProcessingConsent("POST", "/new-health-endpoint")).toBe(true);
    expect(requiresProcessingConsent("PATCH", "/diet-charts/email-reminders", { enabled: false })).toBe(false);
    expect(requiresProcessingConsent("DELETE", "/reports/example")).toBe(false);
  });
});
