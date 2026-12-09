/**
 * PATCH /api/profiles/:id — sex validation at the HTTP layer.
 *
 * Previously, an unrecognized `sex` value (typo, wrong case, arbitrary
 * string) was silently normalized to null instead of being rejected —
 * discarding the caller's intent without telling them. The route now
 * rejects anything other than "male", "female", or null with a 400 before
 * the value ever reaches updatePatientProfile/the database, while still
 * accepting the two valid values (and explicit null, to support clearing
 * the field).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import type { PatientProfile } from "../../shared/schema.js";

const mockGetOwnedProfile = vi.fn<[number, number], Promise<PatientProfile | null>>();
const mockUpdatePatientProfile = vi.fn<[number, any], Promise<void>>().mockResolvedValue(undefined);
// Needed by GET /api/profiles (via ensureUserHasProfile) for the round-trip test.
const mockGetProfilesByUserId = vi.fn<[number], Promise<PatientProfile[]>>();
const mockGetUnassignedReportsByUserId = vi.fn<[number], Promise<any[]>>().mockResolvedValue([]);
const mockGetHealthReportsByEmail = vi.fn<[string], Promise<any[]>>().mockResolvedValue([]);

vi.mock("../storage.js", () => ({
  getOwnedProfile: (...args: any[]) => mockGetOwnedProfile(...args),
  updatePatientProfile: (...args: any[]) => mockUpdatePatientProfile(...args),
  getProfilesByUserId: (...args: any[]) => mockGetProfilesByUserId(...args),
  getUnassignedReportsByUserId: (...args: any[]) => mockGetUnassignedReportsByUserId(...args),
  getHealthReportsByEmail: (...args: any[]) => mockGetHealthReportsByEmail(...args),
}));

// Import AFTER the mock declaration so routes.ts picks up the mocked storage.
import router from "../routes.js";

const USER_ID = 1;
const PROFILE_ID = 7;

function makeProfile(over: Partial<PatientProfile> = {}): PatientProfile {
  return {
    id: PROFILE_ID,
    user_id: USER_ID,
    display_name: "Jordan Smith",
    normalized_name: "jordan smith",
    approx_age: 40,
    sex: null,
    relationship: "self",
    is_primary: true,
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

function patchSex(app: express.Application, sex: unknown) {
  return request(app).patch(`/api/profiles/${PROFILE_ID}`).send({ sex });
}

describe("PATCH /api/profiles/:id — sex validation", () => {
  let app: express.Application;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOwnedProfile.mockResolvedValue(makeProfile());
    app = buildApp();
  });

  it("rejects an unrecognized sex value with 400 and never writes it", async () => {
    const res = await patchSex(app, "unknown");

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/sex/i);
    expect(mockUpdatePatientProfile).not.toHaveBeenCalled();
  });

  it("rejects a typo/wrong-case value (e.g. 'Males') with 400", async () => {
    const res = await patchSex(app, "Males");

    expect(res.status).toBe(400);
    expect(mockUpdatePatientProfile).not.toHaveBeenCalled();
  });

  it("rejects 'FEMALE' (wrong case) with 400 instead of silently nulling it", async () => {
    const res = await patchSex(app, "FEMALE");

    expect(res.status).toBe(400);
    expect(mockUpdatePatientProfile).not.toHaveBeenCalled();
  });

  it("accepts exact lowercase 'male' and forwards it to updatePatientProfile", async () => {
    const res = await patchSex(app, "male");

    expect(res.status).toBe(200);
    expect(mockUpdatePatientProfile).toHaveBeenCalledWith(PROFILE_ID, expect.objectContaining({ sex: "male" }));
  });

  it("accepts exact lowercase 'female' and forwards it to updatePatientProfile", async () => {
    const res = await patchSex(app, "female");

    expect(res.status).toBe(200);
    expect(mockUpdatePatientProfile).toHaveBeenCalledWith(PROFILE_ID, expect.objectContaining({ sex: "female" }));
  });

  it("still allows explicit null to clear a previously-set sex", async () => {
    const res = await patchSex(app, null);

    expect(res.status).toBe(200);
    expect(mockUpdatePatientProfile).toHaveBeenCalledWith(PROFILE_ID, expect.objectContaining({ sex: null }));
  });

  it("a subsequent GET /api/profiles reflects the accepted 'male' value (round trip)", async () => {
    const res = await patchSex(app, "male");
    expect(res.status).toBe(200);

    // Simulate the profile store now reflecting the persisted value.
    mockGetProfilesByUserId.mockResolvedValue([makeProfile({ sex: "male" })]);

    const getRes = await request(app).get("/api/profiles");
    expect(getRes.status).toBe(200);
    expect(getRes.body.profiles.find((p: any) => p.id === PROFILE_ID)?.sex).toBe("male");
  });

  it("a subsequent GET /api/profiles reflects the accepted 'female' value (round trip)", async () => {
    const res = await patchSex(app, "female");
    expect(res.status).toBe(200);

    mockGetProfilesByUserId.mockResolvedValue([makeProfile({ sex: "female" })]);

    const getRes = await request(app).get("/api/profiles");
    expect(getRes.status).toBe(200);
    expect(getRes.body.profiles.find((p: any) => p.id === PROFILE_ID)?.sex).toBe("female");
  });
});
