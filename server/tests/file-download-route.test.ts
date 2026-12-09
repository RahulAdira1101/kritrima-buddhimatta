/**
 * End-to-end regression: patients can still open their report after uploaded
 * files are encrypted at rest.
 *
 * Proves the full path — POST /api/upload writes AES-256-GCM ciphertext to disk
 * (the persisted bytes are NOT the original plaintext), and GET /api/files/:name
 * returns the ORIGINAL bytes + correct content type to the authenticated owner,
 * while an unauthenticated visitor is rejected and a non-owner is denied.
 *
 * Only storage (DB ownership lookup) is mocked; fileCrypto runs for real, so a
 * regression in the encrypt/decrypt round-trip or the auth guard fails here.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";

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
  linkReportsToUser: vi.fn(),
  consumePasswordResetToken: vi.fn(),
  updateLastCheckinSentAt: vi.fn(),
  getCachedAnalysis: vi.fn(),
  putCachedAnalysis: vi.fn(),
}));

import * as storage from "../storage.js";

const getReportByFileUrl = storage.getHealthReportByFileUrl as ReturnType<typeof vi.fn>;

const OWNER_EMAIL = "patient@example.com";
const OTHER_EMAIL = "intruder@example.com";

/**
 * Build an app whose injected session mirrors a signed-in patient, a different
 * patient, or an unauthenticated visitor (no session email at all).
 */
async function buildApp(sessionEmail?: string) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res: any, next: any) => {
    req.session = sessionEmail ? { email: sessionEmail } : {};
    next();
  });
  const { default: router } = await import("../routes.js");
  app.use("/api", router);
  return app;
}

/** Collect a binary response body (supertest doesn't parse pdf/octet-stream). */
function binaryParser(res: any, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
}

const uploadsDir = path.join(process.cwd(), "uploads");
const uploadedFiles: string[] = [];

// A tiny but valid-looking PDF payload with a recognisable plaintext marker.
const ORIGINAL = Buffer.from("%PDF-1.4\nCONFIDENTIAL: Asha Patel Hb 8.2 g/dL\n%%EOF", "utf8");

async function uploadFixture(app: express.Application) {
  const res = await request(app)
    .post("/api/upload")
    .attach("file", ORIGINAL, { filename: "report.pdf", contentType: "application/pdf" });
  expect(res.status).toBe(200);
  expect(res.body.success).toBe(true);
  uploadedFiles.push(res.body.filePath);
  return res.body as { fileUrl: string; filePath: string; fileName: string };
}

describe("GET /api/files/:filename after encryption at rest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    for (const name of uploadedFiles.splice(0)) {
      fs.rmSync(path.join(uploadsDir, name), { force: true });
    }
    vi.clearAllMocks();
  });

  it("persists ciphertext on disk, not the original plaintext", async () => {
    const app = await buildApp(OWNER_EMAIL);
    const { filePath } = await uploadFixture(app);

    const stored = fs.readFileSync(path.join(uploadsDir, filePath));
    expect(stored.equals(ORIGINAL)).toBe(false);
    expect(stored.includes(ORIGINAL)).toBe(false);
    // Envelope magic marks it as an encrypted upload.
    expect(stored.subarray(0, 4).toString()).toBe("KTH1");
  });

  it("returns the original bytes and content type to the authenticated owner", async () => {
    const app = await buildApp(OWNER_EMAIL);
    const { fileUrl, filePath } = await uploadFixture(app);
    getReportByFileUrl.mockResolvedValue({ email: OWNER_EMAIL, file_type: "pdf" });

    const res = await request(app)
      .get(`/api/files/${filePath}`)
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/pdf/);
    expect(Buffer.from(res.body).equals(ORIGINAL)).toBe(true);
    expect(getReportByFileUrl).toHaveBeenCalledWith(fileUrl);
  });

  it("rejects an unauthenticated visitor with 401", async () => {
    const ownerApp = await buildApp(OWNER_EMAIL);
    const { filePath } = await uploadFixture(ownerApp);

    const anonApp = await buildApp(undefined);
    const res = await request(anonApp).get(`/api/files/${filePath}`);

    expect(res.status).toBe(401);
    // The DB is never even consulted for an unauthenticated request.
    expect(getReportByFileUrl).not.toHaveBeenCalled();
  });

  it("denies a signed-in non-owner with 403 (no plaintext leaked)", async () => {
    const ownerApp = await buildApp(OWNER_EMAIL);
    const { filePath } = await uploadFixture(ownerApp);
    getReportByFileUrl.mockResolvedValue({ email: OWNER_EMAIL, file_type: "pdf" });

    const intruderApp = await buildApp(OTHER_EMAIL);
    const res = await request(intruderApp)
      .get(`/api/files/${filePath}`)
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(403);
    const body = Buffer.from(res.body || []);
    expect(body.includes(ORIGINAL)).toBe(false);
  });
});
