/**
 * POST /api/profiles — sex validation at the HTTP layer.
 *
 * Same silent-normalization pattern that PATCH /api/profiles/:id used to
 * have (fixed separately): an unrecognized `sex` value on profile creation
 * was silently normalized to null instead of being rejected, discarding the
 * caller's intent without telling them. The route now rejects anything
 * other than "male", "female", or omitted/null with a 400 before the value
 * ever reaches createPatientProfile/the database, while still accepting the
 * two valid values.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import type { PatientProfile } from "../../shared/schema.js";

const mockCreatePatientProfile = vi.fn<[any], Promise<PatientProfile>>();
const mockGetHealthReportById = vi.fn<[string], Promise<any>>().mockResolvedValue(null);
const mockAssignReportToProfile = vi.fn<[string, number], Promise<void>>().mockResolvedValue(undefined);
const mockGetProfilesByUserId = vi.fn<[number], Promise<PatientProfile[]>>().mockResolvedValue([]);
const mockGetHealthReportsByEmail = vi.fn<[string], Promise<any[]>>().mockResolvedValue([]);

vi.mock("../storage.js", () => ({
  createPatientProfile: (...args: any[]) => mockCreatePatientProfile(...args),
  getHealthReportById: (...args: any[]) => mockGetHealthReportById(...args),
  assignReportToProfile: (...args: any[]) => mockAssignReportToProfile(...args),
  getProfilesByUserId: (...args: any[]) => mockGetProfilesByUserId(...args),
  getHealthReportsByEmail: (...args: any[]) => mockGetHealthReportsByEmail(...args),
}));

// Import AFTER the mock declaration so routes.ts picks up the mocked storage.
import router from "../routes.js";

const USER_ID = 1;

function makeCreatedProfile(over: Partial<PatientProfile> = {}): PatientProfile {
  return {
    id: 42,
    user_id: USER_ID,
    display_name: "Jamie Lee",
    normalized_name: "jamie lee",
    approx_age: 10,
    sex: null,
    relationship: "family member",
    is_primary: false,
    mixed_warning_dismissed: false,
    created_at: new Date(),
    updated_at: new Date(),
    ...over,
  } as PatientProfile;
}

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res: any, next: any) => {
    req.session = { email: "patient@example.com", userId: USER_ID };
    next();
  });
  app.use("/api", router);
  return app;
}

function postProfile(app: express.Application, sex: unknown) {
  return request(app).post("/api/profiles").send({ displayName: "Jamie Lee", sex });
}

describe("POST /api/profiles — sex validation", () => {
  let app: express.Application;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreatePatientProfile.mockImplementation(async (data: any) => makeCreatedProfile({ sex: data.sex }));
    app = buildApp();
  });

  it("rejects an unrecognized sex value with 400 and never creates the profile", async () => {
    const res = await postProfile(app, "unknown");

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/sex/i);
    expect(mockCreatePatientProfile).not.toHaveBeenCalled();
  });

  it("rejects a typo/wrong-case value (e.g. 'Males') with 400", async () => {
    const res = await postProfile(app, "Males");

    expect(res.status).toBe(400);
    expect(mockCreatePatientProfile).not.toHaveBeenCalled();
  });

  it("rejects 'FEMALE' (wrong case) with 400 instead of silently nulling it", async () => {
    const res = await postProfile(app, "FEMALE");

    expect(res.status).toBe(400);
    expect(mockCreatePatientProfile).not.toHaveBeenCalled();
  });

  it("accepts exact lowercase 'male' and forwards it to createPatientProfile", async () => {
    const res = await postProfile(app, "male");

    expect(res.status).toBe(200);
    expect(mockCreatePatientProfile).toHaveBeenCalledWith(expect.objectContaining({ sex: "male" }));
  });

  it("accepts exact lowercase 'female' and forwards it to createPatientProfile", async () => {
    const res = await postProfile(app, "female");

    expect(res.status).toBe(200);
    expect(mockCreatePatientProfile).toHaveBeenCalledWith(expect.objectContaining({ sex: "female" }));
  });

  it("still allows an omitted sex to default to null", async () => {
    const res = await request(app).post("/api/profiles").send({ displayName: "Jamie Lee" });

    expect(res.status).toBe(200);
    expect(mockCreatePatientProfile).toHaveBeenCalledWith(expect.objectContaining({ sex: null }));
  });

  it("still allows an explicit null sex", async () => {
    const res = await postProfile(app, null);

    expect(res.status).toBe(200);
    expect(mockCreatePatientProfile).toHaveBeenCalledWith(expect.objectContaining({ sex: null }));
  });
});
