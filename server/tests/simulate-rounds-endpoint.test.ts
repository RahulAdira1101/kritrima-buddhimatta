/**
 * HTTP contract test for POST /api/simulate/rounds.
 *
 * Task #127 unit-tested each link in the round-count chain in isolation
 * (env parsing, UI adoption, stop-at-N, masthead/tooltip text) but never
 * drove the actual endpoint. This locks the contract that the response body
 * always carries a positive `totalRounds` — both on the happy path (model
 * returns a valid batch) and on the degraded/fallback path (model call
 * fails every attempt) — so a regression here can't silently make the UI
 * fall back to the 12-round default.
 *
 * SIM_TOTAL_ROUNDS is set before importing routes.ts, since the module
 * resolves it once at import time into the SIM_TOTAL_ROUNDS constant.
 */
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import express from "express";
import request from "supertest";

process.env.SIM_TOTAL_ROUNDS = "8";

// ── Mock storage.js so no real DB connection is attempted ───────────────────
vi.mock("../storage.js", () => ({
  saveHealthReport: vi.fn(),
  saveReportFindings: vi.fn(),
  getHealthReports: vi.fn(),
  getHealthReportsByEmail: vi.fn(),
  getHealthReportById: vi.fn(),
  deleteHealthReport: vi.fn(),
  createAppointment: vi.fn(),
  getAppointments: vi.fn(),
  updateAppointmentStatus: vi.fn(),
  emailExists: vi.fn(),
  createPasswordResetToken: vi.fn(),
  getPasswordResetToken: vi.fn(),
  markTokenUsed: vi.fn(),
  saveDietChart: vi.fn(),
  getDietChartByReportId: vi.fn(),
  getDietProgress: vi.fn(),
  saveDietProgress: vi.fn(),
  updateDietChartEmailRemindersByEmail: vi.fn(),
  getDietChartEmailRemindersByEmail: vi.fn(),
  getAppointmentById: vi.fn(),
  getHealthReportByFileUrl: vi.fn(),
  linkReportsToUser: vi.fn(),
  consumePasswordResetToken: vi.fn(),
  getSimulationRunForOwner: vi.fn(),
  getSimulationRunsByUserId: vi.fn(),
  upsertSimulationRun: vi.fn(),
  createPatientProfile: vi.fn(),
  getProfilesByUserId: vi.fn(),
  getOwnedProfile: vi.fn(),
  dismissMixedWarning: vi.fn(),
  updatePatientProfile: vi.fn(),
  getHealthReportsByEmailAndProfile: vi.fn(),
  getUnassignedReportsByUserId: vi.fn(),
  assignReportToProfile: vi.fn(),
  getCachedAnalysis: vi.fn(),
  putCachedAnalysis: vi.fn(),
}));

vi.mock("../auth.js", () => ({
  createUser: vi.fn(),
  findUserByEmail: vi.fn(),
  normaliseEmail: vi.fn((e: string) => e.toLowerCase()),
  setUserPassword: vi.fn(),
  verifyPassword: vi.fn(),
}));

vi.mock("../email.js", () => ({
  sendPasswordResetEmail: vi.fn(),
  sendFollowUpReminderEmail: vi.fn(),
  sendDietChartEmail: vi.fn(),
  sendWeeklyCheckinEmail: vi.fn(),
}));

vi.mock("../analyze.js", () => ({
  analyzeMedicalReport: vi.fn(),
}));

vi.mock("../queue/analysisQueue.js", () => ({
  processReportAnalysis: vi.fn(),
}));

vi.mock("../findings/jargonGaps.js", () => ({
  getTopJargonGaps: vi.fn(() => []),
  getJargonGapTotal: vi.fn(() => 0),
}));

vi.mock("../findings/glossary.js", () => ({
  GLOSSARY: {},
}));

// ── Mock the AI gateway that generateRoundsSafe calls through ───────────────
// This is the actual "no live tokens spent" boundary: routes.ts -> generateRoundsSafe
// -> callGroq. Controlling callGroq lets us exercise both the happy path and
// the degraded/fallback path (every attempt fails) through the real route
// and the real generateRoundsSafe retry/fallback logic.
const callGroqMock = vi.fn();
vi.mock("../ai/model.js", () => ({
  callGroq: (...args: any[]) => callGroqMock(...args),
}));

// Import the router AFTER all mocks are registered.
const { default: routes } = await import("../routes.js");

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use("/api", routes);
  return app;
}

const validGroqResponse = () =>
  JSON.stringify({
    channels: [
      { name: "Primary Site", description: "d", oxygen: 50, pH: 7, density: "High", colorHint: "red" },
      { name: "Bloodstream", description: "d", oxygen: 90, pH: 7.4, density: "Low", colorHint: "blue" },
      { name: "Lymph Node", description: "d", oxygen: 60, pH: 7.2, density: "Medium", colorHint: "green" },
    ],
    initial_population: { healthy: 150, diseased: 50, immune: 60, mutating: 10 },
    rounds: [
      {
        roundNum: 1,
        channel_messages: { "Primary Site": [], Bloodstream: [], "Lymph Node": [] },
        delta: { healthy: -1, diseased: 1, immune: 0, mutating: 0 },
        keyEvent: null,
      },
    ],
  });

afterEach(() => {
  callGroqMock.mockReset();
});

describe("POST /api/simulate/rounds — totalRounds contract", () => {
  it("returns the configured totalRounds on the happy path (model succeeds)", async () => {
    callGroqMock.mockResolvedValue(validGroqResponse());

    const res = await request(makeApp())
      .post("/api/simulate/rounds")
      .send({ disease_focus: "Type 2 Diabetes", round_start: 1, batch_size: 1 });

    expect(res.status).toBe(200);
    expect(res.body.totalRounds).toBe(8);
    expect(typeof res.body.totalRounds).toBe("number");
    expect(res.body.totalRounds).toBeGreaterThan(0);
  });

  it("still returns the configured totalRounds on the degraded/fallback path (model fails every attempt)", async () => {
    callGroqMock.mockRejectedValue(new Error("model_not_found"));

    const res = await request(makeApp())
      .post("/api/simulate/rounds")
      .send({ disease_focus: "Type 2 Diabetes", round_start: 1, batch_size: 1 });

    expect(res.status).toBe(200);
    // Confirms the run was actually degraded, not silently succeeding some other way.
    expect(res.body.degraded_rounds).toEqual(expect.arrayContaining([1]));
    expect(res.body.totalRounds).toBe(8);
    expect(typeof res.body.totalRounds).toBe("number");
    expect(res.body.totalRounds).toBeGreaterThan(0);
  });
});
