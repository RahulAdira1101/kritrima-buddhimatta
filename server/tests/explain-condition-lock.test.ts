/**
 * Regression tests for POST /api/explain-condition — the Premium Insights gate.
 *
 * The condition-explainer modal falls back to the raw report wording on any
 * non-OK response (it now labels each status honestly — see
 * src/components/__tests__/ConditionExplainerModal.errors.test.tsx). The
 * endpoint used to 402 whenever a report's stored `insights_unlocked` flag
 * was false — even though the credit system is switched off globally, so the
 * client never showed the finding as locked and simply looked broken.
 *
 * Covers:
 *  1. Credits OFF + report not unlocked → must NOT 402 (the reported bug)
 *  2. Ownership is still enforced regardless of the credit switch
 *  3. Unknown report id is still a 404
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const PATIENT_EMAIL = "patient@example.com";
const REPORT_ID = "report-uuid-001";

vi.mock("../storage.js", () => ({
  getHealthReportById: vi.fn(),
  // Other symbols routes.ts imports — stubbed
  getDietProgress: vi.fn(),
  saveDietProgress: vi.fn(),
  saveHealthReport: vi.fn(),
  saveReportFindings: vi.fn(),
  getHealthReports: vi.fn(),
  getHealthReportsByEmail: vi.fn(),
  deleteHealthReport: vi.fn(),
  createAppointment: vi.fn(),
  getAppointments: vi.fn(),
  getAppointmentById: vi.fn(),
  updateAppointmentStatus: vi.fn(),
  emailExists: vi.fn(),
  createPasswordResetToken: vi.fn(),
  getPasswordResetToken: vi.fn(),
  markTokenUsed: vi.fn(),
  updatePasswordHashForEmail: vi.fn(),
  saveDietChart: vi.fn(),
  getDietChartByReportId: vi.fn(),
  getHealthReportByFileUrl: vi.fn(),
  updateDietChartEmailRemindersByEmail: vi.fn(),
  getDietChartEmailRemindersByEmail: vi.fn(),
  updateLastCheckinSentAt: vi.fn(),
}));

vi.mock("../email.js", () => ({
  sendPasswordResetEmail: vi.fn(),
  sendFollowUpReminderEmail: vi.fn(),
  sendDietChartEmail: vi.fn(),
  sendWeeklyCheckinEmail: vi.fn(),
}));

// The AI layer is not under test here — force it to fail so every request
// lands on the deterministic fallback and the assertions are about the GATE,
// not about model output.
vi.mock("../ai/model.js", () => ({
  callGroq: vi.fn().mockRejectedValue(new Error("AI disabled in test")),
}));

import * as storage from "../storage.js";
import { CREDITS_ENABLED } from "../credits/featureFlags.js";

const getReportMock = storage.getHealthReportById as ReturnType<typeof vi.fn>;

async function buildApp(sessionEmail = PATIENT_EMAIL) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res: any, next: any) => {
    req.session = { email: sessionEmail };
    next();
  });
  const { default: router } = await import("../routes.js");
  app.use("/api", router);
  return app;
}

const BODY = {
  parameterName: "Left anterior 1/3 true vocal cord",
  value: "abnormal",
  explanation: "Cancer cells are present in the left anterior third of the true vocal cord.",
  reportId: REPORT_ID,
};

describe("POST /api/explain-condition — Premium Insights gate", () => {
  let app: express.Express;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildApp();
  });

  it("does not paywall a locked report while the credit system is switched off", async () => {
    // Credits are off project-wide; this test encodes that assumption.
    expect(CREDITS_ENABLED).toBe(false);

    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false, // the state 36 of 38 stored reports are in
    });

    const res = await request(app).post("/api/explain-condition").send(BODY);

    // The bug: this used to be 402, which the modal renders as
    // "We couldn't reach the server to generate a simpler explanation".
    expect(res.status).toBe(200);
    expect(res.body.simpleExplanation).toBeTruthy();
  });

  it("guesses a real body location from the finding name when the AI layer is unavailable", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send(BODY);

    // BODY.parameterName is "Left anterior 1/3 true vocal cord" — the AI
    // layer is forced to fail in this suite, so this must come from the
    // keyword-matching fallback rather than the hardcoded "general" bucket.
    expect(res.status).toBe(200);
    expect(res.body.source).toBe("unavailable");
    expect(res.body.highlight).toBe("throat");
    expect(res.body.whereInBody).toBeTruthy();
  });

  it("does not mistake the word 'outer' for the uterus stem", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Cortical bone density",
      explanation: "Measures the density of the outer shell of the bone.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).not.toBe("uterus");
    expect(res.body.highlight).toBe("general");
  });

  it("does not guess a side for an unsided kidney finding", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Kidney stone",
      explanation: "A hard mineral deposit found in the kidney.",
    });

    expect(res.status).toBe(200);
    // Must not fabricate laterality the source text doesn't contain.
    expect(res.body.highlight).not.toBe("left_kidney");
    expect(res.body.highlight).not.toBe("right_kidney");
    expect(res.body.highlight).toBe("kidney");
    expect(res.body.whereInBody).toBeTruthy();
  });

  it("does not silently pick one side when both are named (bilateral kidney finding)", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Bilateral kidney cysts",
      explanation: "Cysts found on both the left kidney and the right kidney.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).not.toBe("left_kidney");
    expect(res.body.highlight).not.toBe("right_kidney");
    expect(res.body.highlight).toBe("kidney");
  });

  it("still identifies an explicitly sided kidney finding", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Left kidney cyst",
      explanation: "A fluid-filled sac found on the left kidney.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).toBe("left_kidney");
  });

  it("does not let an unrelated 'valve' mention (e.g. ileocecal valve) trigger the heart highlight", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Ileocecal valve",
      explanation: "The valve between the small and large intestine.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).not.toBe("heart");
    expect(res.body.highlight).toBe("large_intestine");
  });

  it("does not label a diffuse blood marker (CRP) as a liver finding just because its glossary definition mentions the liver", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "CRP",
      explanation: "Elevated",
    });

    expect(res.status).toBe(200);
    expect(res.body.source).toBe("glossary");
    expect(res.body.highlight).not.toBe("liver");
    expect(res.body.highlight).toBe("general");
  });

  it("does not arbitrarily pick one organ (heart) for a multi-organ enzyme (AST) whose glossary definition names liver, heart, and muscle", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "AST",
      explanation: "Elevated",
    });

    expect(res.status).toBe(200);
    expect(res.body.source).toBe("glossary");
    expect(res.body.highlight).toBe("general");
  });

  it("falls back to 'general' rather than guessing when the finding-specific explanation names more than one organ", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Unusual enzyme panel",
      explanation: "This enzyme can originate from the liver, the heart, or skeletal muscle.",
    });

    expect(res.status).toBe(200);
    expect(res.body.source).toBe("unavailable");
    expect(res.body.highlight).toBe("general");
  });

  it("falls back to 'general' when no anatomical keyword matches", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Neutrophil-to-Lymphocyte Ratio",
      explanation: "A calculated ratio used as a general inflammation marker.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).toBe("general");
    expect(res.body.whereInBody).toBe("");
  });

  it("identifies a spleen finding, including the 'splenomegaly' stem", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Splenomegaly",
      explanation: "The spleen is enlarged beyond the normal size range.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).toBe("spleen");
    expect(res.body.whereInBody).toBeTruthy();
  });

  it("identifies an esophagus finding", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Esophageal stricture",
      explanation: "Narrowing of a section of the esophagus, restricting how food passes through it.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).toBe("esophagus");
  });

  it("identifies an adrenal gland finding, treating it as a single unsided highlight", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Adrenal insufficiency",
      explanation: "The adrenal glands aren't producing enough cortisol.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).toBe("adrenal_glands");
  });

  it("identifies a bladder finding, including the 'urinary bladder' and 'cystitis' phrasing", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Cystitis",
      explanation: "Inflammation of the urinary bladder, often caused by infection.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).toBe("bladder");
  });

  it("does not let the new bare 'bladder' keyword steal a single-word gallbladder finding", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Gallbladder polyp",
      explanation: "A growth found on the wall of the gallbladder.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).toBe("gallbladder");
  });

  it("does not let the new bare 'bladder' keyword steal the spaced 'gall bladder' phrasing either", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      insights_unlocked: false,
    });

    const res = await request(app).post("/api/explain-condition").send({
      ...BODY,
      parameterName: "Gall bladder polyp",
      explanation: "A growth found on the wall of the gall bladder.",
    });

    expect(res.status).toBe(200);
    expect(res.body.highlight).toBe("gallbladder");
  });

  it("still refuses a report belonging to somebody else", async () => {
    getReportMock.mockResolvedValueOnce({
      id: REPORT_ID,
      email: "someone-else@example.com",
      insights_unlocked: true,
    });

    const res = await request(app).post("/api/explain-condition").send(BODY);

    expect(res.status).toBe(403);
  });

  it("still 404s an unknown report id", async () => {
    getReportMock.mockResolvedValueOnce(null);

    const res = await request(app).post("/api/explain-condition").send(BODY);

    expect(res.status).toBe(404);
  });

  it("requires parameterName", async () => {
    const res = await request(app)
      .post("/api/explain-condition")
      .send({ ...BODY, parameterName: "" });

    expect(res.status).toBe(400);
  });
});
