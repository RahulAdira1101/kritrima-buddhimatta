/**
 * Tests for sendWeeklyCheckinEmail — HTML content at every recovery stage
 *
 * Covers:
 *  - 0 milestones completed → "No milestones completed yet", "Next up" shown
 *  - 1–3 milestones completed → completed list populated, "Next up" shown
 *  - All 4 milestones completed → "All milestones complete", no "Next up"
 *  - Progress bar percentage matches completedCount / totalMilestones
 *  - Day counter and start date appear in the email header
 *  - Patient name appears in the greeting
 *  - Personal notes appear when present
 */

import { describe, it, expect, vi, afterEach } from "vitest";

// ── Capture the HTML that the function builds without making real HTTP calls ──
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
import { sendWeeklyCheckinEmail } from "../email.js";

const TOTAL = 4;
const PATIENT_NAME = "Anika Sharma";
const START_DATE = "2025-01-01";
const DAYS = 14;

type CheckinOpts = Parameters<typeof sendWeeklyCheckinEmail>[2];

/** Call the real sendWeeklyCheckinEmail (Resend is mocked) and return the HTML. */
async function renderHtml(opts: CheckinOpts): Promise<string> {
  capturedHtml = "";
  const savedKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "re_test_fake_key";
  try {
    // Signature: sendWeeklyCheckinEmail(to, patientName, opts)
    await sendWeeklyCheckinEmail("test@example.com", PATIENT_NAME, opts);
  } finally {
    process.env.RESEND_API_KEY = savedKey;
  }
  return capturedHtml;
}

afterEach(() => {
  capturedHtml = "";
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("sendWeeklyCheckinEmail — HTML at every recovery stage", () => {
  // ── 0 milestones completed ─────────────────────────────────────────────────
  describe("0 milestones completed", () => {
    let html: string;

    beforeEach(async () => {
      html = await renderHtml({
        completedCount: 0,
        totalMilestones: TOTAL,
        nextMilestone: { label: "Week 1", sublabel: "First steps & initial adjustment", icon: "🌱" },
        startDate: START_DATE,
        daysSinceStart: DAYS,
        completedMilestones: [],
      });
    });

    it('shows "No milestones completed yet" in the completed-milestones section', () => {
      expect(html).toContain("No milestones completed yet");
    });

    it('shows a "Next up" block for the first milestone', () => {
      expect(html).toContain("Next up");
      expect(html).toContain("Week 1");
    });

    it('does NOT show "All milestones complete"', () => {
      expect(html).not.toContain("All milestones complete");
    });

    it("shows 0 / 4 milestones and 0% in the progress bar", () => {
      expect(html).toContain("0 / 4 milestones");
      expect(html).toContain("0%");
    });
  });

  // ── 1 milestone completed ──────────────────────────────────────────────────
  describe("1 milestone completed (Week 1)", () => {
    let html: string;

    beforeEach(async () => {
      html = await renderHtml({
        completedCount: 1,
        totalMilestones: TOTAL,
        nextMilestone: { label: "Weeks 2–4", sublabel: "Building healthy daily habits", icon: "📈" },
        startDate: START_DATE,
        daysSinceStart: DAYS,
        completedMilestones: [
          { label: "Week 1", icon: "🌱", completedAt: "2025-01-07", note: "Feeling more energetic" },
        ],
      });
    });

    it("lists the completed milestone name with a check mark", () => {
      expect(html).toContain("Week 1");
      expect(html).toContain("✓");
    });

    it("shows the completion date", () => {
      expect(html).toContain("2025-01-07");
    });

    it("shows the personal note", () => {
      expect(html).toContain("Feeling more energetic");
    });

    it('shows the "Next up" block for Weeks 2–4', () => {
      expect(html).toContain("Next up");
      expect(html).toContain("Weeks 2");
    });

    it("shows 25% progress", () => {
      expect(html).toContain("1 / 4 milestones");
      expect(html).toContain("25%");
    });

    it('does NOT show "All milestones complete"', () => {
      expect(html).not.toContain("All milestones complete");
    });
  });

  // ── 3 milestones completed ─────────────────────────────────────────────────
  describe("3 milestones completed", () => {
    let html: string;

    beforeEach(async () => {
      html = await renderHtml({
        completedCount: 3,
        totalMilestones: TOTAL,
        nextMilestone: { label: "6+ Months", sublabel: "Target levels achieved — celebrate!", icon: "🏆" },
        startDate: START_DATE,
        daysSinceStart: 90,
        completedMilestones: [
          { label: "Week 1",     icon: "🌱", completedAt: "2025-01-07", note: "" },
          { label: "Weeks 2–4",  icon: "📈", completedAt: "2025-01-28", note: "" },
          { label: "Months 2–3", icon: "🔬", completedAt: "2025-03-15", note: "Lab results improved!" },
        ],
      });
    });

    it("lists all three completed milestones", () => {
      expect(html).toContain("Week 1");
      expect(html).toContain("Weeks 2");
      expect(html).toContain("Months 2");
    });

    it("shows notes for milestones that have them", () => {
      expect(html).toContain("Lab results improved!");
    });

    it('shows "Next up" for the final milestone', () => {
      expect(html).toContain("Next up");
      expect(html).toContain("6+ Months");
    });

    it("shows 75% progress", () => {
      expect(html).toContain("3 / 4 milestones");
      expect(html).toContain("75%");
    });

    it('does NOT show "All milestones complete"', () => {
      expect(html).not.toContain("All milestones complete");
    });
  });

  // ── All 4 milestones completed ─────────────────────────────────────────────
  describe("all 4 milestones completed", () => {
    let html: string;

    beforeEach(async () => {
      html = await renderHtml({
        completedCount: 4,
        totalMilestones: TOTAL,
        nextMilestone: null,
        startDate: START_DATE,
        daysSinceStart: 181,
        completedMilestones: [
          { label: "Week 1",     icon: "🌱", completedAt: "2025-01-07", note: "" },
          { label: "Weeks 2–4",  icon: "📈", completedAt: "2025-01-28", note: "" },
          { label: "Months 2–3", icon: "🔬", completedAt: "2025-03-15", note: "Blood tests normalised!" },
          { label: "6+ Months",  icon: "🏆", completedAt: "2025-07-01", note: "" },
        ],
      });
    });

    it('shows "All milestones complete" text', () => {
      expect(html).toContain("All milestones complete");
    });

    it('does NOT show a "Next up" block', () => {
      expect(html).not.toContain("Next up");
    });

    it("shows 100% progress", () => {
      expect(html).toContain("4 / 4 milestones");
      expect(html).toContain("100%");
    });

    it("lists all four milestone names", () => {
      expect(html).toContain("Week 1");
      expect(html).toContain("Weeks 2");
      expect(html).toContain("Months 2");
      expect(html).toContain("6+ Months");
    });

    it("shows notes where present", () => {
      expect(html).toContain("Blood tests normalised!");
    });

    it('does NOT show "No milestones completed yet"', () => {
      expect(html).not.toContain("No milestones completed yet");
    });
  });

  // ── Patient name personalisation ───────────────────────────────────────────
  describe("patient name and day counter", () => {
    it("includes the patient name in the greeting", async () => {
      const html = await renderHtml({
        completedCount: 0,
        totalMilestones: TOTAL,
        nextMilestone: null,
        startDate: START_DATE,
        daysSinceStart: DAYS,
        completedMilestones: [],
      });
      expect(html).toContain(PATIENT_NAME);
    });

    it("shows the day counter and start date in the check-in header", async () => {
      const html = await renderHtml({
        completedCount: 0,
        totalMilestones: TOTAL,
        nextMilestone: null,
        startDate: "2025-03-10",
        daysSinceStart: 7,
        completedMilestones: [],
      });
      expect(html).toContain("Day 7");
      expect(html).toContain("2025-03-10");
    });
  });
});
