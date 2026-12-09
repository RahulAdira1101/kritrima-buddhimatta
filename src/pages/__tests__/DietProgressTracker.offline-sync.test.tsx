// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — offline queue and online retry
 *
 * Scenarios tested
 * ─────────────────
 *  1. A failed POST (network error) queues the progress in localStorage and
 *     shows the pending-sync indicator to the patient.
 *  2. When the browser fires the `online` event the queued progress is
 *     retried and the indicator disappears after the retry succeeds.
 *  3. The retry POST sends the correct milestone data from the queued payload.
 *  4. If the retry also fails the indicator stays visible.
 *  5. On mount, if localStorage already contains a pending-sync entry (from a
 *     previous offline session), the indicator is shown immediately.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { DietProgressTracker } from "../Dashboard";
import type { Finding } from "../../components/LandingPage";

// ── Constants ─────────────────────────────────────────────────────────────────

const PATIENT_EMAIL = "offline-test@example.com";
const PENDING_KEY   = `kb_diet_progress_pending_${PATIENT_EMAIL}`;
const SERVER_TS     = "2025-06-01T12:00:00.000Z";

const ABNORMAL_FINDINGS: Finding[] = [
  {
    id: "f1",
    parameter: "Hemoglobin",
    value: "9 g/dL",
    normalRange: "12–17 g/dL",
    status: "warning",
    explanation: "Low hemoglobin.",
    precautions: [],
    diet: [],
    risks: [],
    futureAnalysis: "",
  },
];

// ── localStorage stub ─────────────────────────────────────────────────────────

let localStorageStore: Record<string, string> = {};

const localStorageMock = {
  getItem:    vi.fn((key: string) => localStorageStore[key] ?? null),
  setItem:    vi.fn((key: string, value: string) => { localStorageStore[key] = value; }),
  removeItem: vi.fn((key: string) => { delete localStorageStore[key]; }),
  clear:      vi.fn(() => { localStorageStore = {}; }),
};

// ── fetch response helpers ────────────────────────────────────────────────────

function jsonOk(body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  );
}

function networkError(): Promise<Response> {
  return Promise.reject(new TypeError("Failed to fetch"));
}

// ── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  localStorageStore = {};
  vi.stubGlobal("localStorage", localStorageMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

// ── Render helper ─────────────────────────────────────────────────────────────

async function renderTracker(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(fetchImpl));
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <DietProgressTracker
        email={PATIENT_EMAIL}
        abnormalCount={ABNORMAL_FINDINGS.length}
        abnormalFindings={ABNORMAL_FINDINGS}
      />
    );
  });
  await act(async () => {}); // drain micro-task queue
  return result;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("DietProgressTracker — offline queue and online retry", () => {

  // ── 1. Failed POST shows the pending-sync indicator ──────────────────────
  it("shows the pending-sync indicator when a POST fails due to a network error", async () => {
    const fetchImpl = (url: string, init?: RequestInit) => {
      if (url.includes("/api/diet-charts/email-reminders")) return jsonOk({ email_reminders_enabled: true });
      if (url.includes("/api/diet-progress") && init?.method === "POST") return networkError();
      // GET returns 404 (no prior record)
      return Promise.resolve(new Response(JSON.stringify({ error: "not found" }), { status: 404 }));
    };

    await renderTracker(fetchImpl);

    // Toggle a milestone — this triggers syncToServer which will fail
    const week1Btn = await screen.findByTestId("milestone-checkbox-week1");
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    // The pending-sync indicator must be visible
    await waitFor(() => {
      expect(screen.getByTestId("pending-sync-indicator")).toBeInTheDocument();
    });
  });

  // ── 2. Online event retries the POST and clears the indicator ────────────
  it("retries the queued POST when the browser fires the online event and clears the indicator", async () => {
    let postCount = 0;
    const fetchImpl = (url: string, init?: RequestInit) => {
      if (url.includes("/api/diet-charts/email-reminders")) return jsonOk({ email_reminders_enabled: true });
      if (url.includes("/api/diet-progress") && init?.method === "POST") {
        postCount += 1;
        // First attempt fails (offline); second attempt succeeds
        if (postCount === 1) return networkError();
        return jsonOk({ updated_at: SERVER_TS });
      }
      return Promise.resolve(new Response(JSON.stringify({ error: "not found" }), { status: 404 }));
    };

    await renderTracker(fetchImpl);

    // Toggle milestone — first POST fails
    const week1Btn = await screen.findByTestId("milestone-checkbox-week1");
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    // Indicator must be showing
    await waitFor(() => {
      expect(screen.getByTestId("pending-sync-indicator")).toBeInTheDocument();
    });

    // Simulate the browser going back online — triggers flush
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await act(async () => {});

    // After successful retry the indicator must disappear
    await waitFor(() => {
      expect(screen.queryByTestId("pending-sync-indicator")).not.toBeInTheDocument();
    });

    // Two POSTs were made: the original (failed) + the retry
    expect(postCount).toBe(2);
  });

  // ── 3. Retry sends the correct milestone data ─────────────────────────────
  it("sends the queued milestone data in the retry POST body", async () => {
    let retryBody: Record<string, unknown> | null = null;
    let postCount = 0;
    const fetchImpl = (url: string, init?: RequestInit) => {
      if (url.includes("/api/diet-charts/email-reminders")) return jsonOk({ email_reminders_enabled: true });
      if (url.includes("/api/diet-progress") && init?.method === "POST") {
        postCount += 1;
        if (postCount === 1) return networkError();
        retryBody = JSON.parse(init!.body as string) as Record<string, unknown>;
        return jsonOk({ updated_at: SERVER_TS });
      }
      return Promise.resolve(new Response(JSON.stringify({ error: "not found" }), { status: 404 }));
    };

    await renderTracker(fetchImpl);

    // Mark week1 complete
    const week1Btn = await screen.findByTestId("milestone-checkbox-week1");
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    // Fire online event
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await act(async () => {});

    // The retry body must include the milestone that was toggled
    expect(retryBody).not.toBeNull();
    const milestones = (retryBody as unknown as Record<string, unknown>).milestones as Record<string, { completed: boolean }>;
    expect(milestones.week1.completed).toBe(true);
    expect((retryBody as unknown as Record<string, unknown>).email).toBe(PATIENT_EMAIL);
  });

  // ── 4. Indicator stays when the retry also fails ──────────────────────────
  it("keeps the pending-sync indicator if the retry POST also fails", async () => {
    const fetchImpl = (url: string, init?: RequestInit) => {
      if (url.includes("/api/diet-charts/email-reminders")) return jsonOk({ email_reminders_enabled: true });
      if (url.includes("/api/diet-progress") && init?.method === "POST") return networkError();
      return Promise.resolve(new Response(JSON.stringify({ error: "not found" }), { status: 404 }));
    };

    await renderTracker(fetchImpl);

    const week1Btn = await screen.findByTestId("milestone-checkbox-week1");
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    await waitFor(() => {
      expect(screen.getByTestId("pending-sync-indicator")).toBeInTheDocument();
    });

    // Retry also fails
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await act(async () => {});

    // Indicator must still be visible
    await waitFor(() => {
      expect(screen.getByTestId("pending-sync-indicator")).toBeInTheDocument();
    });
  });

  // ── 5. Indicator shown on mount when a pending entry exists in localStorage
  it("shows the pending-sync indicator on mount when localStorage already has a queued entry", async () => {
    // Pre-populate localStorage as if a previous offline session queued a sync
    localStorageStore[PENDING_KEY] = JSON.stringify({
      startDate: "2025-06-01",
      milestones: {
        week1:      { completed: true,  completedAt: "2025-06-01", note: "" },
        weeks2to4:  { completed: false, completedAt: null,         note: "" },
        months2to3: { completed: false, completedAt: null,         note: "" },
        longTerm:   { completed: false, completedAt: null,         note: "" },
      },
    });

    const fetchImpl = (url: string, init?: RequestInit) => {
      if (url.includes("/api/diet-charts/email-reminders")) return jsonOk({ email_reminders_enabled: true });
      // All POSTs hang indefinitely so the indicator stays during the test
      if (url.includes("/api/diet-progress") && init?.method === "POST") return new Promise<Response>(() => {});
      return Promise.resolve(new Response(JSON.stringify({ error: "not found" }), { status: 404 }));
    };

    await renderTracker(fetchImpl);

    // Indicator must be visible immediately (initialised from localStorage)
    expect(screen.getByTestId("pending-sync-indicator")).toBeInTheDocument();
  });
});
