/**
 * Tests for POST /api/diet-chart/email
 *
 * Covers:
 *  - Valid payload → calls sendDietChartEmail and returns { success: true }
 *  - Missing reportId → 400
 *  - Missing email → 400
 *  - Invalid email format → 400
 *  - Diet chart not found in DB → 404
 *  - Email address mismatch with patient record → 403
 *  - sendDietChartEmail failure (e.g. no email service) → 500
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import request from "supertest";

// ── Mock storage before importing routes ─────────────────────────────────────
vi.mock("../storage.js", () => ({
  getDietChartByReportId: vi.fn(),
  getHealthReportById: vi.fn(),
  // Unused by this endpoint but imported by routes — stub them out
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
  getHealthReportByFileUrl: vi.fn(),
  getDietProgress: vi.fn(),
  saveDietProgress: vi.fn(),
  updateDietChartEmailRemindersByEmail: vi.fn(),
  getDietChartEmailRemindersByEmail: vi.fn(),
  updateLastCheckinSentAt: vi.fn(),
}));

// ── Mock email module ────────────────────────────────────────────────────────
vi.mock("../email.js", () => ({
  sendDietChartEmail: vi.fn(),
  sendFollowUpReminderEmail: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  sendWeeklyCheckinEmail: vi.fn(),
}));

// ── Import mocks after vi.mock declarations ──────────────────────────────────
import * as storage from "../storage.js";
import * as email from "../email.js";

const getDietChartMock = storage.getDietChartByReportId as ReturnType<typeof vi.fn>;
const getReportMock = storage.getHealthReportById as ReturnType<typeof vi.fn>;
const sendEmailMock = email.sendDietChartEmail as ReturnType<typeof vi.fn>;

// ── Build a minimal Express app that uses the real routes ────────────────────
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

// ── Shared test data ─────────────────────────────────────────────────────────
const REPORT_ID = "test-report-uuid-001";
const PATIENT_EMAIL = "patient@example.com";

const MOCK_CHART = {
  id: "chart-uuid-001",
  report_id: REPORT_ID,
  patient_name: "Test Patient",
  patient_email: PATIENT_EMAIL,
  chart_data: {
    targetedConditions: ["High Cholesterol (LDL: 180 mg/dL)"],
    overview: "A focused recovery diet to lower LDL cholesterol.",
    duration: "12 weeks",
    dailyCalories: "1800 kcal",
    waterIntake: "2.5 L/day",
    meals: {
      breakfast: {
        time: "8:00-9:00 AM",
        foods: ["Oatmeal with flaxseeds — soluble fibre binds bile acids"],
        notes: "Avoid adding sugar",
      },
      lunch: {
        time: "1:00-2:00 PM",
        foods: ["Brown rice with dal", "Steamed broccoli"],
        notes: null,
      },
    },
    foodBenefits: [
      {
        food: "Oatmeal",
        targetedCondition: "High LDL cholesterol",
        scienceBehind: "Beta-glucan reduces LDL by binding bile acids in the gut.",
        timelineToEffect: "4-6 weeks",
      },
    ],
    recoveryTimeline: {
      week1: "Reduced bloating, more energy.",
      weeks2to4: "LDL begins to drop measurably.",
      months2to3: "Lab tests should show 10-15% LDL reduction.",
      longTerm: "Sustained heart health with continued adherence.",
    },
    avoidFoods: ["Fried foods — trans fats spike LDL"],
    supplements: ["Omega-3 (1g/day) — reduces triglycerides"],
    specialNotes: ["Avoid skipping meals"],
  },
};

const MOCK_REPORT = {
  id: REPORT_ID,
  patient_name: "Test Patient",
  email: PATIENT_EMAIL,
  report_type: "Lipid Panel",
};

// Each test uses a unique IP so the in-memory rate-limit map never blocks it.
let ipCounter = 0;
function uniqueIp() {
  ipCounter += 1;
  return `10.0.${Math.floor(ipCounter / 256)}.${ipCounter % 256}`;
}

function post(app: express.Application, body: Record<string, unknown>) {
  return request(app)
    .post("/api/diet-chart/email")
    .set("x-forwarded-for", uniqueIp())
    .send(body);
}

// ── Tests ────────────────────────────────────────────────────────────────────
describe("POST /api/diet-chart/email", () => {
  let app: express.Application;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildApp();

    // Default happy-path stubs
    getDietChartMock.mockResolvedValue(MOCK_CHART);
    getReportMock.mockResolvedValue(MOCK_REPORT);
    sendEmailMock.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ── Happy path ─────────────────────────────────────────────────────────────
  it("returns 200 and success:true when a valid reportId is provided and session owns the chart", async () => {
    // Email comes from the injected session (PATIENT_EMAIL), not the request body
    const res = await post(app, { reportId: REPORT_ID });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });

    // Confirm the email was actually requested
    expect(sendEmailMock).toHaveBeenCalledOnce();
    const [to, name, html] = sendEmailMock.mock.calls[0];
    expect(to).toBe(PATIENT_EMAIL);
    expect(name).toBe("Test Patient");
    // HTML should contain the meal-plan headline and at least one food item
    expect(html).toContain("Daily Meal Plan");
    expect(html).toContain("Oatmeal with flaxseeds");
    // HTML should also contain the recovery-timeline section
    expect(html).toContain("Your Recovery Timeline");
    // And the avoid-foods section
    expect(html).toContain("Strictly Avoid");
  });

  // ── Missing fields ─────────────────────────────────────────────────────────
  it("returns 400 when reportId is missing", async () => {
    const res = await post(app, {});

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/reportId/i);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  // ── Diet chart not found ───────────────────────────────────────────────────
  it("returns 404 when no diet chart exists for the reportId", async () => {
    getDietChartMock.mockResolvedValue(null);

    const res = await post(app, { reportId: REPORT_ID });

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/diet chart not found/i);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  // ── Ownership check — session email must match the chart's patient ──────────
  it("returns 403 when the session email does not match the chart owner", async () => {
    // Build an app with a different session email (attacker)
    const attackerApp = await buildApp("attacker@evil.com");

    const res = await request(attackerApp)
      .post("/api/diet-chart/email")
      .set("x-forwarded-for", uniqueIp())
      .send({ reportId: REPORT_ID });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/access denied/i);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  // ── Email service failure ──────────────────────────────────────────────────
  it("returns 500 when the email service returns an error (e.g. no RESEND_API_KEY)", async () => {
    sendEmailMock.mockResolvedValue({ success: false, error: "Email service not configured" });

    const res = await post(app, { reportId: REPORT_ID });

    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/email service not configured/i);
  });

  // ── HTML content completeness ──────────────────────────────────────────────
  it("generates HTML that includes all major diet-chart sections", async () => {
    await post(app, { reportId: REPORT_ID });

    expect(sendEmailMock).toHaveBeenCalledOnce();
    const html: string = sendEmailMock.mock.calls[0][2];

    // Header / patient label
    expect(html).toContain("Test Patient");
    expect(html).toContain("Lipid Panel");

    // Targeted conditions badges
    expect(html).toContain("High Cholesterol");

    // Overview paragraph
    expect(html).toContain("lower LDL cholesterol");

    // Metric grid
    expect(html).toContain("1800 kcal");
    expect(html).toContain("12 weeks");
    expect(html).toContain("2.5 L/day");

    // Meal plan
    expect(html).toContain("Oatmeal with flaxseeds");
    expect(html).toContain("Brown rice with dal");

    // Food benefits
    expect(html).toContain("Beta-glucan reduces LDL");

    // Recovery timeline
    expect(html).toContain("Week 1");
    expect(html).toContain("Reduced bloating");

    // Avoid foods
    expect(html).toContain("Fried foods");

    // Supplements
    expect(html).toContain("Omega-3");

    // Special notes
    expect(html).toContain("skipping meals");

    // Disclaimer footer
    expect(html).toContain("Kritrima Buddhimatt");
    expect(html).toContain("Disclaimer");
  });
});
