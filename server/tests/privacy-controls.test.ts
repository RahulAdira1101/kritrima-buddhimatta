import express from "express";
import session from "express-session";
import request from "supertest";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
// Direct API checks must never send synthetic input to a paid AI provider.
vi.mock("../analyze.js", () => ({ analyzeMedicalReport: vi.fn(async () => { throw new Error("AI forbidden in privacy tests"); }) }));
vi.mock("../ai/model.js", async importOriginal => ({
  ...await importOriginal<typeof import("../ai/model.js")>(),
  callGroq: vi.fn(async () => { throw new Error("AI forbidden in privacy tests"); }),
}));
import realHealthRouter from "../routes.js";
import { callGroq } from "../ai/model.js";
import { analyzeMedicalReport } from "../analyze.js";
import { pool } from "../db.js";
import { privacyRouter } from "../privacy/router.js";
import { processingGate } from "../privacy/consent.js";
import { protectApi, securityHeaders } from "../privacy/security.js";
import { temporaryRetention } from "../privacy/retention.js";
import { decryptText } from "../fieldCrypto.js";

const app = express();
// Independent fictional clients must not share the same loopback rate-limit
// bucket. Production rate limits remain enabled and unchanged.
app.set("trust proxy", "loopback");
app.use(securityHeaders, express.json());
app.use(session({ secret: "synthetic-privacy-integration-test-only", resave: false, saveUninitialized: false }));
app.use("/api", protectApi);
app.use("/api/privacy", privacyRouter);
app.use("/api", processingGate);
let calls = 0;
let wait: Promise<void> | undefined;
app.post("/api/analyze", async (_req, res) => { calls++; if (wait) await wait; res.json({ ok: true }); });
app.post("/api/upload", (_req, res) => res.json({ ok: true }));
app.use("/api", realHealthRouter);

const fixtures: number[] = [];
const files: string[] = [];
const password = "Synthetic-Privacy-Test-275!";
let client = 0;
async function account() {
  const agent = request.agent(app).set("X-Forwarded-For", `198.18.0.${++client}`);
  const email = `privacy-test-${crypto.randomUUID()}@example.invalid`;
  expect((await agent.post("/api/privacy/session").send({ email, password, register: true, adult: true })).status).toBe(200);
  const r = await pool.query("SELECT id FROM users WHERE email=$1", [email]);
  fixtures.push(r.rows[0].id);
  return { agent, email, id: r.rows[0].id as number };
}
const grant = async (agent: ReturnType<typeof request.agent>, extra = {}) => {
  const response = await agent.post("/api/privacy/consent").send({ version: "2026-10-17", processing: true, adult: true, authority: true, subject: "adult_self", ...extra });
  if (Object.keys(extra).length === 0) expect(response.status).toBe(200);
  return response;
};

afterEach(async () => {
  wait = undefined;
  for (const id of fixtures.splice(0)) {
    for (const table of ["ai_analysis_cache", "translation_cache", "translation_tasks"]) {
      await pool.query(`DELETE FROM ${table} WHERE processing_consent_id IN (SELECT id FROM privacy_consents WHERE user_id=$1)`, [id]);
    }
    await pool.query("DELETE FROM health_reports WHERE user_id=$1", [id]);
    await pool.query("DELETE FROM patient_profiles WHERE user_id=$1", [id]);
    await pool.query("DELETE FROM users WHERE id=$1", [id]);
  }
  for (const filename of files.splice(0)) await fs.unlink(path.join("uploads", filename)).catch(() => undefined);
});
afterAll(async () => { await pool.end(); });

describe("privacy controls with isolated synthetic development records", () => {
  it("rejects upload/AI before consent, stale versions and unchecked authority", async () => {
    const agent = request.agent(app);
    const before = calls;
    expect((await agent.post("/api/analyze").send({ extractedText: "Synthetic adult report" })).status).toBe(428);
    expect((await agent.post("/api/upload").attach("file", Buffer.from("synthetic"), "test.pdf")).status).toBe(428);
    expect((await grant(agent, { version: "old" })).status).toBe(400);
    expect((await grant(agent, { authority: false })).status).toBe(400);
    expect(calls).toBe(before);
    const receipt = await grant(agent);
    expect(receipt.status).toBe(200);
    expect((await agent.post("/api/analyze").send({ extractedText: "Synthetic adult report" })).status).toBe(200);
    expect((await agent.post("/api/reports").send({})).status).toBe(401);
    expect((await agent.post("/api/privacy/withdraw-anonymous").send({})).status).toBe(200);
    expect((await agent.post("/api/analyze").send({})).status).toBe(428);
    // Remove this test's now-withdrawn anonymous receipt, not live users.
    await pool.query("DELETE FROM privacy_consents WHERE id=$1 AND user_id IS NULL", [receipt.body.consentId]);
  });

  it("keeps children's processing blocked without independently verified guardian authority", async () => {
    const { agent } = await account();
    expect((await grant(agent, { subject: "child", profileId: 999999999 })).status).toBe(403);
    await grant(agent);
    expect((await agent.post("/api/analyze").send({ extractedText: "Age: 10 years / female" })).status).toBe(403);
    expect((await agent.get("/api/privacy/admin/requests")).status).toBe(403);
  });

  it.each([
    ["/api/diet-chart", { patientAge: 10, findings: [{ parameter: "Synthetic", status: "warning" }] }],
    ["/api/diet-chart", { patientAge: "18 months", findings: [{ parameter: "Synthetic", status: "warning" }] }],
    ["/api/diet-chart", { patientAge: 24, ageUnit: "months", findings: [{ parameter: "Synthetic", status: "warning" }] }],
    ["/api/diet-chart", { patientAge: "24", patient_age_unit: "months", findings: [] }],
    ["/api/diet-chart", { patient: { ageInMonths: "24" }, findings: [] }],
    ["/api/diet-chart", { patientAge: { value: 24, unit: "months" }, findings: [] }],
    ["/api/diet-chart", { patientAge: "24 years", ageUnit: "months", findings: [] }],
    ["/api/diet-chart", { patientAge: 24, ageUnit: "unrecognised", findings: [] }],
    ["/api/reports", { analysisData: { patientAge: 24, ageUnit: "months" } }],
    ["/api/reports", { analysisData: { ageInMonths: "24" } }],
    ["/api/reports", { fileName: "synthetic.pdf", fileType: "pdf", analysisData: { patientAge: "17", findings: [] } }],
    ["/api/reports", { analysisData: { patient_age: 12, findings: [] } }],
    ["/api/diet-charts", { chartData: { patient: { age: "10 years" } } }],
    ["/api/simulate/ontology", { patient: { patientAge: 8 }, inputText: "Synthetic only" }],
  ])("rejects known structured child ages before the real %s handler", async (url, body) => {
    const a = await account();
    await grant(a.agent);
    const r = await a.agent.post(url as string).send(body);
    expect(r.status).toBe(403);
    expect(r.body.code).toBe("GUARDIAN_REQUIRED");
    expect(callGroq).not.toHaveBeenCalled();
    expect(analyzeMedicalReport).not.toHaveBeenCalled();
    expect((await pool.query("SELECT id FROM health_reports WHERE user_id=$1", [a.id])).rowCount).toBe(0);
  });

  it("blocks every health-write path after withdrawal but still allows reminder opt-out", async () => {
    const a = await account();
    await grant(a.agent);
    const id = crypto.randomUUID();
    await pool.query("INSERT INTO health_reports(id,user_id,email,report_type,file_name,file_type) VALUES($1,$2,$3,'Synthetic','synthetic.pdf','pdf')", [id, a.id, a.email]);
    expect((await a.agent.post("/api/privacy/withdraw").send({ password })).status).toBe(200);
    const writes: Array<["post" | "patch", string, object]> = [
      ["post", "/api/diet-charts", { reportId: id, chartData: { synthetic: true } }],
      ["patch", `/api/reports/${id}/simulation-state`, { current_stage: 1, ontology_data: { synthetic: true } }],
      ["patch", `/api/reports/${id}/profile`, { profileId: null }],
      ["post", "/api/profiles", { displayName: "Synthetic adult", approxAge: 30 }],
      ["post", "/api/diet-progress", { milestones: {} }],
      ["post", "/api/translate", { findings: [], targetLanguage: "Hindi" }],
      ["patch", "/api/diet-charts/email-reminders", { enabled: true }],
    ];
    for (const [method, url, body] of writes) expect((await a.agent[method](url).send(body)).status).toBe(428);
    // Read-only history/profile routes must not secretly backfill health
    // records after withdrawal either.
    expect((await a.agent.get("/api/profiles")).status).toBe(200);
    expect((await a.agent.get("/api/reports")).status).toBe(200);
    expect((await pool.query("SELECT id FROM patient_profiles WHERE user_id=$1", [a.id])).rowCount).toBe(0);
    expect((await a.agent.patch("/api/diet-charts/email-reminders").send({ enabled: false })).status).toBe(200);
    expect((await pool.query("SELECT id FROM simulation_runs WHERE report_id=$1", [id])).rowCount).toBe(0);
    expect((await pool.query("SELECT id FROM diet_charts WHERE report_id=$1", [id])).rowCount).toBe(0);
  });

  it("uses stored child demographics even when a save request omits the age", async () => {
    const a = await account();
    await grant(a.agent);
    const id = crypto.randomUUID();
    await pool.query("INSERT INTO health_reports(id,user_id,email,report_type,file_name,file_type,patient_age) VALUES($1,$2,$3,'Synthetic','synthetic.pdf','pdf','10 years')", [id, a.id, a.email]);
    expect((await a.agent.post("/api/diet-charts").send({ reportId: id, chartData: {} })).status).toBe(403);
    expect((await a.agent.patch(`/api/reports/${id}/simulation-state`).send({ current_stage: 1 })).status).toBe(403);
  });

  it("records rights requests durably, encrypted, reauthenticated and owner-only", async () => {
    const a = await account();
    const b = await account();
    expect((await a.agent.post("/api/privacy/requests").send({ kind: "correction", details: "Synthetic correction only", password: "wrong" })).status).toBe(403);
    const r = await a.agent.post("/api/privacy/requests").send({ kind: "correction", details: "Synthetic correction only", password });
    expect(r.status).toBe(201);
    const saved = await pool.query("SELECT details,due_at FROM privacy_requests WHERE id=$1", [r.body.id]);
    expect(saved.rows[0].details).not.toContain("Synthetic correction only");
    expect(decryptText(saved.rows[0].details)).toBe("Synthetic correction only");
    expect((await a.agent.get("/api/privacy/me")).body.requests.some((q: any) => q.id === r.body.id)).toBe(true);
    expect((await b.agent.get("/api/privacy/me")).body.requests.some((q: any) => q.id === r.body.id)).toBe(false);
    expect((await a.agent.post("/api/privacy/export").send({ password })).status).toBe(200);
    const exported = await a.agent.post("/api/privacy/export").send({ password });
    expect(JSON.stringify(exported.body)).not.toContain("password_hash");
    expect(JSON.stringify(exported.body)).not.toContain("privacyKey");
  });

  it("serializes withdrawal against in-flight processing and blocks later requests", async () => {
    const a = await account();
    await grant(a.agent);
    let finish!: () => void;
    wait = new Promise<void>(resolve => { finish = resolve; });
    const before = calls;
    const processing = a.agent.post("/api/analyze").send({ extractedText: "Synthetic adult report" }).then(r => r);
    for (let i = 0; i < 50 && calls === before; i++) await new Promise(r => setTimeout(r, 10));
    expect(calls).toBe(before + 1);
    let withdrawn = false;
    const withdrawal = a.agent.post("/api/privacy/withdraw").send({ password }).then(r => { withdrawn = true; return r; });
    await new Promise(r => setTimeout(r, 60));
    expect(withdrawn).toBe(false);
    finish();
    expect((await processing).status).toBe(200);
    expect((await withdrawal).status).toBe(200);
    expect((await a.agent.post("/api/analyze").send({})).status).toBe(428);
    const u = await pool.query("SELECT email_reminders_enabled,reminder_opted_in_at FROM users WHERE id=$1", [a.id]);
    expect(u.rows[0]).toMatchObject({ email_reminders_enabled: false, reminder_opted_in_at: null });
  });

  it("erases owned reports and files, invalidates the session and preserves another account's records", async () => {
    const a = await account();
    const b = await account();
    const aGrant = await grant(a.agent);
    const bGrant = await grant(b.agent);
    const aHash = crypto.randomUUID(), bHash = crypto.randomUUID();
    await pool.query(
      "INSERT INTO ai_analysis_cache(content_hash,owner_key,processing_consent_id,result) VALUES($1,$2,$3,'{\"synthetic\":true}'),($4,$5,$6,'{\"synthetic\":true}')",
      [aHash, crypto.randomUUID(), aGrant.body.consentId, bHash, crypto.randomUUID(), bGrant.body.consentId],
    );
    const filename = `privacy-test-${crypto.randomUUID()}.pdf`;
    files.push(filename);
    await fs.mkdir("uploads", { recursive: true });
    await fs.writeFile(path.join("uploads", filename), "SYNTHETIC FILE ONLY");
    const id = crypto.randomUUID(), otherId = crypto.randomUUID();
    await pool.query("INSERT INTO health_reports(id,user_id,email,file_url,report_type,file_name,file_type) VALUES($1,$2,$3,$4,'Synthetic','test.pdf','pdf'),($5,$6,$7,NULL,'Synthetic','other.pdf','pdf')", [id, a.id, a.email, `/api/files/${filename}`, otherId, b.id, b.email]);
    expect((await a.agent.post("/api/privacy/erase").send({ password, confirmation: "wrong" })).status).toBe(400);
    const erased = await a.agent.post("/api/privacy/erase").send({ password, confirmation: "DELETE MY ACCOUNT" });
    expect(erased.status).toBe(200);
    expect((await pool.query("SELECT id FROM users WHERE id=$1", [a.id])).rowCount).toBe(0);
    expect((await pool.query("SELECT id FROM health_reports WHERE id=$1", [id])).rowCount).toBe(0);
    expect((await pool.query("SELECT id FROM health_reports WHERE id=$1", [otherId])).rowCount).toBe(1);
    expect((await pool.query("SELECT content_hash FROM ai_analysis_cache WHERE content_hash=$1", [aHash])).rowCount).toBe(0);
    expect((await pool.query("SELECT content_hash FROM ai_analysis_cache WHERE content_hash=$1", [bHash])).rowCount).toBe(1);
    await expect(fs.access(path.join("uploads", filename))).rejects.toThrow();
    expect((await a.agent.get("/api/privacy/me")).body.authenticated).toBe(false);
  });

  it("has non-destructive retention preview and same-origin/no-store/security headers", async () => {
    const preview = await temporaryRetention(false);
    expect(preview).toMatchObject({ dryRun: true, removedUploads: 0, savedReportDeletionEnabled: false, legacyBulkDeletionEnabled: false });
    const r = await request(app).post("/api/privacy/consent").set("Origin", "https://untrusted.example").send({});
    expect(r.status).toBe(403);
    expect(r.headers["cache-control"]).toContain("no-store");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["content-security-policy"]).toContain("frame-ancestors");
  });
});
