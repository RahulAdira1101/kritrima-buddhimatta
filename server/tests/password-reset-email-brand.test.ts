/**
 * Brand-palette guard for the password-reset email.
 *
 * `sendPasswordResetEmail` in `../email.ts` used to carry its own hardcoded
 * dark palette (`#020817`, `rgba(10,22,40,0.98)`, cyan/indigo gradients,
 * `'Segoe UI'`) unrelated to the `PRINT_COLOR` / `PRINT_FONT` tokens the diet
 * chart, follow-up reminder and weekly check-in emails already share (see
 * `reminder-checkin-email-brand.test.ts` and `diet-chart-email-brand.test.ts`).
 * It has since been rebuilt on those same tokens; this suite calls the real
 * sender with `resend` mocked, captures the HTML actually handed to
 * `resend.emails.send`, and scans it the same way the other email guards do —
 * failing with the offending value named — so it cannot silently drift back
 * toward a bespoke palette.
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

// ── Capture the HTML the sender builds without making real HTTP calls ───────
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
import { sendPasswordResetEmail } from "../email.js";

async function withResendKey<T>(fn: () => Promise<T>): Promise<T> {
  const savedKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "re_test_fake_key";
  try {
    return await fn();
  } finally {
    process.env.RESEND_API_KEY = savedKey;
  }
}

async function buildPasswordResetHtml(): Promise<string> {
  capturedHtml = "";
  await withResendKey(() =>
    sendPasswordResetEmail("patient@example.com", "https://example.com/reset?token=abc123"),
  );
  expect(capturedHtml, "the password reset email produced no HTML").toBeTruthy();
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
function emailColorViolations(html: string): string[] {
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
function emailFontViolations(html: string): string[] {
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

describe("the password reset email stays on the brand palette", () => {
  it("only uses PRINT_COLOR hexes and PRINT_FONT font stacks", async () => {
    const html = await buildPasswordResetHtml();

    expect(
      emailColorViolations(html),
      "the password reset email uses colours outside src/lib/pdfBrand.ts PRINT_COLOR",
    ).toEqual([]);
    expect(
      emailFontViolations(html),
      "the password reset email uses font stacks outside src/lib/pdfBrand.ts PRINT_FONT",
    ).toEqual([]);

    // Guard the guard: if the email ever stopped naming colours/fonts inline,
    // the scans above would pass vacuously.
    expect(html).toContain(PRINT_COLOR.navy);
    expect(html.replace(/'/g, '"')).toContain(PRINT_FONT.body);
  });
});
