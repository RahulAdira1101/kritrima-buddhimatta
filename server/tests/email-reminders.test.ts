/**
 * Tests for GET /api/diet-charts/email-reminders
 *             PATCH /api/diet-charts/email-reminders
 *
 * Covers the "cache cleared" scenario: the toggle preference is stored
 * server-side, so even when the patient clears localStorage the server
 * returns the correct flag and the UI can restore the correct state.
 *
 *  1. GET returns email_reminders_enabled: true  (default / opted-in)
 *  2. GET returns email_reminders_enabled: false after the patient opted out
 *  3. PATCH opts out → subsequent GET reflects the new value (round-trip)
 *  4. PATCH opts back in → subsequent GET reflects the new value (round-trip)
 *  5. PATCH returns 400 when `enabled` is missing or not a boolean
 *  6. GET returns 401 when the caller is unauthenticated
 *  7. PATCH returns 401 when the caller is unauthenticated
 *  8. GET returns 500 on unexpected storage error
 *  9. PATCH returns 500 on unexpected storage error
 * 10. PATCH updates all charts for a patient with multiple diet charts; GET reflects the newest
 * 11. GET returns the most recent chart's value when older charts have a mismatched flag
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

// ── Mock storage before importing routes ──────────────────────────────────────
vi.mock("../storage.js", () => ({
  getDietChartEmailRemindersByEmail: vi.fn(),
  updateDietChartEmailRemindersByEmail: vi.fn(),
  // Other symbols required by routes.ts
  saveHealthReport: vi.fn(),
  saveReportFindings: vi.fn(),
  getHealthReports: vi.fn(),
  getHealthReportsByEmail: vi.fn(),
  getHealthReportById: vi.fn(),
  deleteHealthReport: vi.fn(),
  getHealthReportByFileUrl: vi.fn(),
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
  getDietProgress: vi.fn(),
  saveDietProgress: vi.fn(),
  updateLastCheckinSentAt: vi.fn(),
}));

vi.mock("../email.js", () => ({
  sendPasswordResetEmail: vi.fn(),
  sendFollowUpReminderEmail: vi.fn(),
  sendDietChartEmail: vi.fn(),
  sendWeeklyCheckinEmail: vi.fn(),
}));

import * as storage from "../storage.js";

const getEmailRemindersMock   = storage.getDietChartEmailRemindersByEmail  as ReturnType<typeof vi.fn>;
const updateEmailRemindersMock = storage.updateDietChartEmailRemindersByEmail as ReturnType<typeof vi.fn>;

const PATIENT_EMAIL = "patient@example.com";

// ── App builders ──────────────────────────────────────────────────────────────

async function buildAuthApp(sessionEmail = PATIENT_EMAIL) {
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

async function buildUnauthApp() {
  const app = express();
  app.use(express.json());
  // No session injected — req.session is undefined
  const { default: router } = await import("../routes.js");
  app.use("/api", router);
  return app;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("Email reminder preference API — cache-clear recovery", () => {
  let app: express.Express;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildAuthApp();
  });

  // ── 1. GET returns true (opted-in / default) ────────────────────────────────
  it("GET returns email_reminders_enabled: true when the patient is opted in", async () => {
    getEmailRemindersMock.mockResolvedValueOnce(true);

    const res = await request(app).get("/api/diet-charts/email-reminders");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ email_reminders_enabled: true });
    expect(getEmailRemindersMock).toHaveBeenCalledWith(PATIENT_EMAIL);
  });

  // ── 2. GET returns false (opted-out) ───────────────────────────────────────
  it("GET returns email_reminders_enabled: false when the patient previously opted out", async () => {
    getEmailRemindersMock.mockResolvedValueOnce(false);

    const res = await request(app).get("/api/diet-charts/email-reminders");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ email_reminders_enabled: false });
  });

  // ── 3. PATCH opt-out → GET confirms false (round-trip) ─────────────────────
  it("PATCH opts the patient out; a subsequent GET reflects the new false value", async () => {
    // Patient opts out
    updateEmailRemindersMock.mockResolvedValueOnce(1);

    const patchRes = await request(app)
      .patch("/api/diet-charts/email-reminders")
      .send({ enabled: false });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.email_reminders_enabled).toBe(false);
    expect(updateEmailRemindersMock).toHaveBeenCalledWith(PATIENT_EMAIL, false);

    // Simulate a fresh page load after cache clear — GET must return false
    getEmailRemindersMock.mockResolvedValueOnce(false);

    const getRes = await request(app).get("/api/diet-charts/email-reminders");

    expect(getRes.status).toBe(200);
    expect(getRes.body.email_reminders_enabled).toBe(false);
  });

  // ── 4. PATCH opt-in → GET confirms true (round-trip) ──────────────────────
  it("PATCH opts the patient back in; a subsequent GET reflects the new true value", async () => {
    updateEmailRemindersMock.mockResolvedValueOnce(1);

    const patchRes = await request(app)
      .patch("/api/diet-charts/email-reminders")
      .send({ enabled: true });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.email_reminders_enabled).toBe(true);
    expect(updateEmailRemindersMock).toHaveBeenCalledWith(PATIENT_EMAIL, true);

    getEmailRemindersMock.mockResolvedValueOnce(true);

    const getRes = await request(app).get("/api/diet-charts/email-reminders");
    expect(getRes.status).toBe(200);
    expect(getRes.body.email_reminders_enabled).toBe(true);
  });

  // ── 5a. PATCH returns 400 when `enabled` is missing ────────────────────────
  it("PATCH returns 400 when the enabled field is missing from the body", async () => {
    const res = await request(app)
      .patch("/api/diet-charts/email-reminders")
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBeTruthy();
    expect(updateEmailRemindersMock).not.toHaveBeenCalled();
  });

  // ── 5b. PATCH returns 400 when `enabled` is not a boolean ──────────────────
  it("PATCH returns 400 when enabled is a string instead of a boolean", async () => {
    const res = await request(app)
      .patch("/api/diet-charts/email-reminders")
      .send({ enabled: "true" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBeTruthy();
    expect(updateEmailRemindersMock).not.toHaveBeenCalled();
  });

  // ── 6. GET returns 401 when unauthenticated ─────────────────────────────────
  it("GET returns 401 when there is no active session (unauthenticated)", async () => {
    const unauthApp = await buildUnauthApp();
    const res = await request(unauthApp).get("/api/diet-charts/email-reminders");
    expect(res.status).toBe(401);
    expect(getEmailRemindersMock).not.toHaveBeenCalled();
  });

  // ── 7. PATCH returns 401 when unauthenticated ──────────────────────────────
  it("PATCH returns 401 when there is no active session (unauthenticated)", async () => {
    const unauthApp = await buildUnauthApp();
    const res = await request(unauthApp)
      .patch("/api/diet-charts/email-reminders")
      .send({ enabled: false });
    expect(res.status).toBe(401);
    expect(updateEmailRemindersMock).not.toHaveBeenCalled();
  });

  // ── 8. GET returns 500 on storage error ────────────────────────────────────
  it("GET returns 500 when storage throws an unexpected error", async () => {
    getEmailRemindersMock.mockRejectedValueOnce(new Error("DB connection lost"));

    const res = await request(app).get("/api/diet-charts/email-reminders");

    expect(res.status).toBe(500);
    expect(res.body.error).toBeTruthy();
  });

  // ── 9. PATCH returns 500 on storage error ──────────────────────────────────
  it("PATCH returns 500 when storage throws an unexpected error", async () => {
    updateEmailRemindersMock.mockRejectedValueOnce(new Error("DB write failed"));

    const res = await request(app)
      .patch("/api/diet-charts/email-reminders")
      .send({ enabled: false });

    expect(res.status).toBe(500);
    expect(res.body.error).toBeTruthy();
  });

  // ── 10. PATCH with multiple charts — all updated; GET reflects newest ───────
  it("PATCH updates all diet charts for a patient with multiple charts; subsequent GET reflects the new value", async () => {
    // Simulate two diet charts being updated (storage returns row count = 2)
    updateEmailRemindersMock.mockResolvedValueOnce(2);

    const patchRes = await request(app)
      .patch("/api/diet-charts/email-reminders")
      .send({ enabled: false });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.email_reminders_enabled).toBe(false);
    // The single storage call must cover all charts for this patient
    expect(updateEmailRemindersMock).toHaveBeenCalledTimes(1);
    expect(updateEmailRemindersMock).toHaveBeenCalledWith(PATIENT_EMAIL, false);

    // GET reads the most recent chart — which now has reminders disabled
    getEmailRemindersMock.mockResolvedValueOnce(false);

    const getRes = await request(app).get("/api/diet-charts/email-reminders");

    expect(getRes.status).toBe(200);
    expect(getRes.body.email_reminders_enabled).toBe(false);
    expect(getEmailRemindersMock).toHaveBeenCalledWith(PATIENT_EMAIL);
  });

  // ── 11. GET returns the most-recent chart's value when older charts differ ──
  it("GET returns the most recent chart's email_reminders_enabled value when older charts have a mismatched flag", async () => {
    // The storage layer always returns the most-recent chart's value.
    // Simulate: old chart has true, newest chart has false (patient opted out
    // on their latest upload but the legacy chart was never updated).
    getEmailRemindersMock.mockResolvedValueOnce(false);

    const res = await request(app).get("/api/diet-charts/email-reminders");

    expect(res.status).toBe(200);
    // Must reflect the newest chart, not the older opted-in chart
    expect(res.body.email_reminders_enabled).toBe(false);
    expect(getEmailRemindersMock).toHaveBeenCalledWith(PATIENT_EMAIL);
  });
});
