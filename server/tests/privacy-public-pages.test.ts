import express from "express";
import path from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { configureClientPages } from "../clientPages.js";
import { securityHeaders } from "../privacy/security.js";

const app = express();
app.use(securityHeaders);
configureClientPages(app, path.resolve("dist"));
describe("crawler-readable public privacy routes", () => {
  for (const route of ["/privacy", "/cookie-policy", "/data-rights", "/grievance-officer", "/children-policy"]) {
    it(`serves ${route} without login or JavaScript`, async () => {
      const r = await request(app).get(route);
      expect(r.status).toBe(200);
      expect(r.text).toContain('id="prerendered-privacy"');
      expect(r.text).toContain("<h1");
      expect(r.text).not.toContain('id="prerendered-landing"');
      expect((await request(app).get(`${route}/`)).status).toBe(301);
      expect((await request(app).get(`/index.${route.slice(1)}.html`)).status).toBe(404);
    });
  }
  it("makes the full notice discoverable from initial landing HTML", async () => {
    const r = await request(app).get("/");
    expect(r.text).toContain('href="/privacy"');
    expect(r.text).toContain('href="/data-rights"');
  });
});
