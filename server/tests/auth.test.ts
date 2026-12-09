/**
 * Security tests: Broken Access Control
 *
 * Covers:
 *  - Every patient-data endpoint returns 401 when called without a session
 *  - Patient-data endpoints return 403 when a different user's session is used
 *    (cross-user access / IDOR)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

// ── Mock storage before importing routes ──────────────────────────────────────
vi.mock("../storage.js", () => ({
  saveHealthReport: vi.fn(),
  saveReportFindings: vi.fn(),
  getHealthReports: vi.fn(),
  getHealthReportsByEmail: vi.fn(),
  getHealthReportById: vi.fn(),
  getHealthReportByFileUrl: vi.fn(),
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
  getDietProgress: vi.fn(),
  saveDietProgress: vi.fn(),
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

import * as storage from "../storage.js";

const PATIENT_EMAIL = "patient@example.com";
const OTHER_EMAIL = "other@example.com";
const REPORT_ID = "report-uuid-001";

// ── App builders ──────────────────────────────────────────────────────────────

/** Returns an Express app with NO session — simulates unauthenticated caller */
async function buildUnauthApp() {
  const app = express();
  app.use(express.json());
  // No session injected → req.session is undefined
  const { default: router } = await import("../routes.js");
  app.use("/api", router);
  return app;
}

/** Returns an Express app whose session belongs to `sessionEmail` */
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

// ── 401 tests — unauthenticated requests ─────────────────────────────────────

describe("Unauthenticated requests — all patient-data endpoints return 401", () => {
  let app: express.Application;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildUnauthApp();
  });

  it("GET /api/reports → 401", async () => {
    const res = await request(app).get("/api/reports");
    expect(res.status).toBe(401);
  });

  it("GET /api/reports/:id → 401", async () => {
    const res = await request(app).get(`/api/reports/${REPORT_ID}`);
    expect(res.status).toBe(401);
  });

  it("DELETE /api/reports/:id → 401", async () => {
    const res = await request(app).delete(`/api/reports/${REPORT_ID}`);
    expect(res.status).toBe(401);
  });

  it("GET /api/diet-progress → 401", async () => {
    const res = await request(app).get("/api/diet-progress");
    expect(res.status).toBe(401);
  });

  it("POST /api/diet-progress → 401", async () => {
    const res = await request(app)
      .post("/api/diet-progress")
      .send({ startDate: "2024-01-01", milestones: {} });
    expect(res.status).toBe(401);
  });

  it("GET /api/diet-charts/:reportId → 401", async () => {
    const res = await request(app).get(`/api/diet-charts/${REPORT_ID}`);
    expect(res.status).toBe(401);
  });

  it("POST /api/diet-charts → 401", async () => {
    const res = await request(app)
      .post("/api/diet-charts")
      .send({ reportId: REPORT_ID, chartData: {} });
    expect(res.status).toBe(401);
  });

  it("GET /api/diet-charts/email-reminders → 401", async () => {
    const res = await request(app).get("/api/diet-charts/email-reminders");
    expect(res.status).toBe(401);
  });

  it("PATCH /api/diet-charts/email-reminders → 401", async () => {
    const res = await request(app)
      .patch("/api/diet-charts/email-reminders")
      .send({ enabled: false });
    expect(res.status).toBe(401);
  });

  it("GET /api/appointments → 401", async () => {
    const res = await request(app).get("/api/appointments");
    expect(res.status).toBe(401);
  });

  it("POST /api/appointments → 401", async () => {
    const res = await request(app)
      .post("/api/appointments")
      .send({ patient_name: "Test", doctor_id: "d1" });
    expect(res.status).toBe(401);
  });

  it("PATCH /api/appointments/:id/status → 401", async () => {
    const res = await request(app)
      .patch("/api/appointments/appt-001/status")
      .send({ status: "cancelled" });
    expect(res.status).toBe(401);
  });

  it("POST /api/diet-chart/email → 401", async () => {
    const res = await request(app)
      .post("/api/diet-chart/email")
      .send({ reportId: REPORT_ID });
    expect(res.status).toBe(401);
  });

  it("POST /api/followup-reminder → 401", async () => {
    const res = await request(app)
      .post("/api/followup-reminder")
      .send({ patientName: "Test", followUpItems: ["item1"] });
    expect(res.status).toBe(401);
  });

  it("POST /api/weekly-checkin → 401", async () => {
    const res = await request(app)
      .post("/api/weekly-checkin")
      .send({ patientName: "Test" });
    expect(res.status).toBe(401);
  });

  it("GET /api/files/:filename → 401", async () => {
    const res = await request(app).get("/api/files/some-report.pdf");
    expect(res.status).toBe(401);
  });
});

// ── 403 tests — cross-user access (IDOR) ─────────────────────────────────────

describe("Cross-user access — patient-data endpoints return 403 for wrong owner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/reports/:id → 403 when report belongs to a different user", async () => {
    // Report belongs to PATIENT_EMAIL; attacker has OTHER_EMAIL session
    (storage.getHealthReportById as any).mockResolvedValue({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      analysis_data: {},
    });

    const app = await buildAuthApp(OTHER_EMAIL);
    const res = await request(app).get(`/api/reports/${REPORT_ID}`);
    expect(res.status).toBe(403);
  });

  it("DELETE /api/reports/:id → 403 when report belongs to a different user", async () => {
    (storage.getHealthReportById as any).mockResolvedValue({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      analysis_data: {},
    });

    const app = await buildAuthApp(OTHER_EMAIL);
    const res = await request(app).delete(`/api/reports/${REPORT_ID}`);
    expect(res.status).toBe(403);
    // Report must NOT be deleted
    expect(storage.deleteHealthReport).not.toHaveBeenCalled();
  });

  it("GET /api/diet-charts/:reportId → 403 when chart belongs to a different user", async () => {
    (storage.getDietChartByReportId as any).mockResolvedValue({
      id: "chart-001",
      report_id: REPORT_ID,
      patient_email: PATIENT_EMAIL,
      chart_data: {},
    });

    const app = await buildAuthApp(OTHER_EMAIL);
    const res = await request(app).get(`/api/diet-charts/${REPORT_ID}`);
    expect(res.status).toBe(403);
  });

  it("POST /api/diet-charts → 403 when the linked report belongs to a different user", async () => {
    (storage.getHealthReportById as any).mockResolvedValue({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      analysis_data: {},
    });

    const app = await buildAuthApp(OTHER_EMAIL);
    const res = await request(app)
      .post("/api/diet-charts")
      .send({ reportId: REPORT_ID, chartData: { meals: {} } });
    expect(res.status).toBe(403);
    expect(storage.saveDietChart).not.toHaveBeenCalled();
  });

  it("POST /api/diet-chart/email → 403 when chart belongs to a different user", async () => {
    (storage.getDietChartByReportId as any).mockResolvedValue({
      id: "chart-001",
      report_id: REPORT_ID,
      patient_email: PATIENT_EMAIL,
      chart_data: {},
    });
    (storage.getHealthReportById as any).mockResolvedValue({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      analysis_data: {},
    });

    const app = await buildAuthApp(OTHER_EMAIL);
    const res = await request(app)
      .post("/api/diet-chart/email")
      .send({ reportId: REPORT_ID });
    expect(res.status).toBe(403);
  });

  it("PATCH /api/appointments/:id/status → 403 when appointment belongs to a different user", async () => {
    (storage.getAppointmentById as any).mockResolvedValue({
      id: "appt-001",
      patient_email: PATIENT_EMAIL,
      status: "pending",
    });

    const app = await buildAuthApp(OTHER_EMAIL);
    const res = await request(app)
      .patch("/api/appointments/appt-001/status")
      .send({ status: "cancelled" });
    expect(res.status).toBe(403);
    expect(storage.updateAppointmentStatus).not.toHaveBeenCalled();
  });

  it("GET /api/files/:filename → 403 when the file belongs to a different patient", async () => {
    // Report's file_url maps to PATIENT_EMAIL; attacker has OTHER_EMAIL session
    (storage.getHealthReportByFileUrl as any).mockResolvedValue({
      id: REPORT_ID,
      email: PATIENT_EMAIL,
      file_url: "/api/files/test-report.pdf",
    });

    const app = await buildAuthApp(OTHER_EMAIL);
    const res = await request(app).get("/api/files/test-report.pdf");
    expect(res.status).toBe(403);
  });
});
