/**
 * Tests for POST /api/weekly-checkin — route behaviour
 *
 * Covers:
 *  - Missing required fields → 400
 *  - Email service failure → 500
 *  - Happy path → 200 { success: true }
 *  - Correct payload forwarded to sendWeeklyCheckinEmail
 *  - Default values applied for optional fields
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

const sendCheckinMock = email.sendWeeklyCheckinEmail as ReturnType<typeof vi.fn>;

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
    email: PATIENT_EMAIL,
    patientName: PATIENT_NAME,
    completedCount: 0,
    totalMilestones: 4,
    nextMilestone: { label: "Week 1", sublabel: "First steps & initial adjustment", icon: "🌱" },
    startDate: "2025-01-01",
    daysSinceStart: 30,
    completedMilestones: [],
    ...overrides,
  };
}

// Each test uses a unique source IP so the rate-limiter never blocks.
let ipCounter = 0;
function uniqueIp() {
  ipCounter += 1;
  return `10.2.${Math.floor(ipCounter / 256)}.${ipCounter % 256}`;
}

function post(app: express.Application, body: Record<string, unknown>) {
  return request(app)
    .post("/api/weekly-checkin")
    .set("x-forwarded-for", uniqueIp())
    .send(body);
}

// ── Tests ─────────────────────────────────────────────────────────────────────
describe("POST /api/weekly-checkin", () => {
  let app: express.Application;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildApp();
    sendCheckinMock.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ── Happy path ──────────────────────────────────────────────────────────────
  it("returns 200 { success: true } for a valid payload", async () => {
    const res = await post(app, basePayload());

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(sendCheckinMock).toHaveBeenCalledOnce();
  });

  // ── Validation ──────────────────────────────────────────────────────────────
  it("returns 400 when patientName is missing (email now comes from session)", async () => {
    const { patientName: _p, ...body } = basePayload() as Record<string, unknown>;
    const res = await post(app, body);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/patientName/i);
    expect(sendCheckinMock).not.toHaveBeenCalled();
  });

  // ── Email service failure ───────────────────────────────────────────────────
  it("returns 503 when the email service is not configured (RESEND_API_KEY absent)", async () => {
    sendCheckinMock.mockResolvedValue({ success: false, error: "Email service not configured" });

    const res = await post(app, basePayload());

    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/email service not configured/i);
  });

  it("includes EMAIL_SERVICE_UNAVAILABLE code so the UI can show a friendly message", async () => {
    sendCheckinMock.mockResolvedValue({ success: false, error: "Email service not configured" });

    const res = await post(app, basePayload());

    expect(res.status).toBe(503);
    expect(res.body.code).toBe("EMAIL_SERVICE_UNAVAILABLE");
  });

  it("does not include EMAIL_SERVICE_UNAVAILABLE code for other email failures", async () => {
    sendCheckinMock.mockResolvedValue({ success: false, error: "SMTP connection refused" });

    const res = await post(app, basePayload());

    expect(res.status).toBe(500);
    expect(res.body.code).toBeUndefined();
  });

  // ── Payload forwarding ──────────────────────────────────────────────────────
  it("forwards session email and patientName to sendWeeklyCheckinEmail", async () => {
    await post(app, basePayload());

    const [to, name] = sendCheckinMock.mock.calls[0];
    // Email comes from the injected session, not the request body
    expect(to).toBe(PATIENT_EMAIL);
    expect(name).toBe(PATIENT_NAME);
  });

  it("forwards completedCount, totalMilestones, and nextMilestone", async () => {
    const next = { label: "Weeks 2–4", sublabel: "Building healthy daily habits", icon: "📈" };
    await post(app, basePayload({ completedCount: 1, totalMilestones: 4, nextMilestone: next }));

    const [, , opts] = sendCheckinMock.mock.calls[0];
    expect(opts.completedCount).toBe(1);
    expect(opts.totalMilestones).toBe(4);
    expect(opts.nextMilestone).toEqual(next);
  });

  it("forwards startDate and daysSinceStart", async () => {
    await post(app, basePayload({ startDate: "2025-03-01", daysSinceStart: 60 }));

    const [, , opts] = sendCheckinMock.mock.calls[0];
    expect(opts.startDate).toBe("2025-03-01");
    expect(opts.daysSinceStart).toBe(60);
  });

  it("forwards the completedMilestones array", async () => {
    const done = [
      { label: "Week 1", icon: "🌱", completedAt: "2025-01-07", note: "Great start!" },
    ];
    await post(app, basePayload({
      completedCount: 1,
      completedMilestones: done,
      nextMilestone: { label: "Weeks 2–4", sublabel: "Building healthy daily habits", icon: "📈" },
    }));

    const [, , opts] = sendCheckinMock.mock.calls[0];
    expect(opts.completedMilestones).toEqual(done);
  });

  it("forwards null nextMilestone when all milestones are complete", async () => {
    await post(app, basePayload({ completedCount: 4, nextMilestone: null }));

    const [, , opts] = sendCheckinMock.mock.calls[0];
    expect(opts.nextMilestone).toBeNull();
  });

  // ── Default values ──────────────────────────────────────────────────────────
  it("applies safe defaults when optional fields are omitted", async () => {
    const res = await post(app, { email: PATIENT_EMAIL, patientName: PATIENT_NAME });

    expect(res.status).toBe(200);
    const [, , opts] = sendCheckinMock.mock.calls[0];
    expect(opts.completedCount).toBe(0);
    expect(opts.totalMilestones).toBe(4);
    expect(opts.nextMilestone).toBeNull();
    expect(opts.completedMilestones).toEqual([]);
    expect(opts.daysSinceStart).toBe(0);
    expect(typeof opts.startDate).toBe("string");
    expect(opts.startDate.length).toBeGreaterThan(0);
  });
});
