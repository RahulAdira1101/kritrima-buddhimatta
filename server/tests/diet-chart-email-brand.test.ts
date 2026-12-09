/**
 * Brand-palette guard for the diet-chart email.
 *
 * The emailed diet chart (`buildDietChartHtml` in routes.ts) is built from the
 * same `PRINT_COLOR` / `PRINT_FONT` tokens as the printable diet chart tested
 * in `src/lib/__tests__/exportBrandTokens.test.tsx`, but nothing checked it —
 * a hand-edited hex or font stack in the email builder would reach a
 * patient's inbox unnoticed. This suite sends the real endpoint through
 * supertest (storage/email are mocked, matching diet-chart-email.test.ts),
 * captures the HTML actually handed to `sendDietChartEmail`, and scans it the
 * same way the printable-chart guard does — failing with the offending value
 * named.
 *
 * One documented difference from the printable chart: `EMAIL_FONT` in
 * routes.ts re-quotes each `PRINT_FONT` stack's double quotes as single
 * quotes (`"Segoe UI"` → `'Segoe UI'`) because a double quote would close an
 * inline `style="…"` attribute early. It is still *derived from* `PRINT_FONT`
 * — not a separate hardcoded stack — so the scan below normalises quote style
 * before comparing rather than treating that substitution as drift.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import request from "supertest";
import { PRINT_COLOR, PRINT_FONT } from "../../src/lib/pdfBrand.js";

// ── Mock storage before importing routes ─────────────────────────────────────
vi.mock("../storage.js", () => ({
  getDietChartByReportId: vi.fn(),
  getHealthReportById: vi.fn(),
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

import * as storage from "../storage.js";
import * as email from "../email.js";

const getDietChartMock = storage.getDietChartByReportId as ReturnType<typeof vi.fn>;
const getReportMock = storage.getHealthReportById as ReturnType<typeof vi.fn>;
const sendEmailMock = email.sendDietChartEmail as ReturnType<typeof vi.fn>;

async function buildApp(sessionEmail = PATIENT_EMAIL) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res: any, next: any) => {
    req.session = { email: sessionEmail };
    next();
  });
  const { default: router } = await import("../routes.js");
  app.use("/api", router);
  return app;
}

const REPORT_ID = "brand-guard-report-001";
const PATIENT_EMAIL = "brand-guard@example.com";

// Exercises every section of buildDietChartHtml — meals, food benefits,
// recovery timeline, avoid-foods, supplements and special notes — so every
// colour/font branch in the template gets scanned, not just the always-on ones.
const MOCK_CHART = {
  id: "chart-brand-guard",
  report_id: REPORT_ID,
  patient_name: "Aarav Mehta",
  patient_email: PATIENT_EMAIL,
  chart_data: {
    targetedConditions: ["High LDL Cholesterol"],
    overview: "A focused recovery diet to lower LDL cholesterol.",
    duration: "12 weeks",
    dailyCalories: "1800 kcal",
    waterIntake: "2.5 L/day",
    meals: {
      earlyMorning: { time: "6:30-7:00 AM", foods: ["Warm water with lemon"], notes: "On an empty stomach" },
      breakfast: { time: "8:00-9:00 AM", foods: ["Oatmeal with flaxseeds"], notes: "Avoid sugar" },
      midMorning: { time: "11:00 AM", foods: ["A handful of almonds"] },
      lunch: { time: "1:00-2:00 PM", foods: ["Brown rice", "Dal"] },
      eveningSnack: { time: "5:00 PM", foods: ["Green tea"] },
      dinner: { time: "8:00 PM", foods: ["Grilled fish", "Steamed vegetables"] },
    },
    foodBenefits: [
      { food: "Oatmeal", targetedCondition: "High LDL", scienceBehind: "Beta-glucan reduces LDL.", timelineToEffect: "4-6 weeks" },
    ],
    recoveryTimeline: {
      week1: "Feeling better already.",
      weeks2to4: "Add a 30-minute walk after dinner.",
      months2to3: "Repeat the lipid panel with your doctor.",
      longTerm: "Keep LDL under 100 mg/dL for good.",
    },
    avoidFoods: ["Fried foods"],
    supplements: ["Omega-3 (1g/day)"],
    specialNotes: ["Avoid skipping meals"],
  },
};

const MOCK_REPORT = {
  id: REPORT_ID,
  patient_name: "Aarav Mehta",
  email: PATIENT_EMAIL,
  report_type: "Lipid Panel",
};

let ipCounter = 0;
function uniqueIp() {
  ipCounter += 1;
  return `10.1.${Math.floor(ipCounter / 256)}.${ipCounter % 256}`;
}

async function buildDietChartEmailHtml(): Promise<string> {
  const app = await buildApp();
  const res = await request(app)
    .post("/api/diet-chart/email")
    .set("x-forwarded-for", uniqueIp())
    .send({ reportId: REPORT_ID });

  expect(res.status, `expected 200, got ${res.status}: ${JSON.stringify(res.body)}`).toBe(200);
  expect(sendEmailMock).toHaveBeenCalledOnce();
  const html: string = sendEmailMock.mock.calls[0][2];
  expect(html, "the diet-chart email produced no HTML").toBeTruthy();
  return html;
}

// ── Allowed token sets, derived from pdfBrand.ts (never hardcoded here) ───────

const ALLOWED_PRINT_HEX = new Map(
  (Object.entries(PRINT_COLOR) as Array<[string, string]>).map(([name, hex]) => [hex.toUpperCase(), name]),
);

// EMAIL_FONT re-quotes PRINT_FONT's double quotes as single quotes so the
// stack survives an inline `style="…"` attribute — a documented, derived
// variant, not drift — so both quote styles normalise to the same key.
const normaliseStack = (stack: string) =>
  stack.trim().replace(/'/g, '"').replace(/\s*,\s*/g, ", ").replace(/\s+/g, " ");

const ALLOWED_PRINT_STACKS = new Map(
  (Object.entries(PRINT_FONT) as Array<[string, string]>).map(([name, stack]) => [normaliseStack(stack), name]),
);

const tokenList = (names: Iterable<string>) => [...names].sort().join(", ");

const NAMED_CSS_COLORS =
  /:\s*(white|black|red|blue|green|orange|yellow|purple|pink|gr[ae]y|silver|navy|teal|maroon|olive|lime|aqua|fuchsia|crimson|gold|beige|ivory|tan|indigo|violet|salmon)\b/gi;

/** Any colour literal in the email HTML that is not a `PRINT_COLOR` value. */
export function emailColorViolations(html: string): string[] {
  const out: string[] = [];
  const near = (index: number) => html.slice(Math.max(0, index - 45), index + 25).replace(/\s+/g, " ").trim();

  for (const match of html.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
    const hex = match[0].toUpperCase();
    if (!ALLOWED_PRINT_HEX.has(hex)) {
      out.push(
        `stray hex literal ${match[0]} near "…${near(match.index ?? 0)}…" — ` +
        `not a PRINT_COLOR token (${tokenList(Object.keys(PRINT_COLOR))})`,
      );
    }
  }
  for (const match of html.matchAll(/\b(rgba?|hsla?)\s*\(/gi)) {
    out.push(
      `${match[1]}() colour near "…${near(match.index ?? 0)}…" — the diet-chart email must ` +
      "name a PRINT_COLOR hex from src/lib/pdfBrand.ts",
    );
  }
  for (const match of html.matchAll(NAMED_CSS_COLORS)) {
    out.push(
      `named CSS colour "${match[1]}" near "…${near(match.index ?? 0)}…" — use a PRINT_COLOR token instead`,
    );
  }
  return [...new Set(out)];
}

/** Every `font-family` in the email HTML must be a whole `PRINT_FONT` stack (any quote style). */
export function emailFontViolations(html: string): string[] {
  const out: string[] = [];
  for (const match of html.matchAll(/font-family\s*:\s*((?:[^;}"']|"[^"]*"|'[^']*')+)/g)) {
    const stack = normaliseStack(match[1]);
    if (!ALLOWED_PRINT_STACKS.has(stack)) {
      out.push(
        `off-brand font stack "${match[1].trim()}" — not a PRINT_FONT stack. Use PRINT_FONT.display / ` +
        "PRINT_FONT.body / PRINT_FONT.mono from src/lib/pdfBrand.ts (via routes.ts's EMAIL_FONT)",
      );
    }
  }
  return [...new Set(out)];
}

// ── Setup / teardown ───────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  getDietChartMock.mockResolvedValue(MOCK_CHART);
  getReportMock.mockResolvedValue(MOCK_REPORT);
  sendEmailMock.mockResolvedValue({ success: true });
});

afterEach(() => {
  vi.clearAllMocks();
});

// ── The guard ──────────────────────────────────────────────────────────────────

describe("the diet-chart email stays on the brand palette", () => {
  it("only uses PRINT_COLOR hexes and PRINT_FONT font stacks", async () => {
    const html = await buildDietChartEmailHtml();

    expect(
      emailColorViolations(html),
      "the diet-chart email uses colours outside src/lib/pdfBrand.ts PRINT_COLOR",
    ).toEqual([]);
    expect(
      emailFontViolations(html),
      "the diet-chart email uses font stacks outside src/lib/pdfBrand.ts PRINT_FONT",
    ).toEqual([]);

    // Guard the guard: if the email ever stopped naming colours/fonts inline,
    // the scans above would pass vacuously.
    expect(html).toContain(PRINT_COLOR.navy);
    expect(html.replace(/'/g, '"')).toContain(PRINT_FONT.body);
  });
});

// ── The guard must fail loudly, naming the offending value ─────────────────────

describe("the email brand guard names the offending value when it fails", () => {
  it("names a stray hex literal, with the markup around it", () => {
    const violations = emailColorViolations(
      `<div style="background:${PRINT_COLOR.bg};color:#ff0000;">Daily Calories</div>`,
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("#ff0000");
    expect(violations[0]).toContain("Daily Calories");
  });

  it("names rgb()/hsl() colours and named CSS colours", () => {
    const violations = emailColorViolations('<p style="color:rgb(1,2,3);border-color:white;">x</p>');
    expect(violations.some((v) => v.includes("rgb("))).toBe(true);
    expect(violations.some((v) => v.includes('"white"'))).toBe(true);
  });

  it("names an off-brand font stack", () => {
    const violations = emailFontViolations(
      `body{font-family:${PRINT_FONT.body};}h1{font-family:Arial, sans-serif;}`,
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("Arial, sans-serif");
    expect(violations[0]).toContain("PRINT_FONT");
  });

  it("does NOT flag the single-quoted EMAIL_FONT variant of a PRINT_FONT stack", () => {
    const emailStack = PRINT_FONT.display.replace(/"/g, "'");
    const violations = emailFontViolations(`h1{font-family:${emailStack};}`);
    expect(violations).toEqual([]);
  });
});
