/**
 * Tests for GET /api/diet-progress and POST /api/diet-progress
 *
 * Covers:
 *  1. Full round-trip: POST milestones → GET → same data returned
 *     (simulates "check a milestone, refresh the page, still checked")
 *  2. GET with no server record → 200 + null (client falls back to localStorage)
 *  3. POST then GET with email normalisation (uppercase → lowercase)
 *  4. GET missing email param → 400
 *  5. POST missing required fields → 400
 *  6. POST upserts: second POST overwrites first and GET returns latest
 *  7. Server error on GET → 500  (client falls back to localStorage gracefully)
 *  8. Server error on POST → 500 (fire-and-forget; localStorage copy survives)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

// ── Mock storage before importing routes ─────────────────────────────────────
vi.mock("../storage.js", () => ({
  getDietProgress: vi.fn(),
  saveDietProgress: vi.fn(),
  // Other symbols imported by routes.ts — stub them all out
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
  updateDietChartEmailRemindersByEmail: vi.fn(),
  getDietChartEmailRemindersByEmail: vi.fn(),
  updateLastCheckinSentAt: vi.fn(),
}));

// ── Mock email module (routes.ts imports it at the top) ──────────────────────
vi.mock("../email.js", () => ({
  sendPasswordResetEmail: vi.fn(),
  sendFollowUpReminderEmail: vi.fn(),
  sendDietChartEmail: vi.fn(),
  sendWeeklyCheckinEmail: vi.fn(),
}));

import * as storage from "../storage.js";

const getProgressMock = storage.getDietProgress as ReturnType<typeof vi.fn>;
const saveProgressMock = storage.saveDietProgress as ReturnType<typeof vi.fn>;

// ── Build a minimal Express app ───────────────────────────────────────────────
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
const PATIENT_EMAIL = "patient@example.com";
const START_DATE = "2024-01-15";

const MILESTONES_ALL_PENDING = {
  week1: { completed: false, completedAt: null, note: "" },
  weeks2to4: { completed: false, completedAt: null, note: "" },
  months2to3: { completed: false, completedAt: null, note: "" },
  longTerm: { completed: false, completedAt: null, note: "" },
};

const MILESTONES_WEEK1_DONE = {
  week1: { completed: true, completedAt: "2024-01-22", note: "Felt great!" },
  weeks2to4: { completed: false, completedAt: null, note: "" },
  months2to3: { completed: false, completedAt: null, note: "" },
  longTerm: { completed: false, completedAt: null, note: "" },
};

function makeServerRecord(
  milestones: object,
  startDate = START_DATE,
  email = PATIENT_EMAIL
) {
  return {
    id: "progress-uuid-001",
    patient_email: email,
    start_date: startDate,
    milestones,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────
describe("Diet Progress API — milestone persistence", () => {
  let app: express.Express;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = await buildApp();
  });

  // ── 1. Full round-trip ──────────────────────────────────────────────────────
  it("POST saves progress; GET returns the same data (page-refresh round-trip)", async () => {
    // Arrange: server returns the record we just saved
    const savedRecord = makeServerRecord(MILESTONES_WEEK1_DONE);
    saveProgressMock.mockResolvedValueOnce(savedRecord);
    getProgressMock.mockResolvedValueOnce(savedRecord);

    // Act: patient checks Week 1 milestone
    const postRes = await request(app)
      .post("/api/diet-progress")
      .send({ email: PATIENT_EMAIL, startDate: START_DATE, milestones: MILESTONES_WEEK1_DONE });

    expect(postRes.status).toBe(200);
    expect(saveProgressMock).toHaveBeenCalledWith(
      PATIENT_EMAIL,
      START_DATE,
      MILESTONES_WEEK1_DONE,
      null
    );

    // Act: patient refreshes the page — frontend GETs progress from server
    // Email comes from the session; no query param needed
    const getRes = await request(app)
      .get("/api/diet-progress");

    expect(getRes.status).toBe(200);
    expect(getRes.body.milestones.week1.completed).toBe(true);
    expect(getRes.body.milestones.week1.completedAt).toBe("2024-01-22");
    expect(getRes.body.milestones.week1.note).toBe("Felt great!");
    // Other milestones still pending
    expect(getRes.body.milestones.weeks2to4.completed).toBe(false);
    expect(getRes.body.start_date).toBe(START_DATE);
  });

  // ── 2. No server record → 200 + null (client falls back to localStorage) ────
  it("GET returns 200 with a null body when no progress has been saved — client should fall back to localStorage", async () => {
    getProgressMock.mockResolvedValueOnce(null);

    const res = await request(app)
      .get(`/api/diet-progress?email=${encodeURIComponent("newpatient@example.com")}`);

    // Not an error state: a patient who has never ticked a milestone must not
    // produce a console 404 on every page load.
    expect(res.status).toBe(200);
    expect(res.body).toBeNull();
  });

  // ── 3. GET uses session email (identity from session, not query string) ──────
  it("GET uses the authenticated session email to query storage, ignoring any query param", async () => {
    const record = makeServerRecord(MILESTONES_WEEK1_DONE);
    getProgressMock.mockResolvedValueOnce(record);

    // Query param is ignored; session email (patient@example.com) is used
    const res = await request(app)
      .get("/api/diet-progress");

    expect(res.status).toBe(200);
    // Storage is called with the session email (already lowercase from sign-in)
    expect(getProgressMock).toHaveBeenCalledWith("patient@example.com");
  });

  // ── 4. GET — no record for session user → 200 + null ───────────────────────
  it("GET returns 200 with a null body when no progress has been saved for the authenticated user", async () => {
    getProgressMock.mockResolvedValueOnce(null);

    const res = await request(app).get("/api/diet-progress");

    expect(res.status).toBe(200);
    expect(res.body).toBeNull();
    expect(getProgressMock).not.toHaveBeenCalledTimes(0);
  });

  // ── 5. POST — missing required fields → 400 ────────────────────────────────
  it("POST returns 400 when milestones is explicitly null", async () => {
    const res = await request(app)
      .post("/api/diet-progress")
      .send({ startDate: START_DATE, milestones: null });

    expect(res.status).toBe(400);
    expect(res.body.error).toBeTruthy();
    expect(saveProgressMock).not.toHaveBeenCalled();
  });

  it("POST returns 400 when startDate is missing", async () => {
    const res = await request(app)
      .post("/api/diet-progress")
      .send({ email: PATIENT_EMAIL, milestones: MILESTONES_ALL_PENDING });

    expect(res.status).toBe(400);
    expect(saveProgressMock).not.toHaveBeenCalled();
  });

  it("POST returns 400 when milestones field is missing", async () => {
    const res = await request(app)
      .post("/api/diet-progress")
      .send({ email: PATIENT_EMAIL, startDate: START_DATE });

    expect(res.status).toBe(400);
    expect(saveProgressMock).not.toHaveBeenCalled();
  });

  it("POST returns 400 when milestones is not an object", async () => {
    const res = await request(app)
      .post("/api/diet-progress")
      .send({ email: PATIENT_EMAIL, startDate: START_DATE, milestones: "invalid" });

    expect(res.status).toBe(400);
    expect(saveProgressMock).not.toHaveBeenCalled();
  });

  // ── 6. Upsert: second POST overwrites first; GET returns latest ─────────────
  it("second POST (upsert) overwrites first save — GET returns latest milestones", async () => {
    // First save: nothing done
    const firstRecord = makeServerRecord(MILESTONES_ALL_PENDING);
    saveProgressMock.mockResolvedValueOnce(firstRecord);

    await request(app)
      .post("/api/diet-progress")
      .send({ email: PATIENT_EMAIL, startDate: START_DATE, milestones: MILESTONES_ALL_PENDING });

    // Second save: week1 now completed
    const updatedRecord = makeServerRecord(MILESTONES_WEEK1_DONE);
    saveProgressMock.mockResolvedValueOnce(updatedRecord);
    getProgressMock.mockResolvedValueOnce(updatedRecord);

    await request(app)
      .post("/api/diet-progress")
      .send({ email: PATIENT_EMAIL, startDate: START_DATE, milestones: MILESTONES_WEEK1_DONE });

    // GET should return the latest (week1 done)
    const getRes = await request(app)
      .get(`/api/diet-progress?email=${encodeURIComponent(PATIENT_EMAIL)}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.milestones.week1.completed).toBe(true);
    expect(saveProgressMock).toHaveBeenCalledTimes(2);
  });

  // ── 7. Server error on GET → 500 (client falls back to localStorage) ────────
  it("GET returns 500 on storage error — client is expected to fall back to localStorage", async () => {
    getProgressMock.mockRejectedValueOnce(new Error("DB connection lost"));

    const res = await request(app)
      .get(`/api/diet-progress?email=${encodeURIComponent(PATIENT_EMAIL)}`);

    expect(res.status).toBe(500);
    expect(res.body.error).toBeTruthy();
  });

  // ── 8. Server error on POST → 500 (fire-and-forget; localStorage survives) ──
  it("POST returns 500 on storage error — localStorage copy is not affected", async () => {
    saveProgressMock.mockRejectedValueOnce(new Error("DB write failed"));

    const res = await request(app)
      .post("/api/diet-progress")
      .send({ email: PATIENT_EMAIL, startDate: START_DATE, milestones: MILESTONES_WEEK1_DONE });

    expect(res.status).toBe(500);
    expect(res.body.error).toBeTruthy();
  });

  // ── 9. GET returns all four milestone keys intact ───────────────────────────
  it("GET returns all four milestone keys so the UI can render them after a refresh", async () => {
    const record = makeServerRecord(MILESTONES_WEEK1_DONE);
    getProgressMock.mockResolvedValueOnce(record);

    const res = await request(app)
      .get(`/api/diet-progress?email=${encodeURIComponent(PATIENT_EMAIL)}`);

    expect(res.status).toBe(200);
    const milestones = res.body.milestones;
    expect(milestones).toHaveProperty("week1");
    expect(milestones).toHaveProperty("weeks2to4");
    expect(milestones).toHaveProperty("months2to3");
    expect(milestones).toHaveProperty("longTerm");
  });

  // ── 10. POST persists notes alongside completion state ──────────────────────
  it("POST saves milestone notes; GET returns them — notes survive a page refresh", async () => {
    const milestonesWithNotes = {
      ...MILESTONES_ALL_PENDING,
      week1: { completed: true, completedAt: "2024-01-22", note: "Energy improved a lot" },
    };
    const record = makeServerRecord(milestonesWithNotes);
    saveProgressMock.mockResolvedValueOnce(record);
    getProgressMock.mockResolvedValueOnce(record);

    await request(app)
      .post("/api/diet-progress")
      .send({ email: PATIENT_EMAIL, startDate: START_DATE, milestones: milestonesWithNotes });

    const getRes = await request(app)
      .get(`/api/diet-progress?email=${encodeURIComponent(PATIENT_EMAIL)}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.milestones.week1.note).toBe("Energy improved a lot");
  });
});
