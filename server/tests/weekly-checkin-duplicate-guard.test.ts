/**
 * Tests for the weekly check-in cron duplicate-send guard.
 *
 * Scenario: the server restarts mid-Monday and the cron fires again.
 * Patients whose last_checkin_sent_at is within the last 6 days must be
 * skipped; patients with a stale or null timestamp must receive the email
 * and have their timestamp updated afterwards.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mocks (must be declared before importing cron.ts) ───────────────────────
vi.mock("../storage.js", () => ({
  getAllDietChartsWithEmail: vi.fn(),
  getDietProgress: vi.fn(),
  updateLastCheckinSentAt: vi.fn(),
}));

vi.mock("../email.js", () => ({
  sendWeeklyCheckinEmail: vi.fn(),
}));

vi.mock("node-cron", () => ({
  default: { schedule: vi.fn() },
}));

import { runWeeklyCheckins } from "../cron.js";
import {
  getAllDietChartsWithEmail,
  getDietProgress,
  updateLastCheckinSentAt,
} from "../storage.js";
import { sendWeeklyCheckinEmail } from "../email.js";

const DAY_MS = 24 * 60 * 60 * 1000;

function makeChart(overrides: Record<string, unknown> = {}) {
  return {
    id: "chart-1",
    report_id: "report-1",
    patient_name: "Asha Patel",
    patient_email: "asha@example.com",
    chart_data: {},
    email_reminders_enabled: true,
    last_checkin_sent_at: null as Date | null,
    created_at: new Date("2026-07-01T00:00:00Z"),
    updated_at: new Date("2026-07-01T00:00:00Z"),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getDietProgress).mockResolvedValue(null);
  vi.mocked(updateLastCheckinSentAt).mockResolvedValue(undefined);
  vi.mocked(sendWeeklyCheckinEmail).mockResolvedValue({ success: true } as any);
});

describe("weekly check-in duplicate-send guard", () => {
  it("skips a patient whose last_checkin_sent_at is within the last 6 days", async () => {
    const recent = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago (mid-Monday restart)
    vi.mocked(getAllDietChartsWithEmail).mockResolvedValue([
      makeChart({ last_checkin_sent_at: recent }),
    ] as any);

    await runWeeklyCheckins();

    expect(sendWeeklyCheckinEmail).not.toHaveBeenCalled();
    expect(updateLastCheckinSentAt).not.toHaveBeenCalled();
  });

  it("skips at the boundary just inside the 6-day window", async () => {
    const justInside = new Date(Date.now() - (6 * DAY_MS - 60 * 1000)); // 6 days minus 1 minute
    vi.mocked(getAllDietChartsWithEmail).mockResolvedValue([
      makeChart({ last_checkin_sent_at: justInside }),
    ] as any);

    await runWeeklyCheckins();

    expect(sendWeeklyCheckinEmail).not.toHaveBeenCalled();
  });

  it("sends when last_checkin_sent_at is null and updates the timestamp", async () => {
    vi.mocked(getAllDietChartsWithEmail).mockResolvedValue([
      makeChart({ last_checkin_sent_at: null }),
    ] as any);

    await runWeeklyCheckins();

    expect(sendWeeklyCheckinEmail).toHaveBeenCalledTimes(1);
    expect(sendWeeklyCheckinEmail).toHaveBeenCalledWith(
      "asha@example.com",
      "Asha Patel",
      expect.any(Object)
    );
    expect(updateLastCheckinSentAt).toHaveBeenCalledTimes(1);
    const [chartId, sentAt] = vi.mocked(updateLastCheckinSentAt).mock.calls[0];
    expect(chartId).toBe("chart-1");
    expect(sentAt).toBeInstanceOf(Date);
    expect(Math.abs(Date.now() - (sentAt as Date).getTime())).toBeLessThan(10_000);
  });

  it("sends when last_checkin_sent_at is stale (7 days old) and updates the timestamp", async () => {
    const stale = new Date(Date.now() - 7 * DAY_MS);
    vi.mocked(getAllDietChartsWithEmail).mockResolvedValue([
      makeChart({ last_checkin_sent_at: stale }),
    ] as any);

    await runWeeklyCheckins();

    expect(sendWeeklyCheckinEmail).toHaveBeenCalledTimes(1);
    expect(updateLastCheckinSentAt).toHaveBeenCalledWith("chart-1", expect.any(Date));
  });

  it("does not update the timestamp when the email send fails", async () => {
    vi.mocked(sendWeeklyCheckinEmail).mockResolvedValue({
      success: false,
      error: "no email service",
    } as any);
    vi.mocked(getAllDietChartsWithEmail).mockResolvedValue([
      makeChart({ last_checkin_sent_at: null }),
    ] as any);

    await runWeeklyCheckins();

    expect(updateLastCheckinSentAt).not.toHaveBeenCalled();
  });

  it("processes a mixed batch: skips recent, sends stale/null", async () => {
    const recent = new Date(Date.now() - 1 * DAY_MS);
    const stale = new Date(Date.now() - 8 * DAY_MS);
    vi.mocked(getAllDietChartsWithEmail).mockResolvedValue([
      makeChart({ id: "c-recent", patient_email: "recent@example.com", last_checkin_sent_at: recent }),
      makeChart({ id: "c-stale", patient_email: "stale@example.com", last_checkin_sent_at: stale }),
      makeChart({ id: "c-null", patient_email: "fresh@example.com", last_checkin_sent_at: null }),
    ] as any);

    await runWeeklyCheckins();

    const sentTo = vi.mocked(sendWeeklyCheckinEmail).mock.calls.map((c) => c[0]);
    expect(sentTo).toEqual(["stale@example.com", "fresh@example.com"]);
    const updatedIds = vi.mocked(updateLastCheckinSentAt).mock.calls.map((c) => c[0]);
    expect(updatedIds).toEqual(["c-stale", "c-null"]);
  });
});
