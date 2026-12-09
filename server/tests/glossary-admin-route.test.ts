/**
 * Endpoint tests for the jargon-gap review admin page's server side:
 *   GET  /api/admin/jargon-gaps
 *   POST /api/admin/glossary
 *
 * Covers the access-control gate (requireAdmin — an ADMIN_EMAILS allowlist,
 * stricter than the plain "any signed-in user" requireAuth check used
 * elsewhere) and the promote-to-glossary flow: persistence to the
 * glossary_overrides table, duplicate rejection, and that a promoted term is
 * removed from the jargon-gap list it came from.
 *
 * These two endpoints never call storage.js, so it is left un-mocked — it
 * runs for real against the same mocked db.js below (routes.ts imports it at
 * module load regardless, but nothing here exercises its functions). db.js
 * is mocked with a small fake query-builder chain covering exactly the calls
 * glossaryAdmin.ts and jargonGaps.ts make.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import request from "supertest";

// ── Fake db chain ──────────────────────────────────────────────────────────
// Keyed by table name (via drizzle's table symbol not being convenient to
// compare, we just track calls per "kind" using the object identity of the
// table modules imported below).

let jargonGapRows: Array<{ term: string; count: number }> = [];
let overrideRows: Array<{ term: string; definition: string }> = [];
let insertGlossaryShouldThrow = false;
let deletedJargonGapTerms: string[] = [];

vi.mock("../db.js", () => ({
  db: {
    select: () => ({
      from: (table: any) => {
        if (table === MOCK_TABLES.glossaryOverrides) return Promise.resolve(overrideRows);
        return Promise.resolve(jargonGapRows);
      },
    }),
    insert: (table: any) => ({
      values: (v: any) => ({
        onConflictDoUpdate: () => Promise.resolve(),
        onConflictDoNothing: (_arg: any) => ({
          returning: () => {
            if (table !== MOCK_TABLES.glossaryOverrides) return Promise.resolve([]);
            if (insertGlossaryShouldThrow) return Promise.reject(new Error("insert failed"));
            const exists = overrideRows.some((r) => r.term === v.term);
            if (exists) return Promise.resolve([]); // onConflictDoNothing → no row
            overrideRows.push({ term: v.term, definition: v.definition });
            return Promise.resolve([{ ...v }]);
          },
        }),
      }),
    }),
    delete: (table: any) => ({
      where: () => {
        if (table === MOCK_TABLES.jargonGaps) {
          // The term itself isn't extracted from the SQL fragment here (it's
          // a template-tag expression); removeJargonGap()'s in-memory delete
          // is what the assertions below actually check, so just resolve.
        }
        deletedJargonGapTerms.push("called");
        return Promise.resolve();
      },
    }),
  },
}));

// Real schema table objects, used only for identity comparison inside the
// mocked db chain above. Re-resolved after every vi.resetModules() (see
// beforeEach) since that invalidates the module cache — a stale reference
// from before a reset would never match what glossaryAdmin.js/jargonGaps.ts
// import afterwards.
let MOCK_TABLES: { jargonGaps: any; glossaryOverrides: any } = { jargonGaps: null, glossaryOverrides: null };

const ADMIN_EMAIL = "reviewer@example.com";
const PATIENT_EMAIL = "patient@example.com";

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

describe("admin jargon-gap review + glossary promotion endpoints", () => {
  const originalAdminEmails = process.env.ADMIN_EMAILS;

  beforeEach(async () => {
    process.env.ADMIN_EMAILS = ADMIN_EMAIL;
    jargonGapRows = [];
    overrideRows = [];
    insertGlossaryShouldThrow = false;
    deletedJargonGapTerms = [];
    vi.resetModules();
    const schema = await import("../../shared/schema.js");
    MOCK_TABLES = { jargonGaps: schema.jargonGaps, glossaryOverrides: schema.glossaryOverrides };
    // jargonGaps.ts keeps its accumulator as in-process module state; reset
    // it between tests via the real module's clear function.
    const jg = await import("../findings/jargonGaps.js");
    jg.clearJargonGaps();
  });

  afterEach(() => {
    if (originalAdminEmails === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = originalAdminEmails;
    vi.clearAllMocks();
  });

  it("rejects an unauthenticated visitor with 401 on both routes", async () => {
    const app = await buildApp(undefined);

    const getRes = await request(app).get("/api/admin/jargon-gaps");
    expect(getRes.status).toBe(401);

    const postRes = await request(app)
      .post("/api/admin/glossary")
      .send({ term: "chylothorax", definition: "fluid in the chest" });
    expect(postRes.status).toBe(401);
  });

  it("rejects a signed-in non-admin patient with 403 on both routes", async () => {
    const app = await buildApp(PATIENT_EMAIL);

    const getRes = await request(app).get("/api/admin/jargon-gaps");
    expect(getRes.status).toBe(403);

    const postRes = await request(app)
      .post("/api/admin/glossary")
      .send({ term: "chylothorax", definition: "fluid in the chest" });
    expect(postRes.status).toBe(403);
  });

  it("denies everyone when ADMIN_EMAILS is unset (secure by default)", async () => {
    delete process.env.ADMIN_EMAILS;
    const app = await buildApp(ADMIN_EMAIL);

    const res = await request(app).get("/api/admin/jargon-gaps");
    expect(res.status).toBe(403);
  });

  it("lets an admin-allowlisted session read the jargon-gap list", async () => {
    const jg = await import("../findings/jargonGaps.js");
    jg.trackJargonGaps("Findings consistent with osteomyelitis of the vertebral body.");

    const app = await buildApp(ADMIN_EMAIL);
    const res = await request(app).get("/api/admin/jargon-gaps");

    expect(res.status).toBe(200);
    expect(res.body.gaps.some((g: any) => g.term === "osteomyelitis")).toBe(true);
  });

  it("promotes a term: persists it, and removes it from the gap list", async () => {
    const jg = await import("../findings/jargonGaps.js");
    jg.trackJargonGaps("Findings consistent with osteomyelitis of the vertebral body.");

    const app = await buildApp(ADMIN_EMAIL);
    const postRes = await request(app)
      .post("/api/admin/glossary")
      .send({ term: "osteomyelitis", definition: "A bone infection." });

    expect(postRes.status).toBe(201);
    expect(overrideRows).toContainEqual({ term: "osteomyelitis", definition: "A bone infection." });

    const getRes = await request(app).get("/api/admin/jargon-gaps");
    expect(getRes.body.gaps.some((g: any) => g.term === "osteomyelitis")).toBe(false);
  });

  it("rejects a duplicate (case-insensitive) term with 409 instead of overwriting", async () => {
    overrideRows.push({ term: "osteomyelitis", definition: "existing definition" });

    const app = await buildApp(ADMIN_EMAIL);
    const res = await request(app)
      .post("/api/admin/glossary")
      .send({ term: "Osteomyelitis", definition: "a different definition" });

    expect(res.status).toBe(409);
    expect(overrideRows).toEqual([{ term: "osteomyelitis", definition: "existing definition" }]);
  });

  it("rejects a missing term or definition with 400", async () => {
    const app = await buildApp(ADMIN_EMAIL);

    const missingTerm = await request(app)
      .post("/api/admin/glossary")
      .send({ definition: "some definition" });
    expect(missingTerm.status).toBe(400);

    const missingDefinition = await request(app)
      .post("/api/admin/glossary")
      .send({ term: "some-term" });
    expect(missingDefinition.status).toBe(400);
  });

  it("reloads a previously-promoted term from the DB at startup via loadGlossaryOverrides()", async () => {
    overrideRows.push({ term: "chylothorax", definition: "fluid in the chest cavity" });

    const { loadGlossaryOverrides } = await import("../findings/glossaryAdmin.js");
    const { GLOSSARY_MAP } = await import("../findings/glossary.js");
    await loadGlossaryOverrides();

    expect(GLOSSARY_MAP.has("chylothorax")).toBe(true);
  });
});
