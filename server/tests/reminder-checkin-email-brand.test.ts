/**
 * Brand-palette guard for the follow-up reminder and weekly check-in emails.
 *
 * `sendFollowUpReminderEmail` and `sendWeeklyCheckinEmail` in `../email.ts`
 * are built from the same `PRINT_COLOR` / `PRINT_FONT` tokens as the diet
 * chart email (see `diet-chart-email-brand.test.ts`) and the printable diet
 * chart (`src/lib/__tests__/exportBrandTokens.test.tsx`), but until now
 * nothing checked it — a hand-edited hex or font stack in either builder
 * would reach a patient's inbox unnoticed, and the two templates would drift
 * back toward their old, unrelated cyan/indigo palette. This suite calls the
 * real senders with `resend` mocked (matching `weekly-checkin-html.test.ts`),
 * captures the HTML actually handed to `resend.emails.send`, and scans it the
 * same way the diet-chart email guard does — failing with the offending
 * value named.
 *
 * One documented difference from `PRINT_FONT` itself: `EMAIL_FONT` in
 * `email.ts` re-quotes each stack's double quotes as single quotes
 * (`"Segoe UI"` → `'Segoe UI'`) because a double quote would close an inline
 * `style="…"` attribute early. It is still *derived from* `PRINT_FONT` — not
 * a separate hardcoded stack — so the scan below normalises quote style
 * before comparing rather than treating that substitution as drift.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { PRINT_COLOR, PRINT_FONT } from "../../src/lib/pdfBrand.js";

// ── Capture the HTML each sender builds without making real HTTP calls ───────
// Using a plain class (not vi.fn) so vi.clearAllMocks() cannot wipe the impl.
let capturedHtml = "";

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (args: { html?: string; [k: string]: unknown }) => {
        capturedHtml = args.html ?? "";
        return { data: { id: "fake-email-id" }, error: null };
      },
    };
  },
}));

// Import AFTER the mock is registered
import { sendFollowUpReminderEmail, sendWeeklyCheckinEmail } from "../email.js";

async function withResendKey<T>(fn: () => Promise<T>): Promise<T> {
  const savedKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "re_test_fake_key";
  try {
    return await fn();
  } finally {
    process.env.RESEND_API_KEY = savedKey;
  }
}

async function buildFollowUpReminderHtml(): Promise<string> {
  capturedHtml = "";
  await withResendKey(() =>
    sendFollowUpReminderEmail(
      "patient@example.com",
      "Aarav Mehta",
      ["Repeat Lipid Panel", "HbA1c"],
      "Priya Nair",
      "2026-08-01",
    ),
  );
  expect(capturedHtml, "the follow-up reminder email produced no HTML").toBeTruthy();
  return capturedHtml;
}

async function buildWeeklyCheckinHtml(): Promise<string> {
  capturedHtml = "";
  await withResendKey(() =>
    sendWeeklyCheckinEmail("patient@example.com", "Anika Sharma", {
      completedCount: 1,
      totalMilestones: 4,
      nextMilestone: { label: "Weeks 2-4", sublabel: "Building healthy daily habits", icon: "📈" },
      startDate: "2026-07-01",
      daysSinceStart: 14,
      completedMilestones: [
        { label: "Week 1", icon: "🌱", completedAt: "2026-07-07", note: "Feeling more energetic" },
      ],
    }),
  );
  expect(capturedHtml, "the weekly check-in email produced no HTML").toBeTruthy();
  return capturedHtml;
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
      `${match[1]}() colour near "…${near(match.index ?? 0)}…" — this email must ` +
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
        "PRINT_FONT.body / PRINT_FONT.mono from src/lib/pdfBrand.ts (via email.ts's EMAIL_FONT)",
      );
    }
  }
  return [...new Set(out)];
}

// ── Setup / teardown ─────────────────────────────────────────────────────────

afterEach(() => {
  capturedHtml = "";
});

// ── The guard ────────────────────────────────────────────────────────────────

describe("the follow-up reminder email stays on the brand palette", () => {
  it("only uses PRINT_COLOR hexes and PRINT_FONT font stacks", async () => {
    const html = await buildFollowUpReminderHtml();

    expect(
      emailColorViolations(html),
      "the follow-up reminder email uses colours outside src/lib/pdfBrand.ts PRINT_COLOR",
    ).toEqual([]);
    expect(
      emailFontViolations(html),
      "the follow-up reminder email uses font stacks outside src/lib/pdfBrand.ts PRINT_FONT",
    ).toEqual([]);

    // Guard the guard: if the email ever stopped naming colours/fonts inline,
    // the scans above would pass vacuously.
    expect(html).toContain(PRINT_COLOR.navy);
    expect(html.replace(/'/g, '"')).toContain(PRINT_FONT.body);
  });
});

describe("the weekly check-in email stays on the brand palette", () => {
  it("only uses PRINT_COLOR hexes and PRINT_FONT font stacks", async () => {
    const html = await buildWeeklyCheckinHtml();

    expect(
      emailColorViolations(html),
      "the weekly check-in email uses colours outside src/lib/pdfBrand.ts PRINT_COLOR",
    ).toEqual([]);
    expect(
      emailFontViolations(html),
      "the weekly check-in email uses font stacks outside src/lib/pdfBrand.ts PRINT_FONT",
    ).toEqual([]);

    // Guard the guard: if the email ever stopped naming colours/fonts inline,
    // the scans above would pass vacuously.
    expect(html).toContain(PRINT_COLOR.navy);
    expect(html.replace(/'/g, '"')).toContain(PRINT_FONT.body);
  });
});

// ── The guard must fail loudly, naming the offending value ────────────────────

describe("the email brand guard names the offending value when it fails", () => {
  it("names a stray hex literal, with the markup around it", () => {
    const violations = emailColorViolations(
      `<div style="background:${PRINT_COLOR.bg};color:#ff0000;">Day 14</div>`,
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("#ff0000");
    expect(violations[0]).toContain("Day 14");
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
