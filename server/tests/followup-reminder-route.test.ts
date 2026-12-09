/**
 * Tests for POST /api/followup-reminder — route behaviour
 *
 * Covers:
 *  - Missing required fields → 400
 *  - Email service failure ("Email service not configured") → 500 (not 503)
 *  - Generic email service failure → 500
 *  - Happy path → 200 { success: true }
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import request from "supertest";

// ── Mock storage before importing routes ──────────────────────────────────────
vi.mock("../storage.js", () => ({
  saveHealthReport: vi.fn(),
  saveReportFindings: vi.fn(),
  getHealthReports: vi.fn(),
  getHealthReportsByEmail: vi.fn(),
  getHealthReportById: vi.fn(),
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
  getDietProgress: vi.fn(),
  saveDietProgress: vi.fn(),
  updateDietChartEmailRemindersByEmail: vi.fn(),
  getDietChartEmailRemindersByEmail: vi.fn(),
  updateLastCheckinSentAt: vi.fn(),
}));

// ── Mock email module ─────────────────────────────────────────────────────────
vi.mock("../email.js", () => ({
  sendDietChartEmail: vi.fn(),
  sendFollowUpReminderEmail: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  sendWeeklyCheckinEmail: vi.fn(),
}));

import * as email from "../email.js";

const sendReminderMock = email.sendFollowUpReminderEmail as ReturnType<typeof vi.fn>;

// ── Build a minimal Express app that uses the real routes ─────────────────────
async function buildApp(sessionEmail = PATIENT_EMAIL) {
  const app = express();
  app.use(express.json());
  // Inject a fake session so requireAuth middleware is satisfied
  app.use((req: any, _res: any, next: any) => {
    req.session = { email: sessionEmail };
    next();
  });
  const { default: router } = await import("../routes.js");
  app.use("/api", router);
  return app;
}

// ── Shared payload helpers ────────────────────────────────────────────────────
const PATIENT_EMAIL = "patient@example.com";
const PATIENT_NAME = "Test Patient";

function basePayload(overrides: Record<string, unknown> = {}) {
  return {
    patientName: PATIENT_NAME,
    followUpItems: [{ specialist: "Cardiologist", reason: "High cholesterol" }],
    doctorName: "Dr. Smith",
    reportDate: "1 Jan 2025",
    ...overrides,
  };
}

// Each test uses a unique source IP so the rate-limiter never blocks.
let ipCounter = 0;
function uniqueIp() {
  ipCounter += 1;
  return `10.3.${Math.floor(ipCounter / 256)}.${ipCounter % 256}`;
}

function post(app: express.Application, body: Record<string, unknown>) {
  return request(app)
    .post("/api/followup-reminder")
    .set("x-forwarded-for", uniqueIp())
    .send(body);
}

// ── Tests ─────────────────────────────────────────────────────────────────────
describe("POST /api/followup-reminder", () => {
  let app: express.Application;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildApp();
    sendReminderMock.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ── Happy path ──────────────────────────────────────────────────────────────
  it("returns 200 { success: true } for a valid payload", async () => {
    const res = await post(app, basePayload());

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(sendReminderMock).toHaveBeenCalledOnce();
  });

  // ── Validation ──────────────────────────────────────────────────────────────
  it("returns 400 when patientName is missing", async () => {
    const { patientName: _p, ...body } = basePayload() as Record<string, unknown>;
    const res = await post(app, body);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/patientName/i);
    expect(sendReminderMock).not.toHaveBeenCalled();
  });

  it("returns 400 when followUpItems is missing", async () => {
    const { followUpItems: _f, ...body } = basePayload() as Record<string, unknown>;
    const res = await post(app, body);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/followUpItems/i);
    expect(sendReminderMock).not.toHaveBeenCalled();
  });

  it("returns 400 when followUpItems is an empty array", async () => {
    const res = await post(app, basePayload({ followUpItems: [] }));

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/followUpItems/i);
    expect(sendReminderMock).not.toHaveBeenCalled();
  });

  // ── Email service failure — "not configured" must return 500, not 503 ───────
  it("returns 500 (not 503) when the email service is not configured", async () => {
    sendReminderMock.mockResolvedValue({
      success: false,
      error: "Email service not configured",
    });

    const res = await post(app, basePayload());

    expect(res.status).toBe(500);
    expect(res.status).not.toBe(503);
    expect(res.body.error).toMatch(/email service not configured/i);
  });

  it("returns 500 when the email service reports a generic failure", async () => {
    sendReminderMock.mockResolvedValue({
      success: false,
      error: "SMTP connection refused",
    });

    const res = await post(app, basePayload());

    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/SMTP connection refused/i);
  });

  // ── Payload forwarding ──────────────────────────────────────────────────────
  it("forwards session email, patientName, and followUpItems to sendFollowUpReminderEmail", async () => {
    const items = [{ specialist: "Nephrologist", reason: "Elevated creatinine" }];
    await post(app, basePayload({ followUpItems: items }));

    const [to, name, forwardedItems] = sendReminderMock.mock.calls[0];
    expect(to).toBe(PATIENT_EMAIL);
    expect(name).toBe(PATIENT_NAME);
    expect(forwardedItems).toEqual(items);
  });
});
