// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — cross-device sync toast
 *
 * The "Progress updated from another device" toast (data-testid="sync-toast")
 * must:
 *  1. NOT appear during the initial mount fetch (applyServerRecord called
 *     without showToast).
 *  2. Appear when the tab regains visibility and the server has a newer
 *     updated_at than the client last saw.
 *  3. Auto-dismiss after ~4 s.
 *  4. Be dismissible via the button (data-testid="sync-toast-dismiss").
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { DietProgressTracker } from "../Dashboard";
import type { Finding } from "../../components/LandingPage";

const PATIENT_EMAIL = "sync-toast@example.com";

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

const INITIAL_UPDATED_AT = "2025-01-01T10:00:00.000Z";
const NEWER_UPDATED_AT = "2025-01-01T10:05:00.000Z"; // "future" relative to initial

function makeServerRecord(updatedAt: string, week1Completed = false) {
  return {
    id: "rec-1",
    patient_email: PATIENT_EMAIL,
    start_date: "2025-01-01",
    milestones: {
      week1: { completed: week1Completed, completedAt: week1Completed ? "2025-01-01" : null, note: "" },
      weeks2to4: { completed: false, completedAt: null, note: "" },
      months2to3: { completed: false, completedAt: null, note: "" },
      longTerm: { completed: false, completedAt: null, note: "" },
    },
    updated_at: updatedAt,
  };
}

function jsonOk(body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  );
}

// Fetch mock: GET /api/diet-progress serves records from a queue so the mount
// fetch and the visibilitychange re-fetch can return different updated_at values.
function makeFetchMock(getResponses: Array<() => Promise<Response>>) {
  let getCount = 0;
  return vi.fn((url: string, options?: RequestInit) => {
    const u = String(url);
    if (u.includes("/api/diet-progress")) {
      if (!options?.method || options.method === "GET") {
        const responder = getResponses[Math.min(getCount, getResponses.length - 1)];
        getCount++;
        return responder();
      }
      return jsonOk({ updated_at: INITIAL_UPDATED_AT });
    }
    if (u.includes("/api/diet-charts/email-reminders")) {
      return jsonOk({ email_reminders_enabled: true });
    }
    return jsonOk({});
  });
}

beforeEach(() => {
  vi.stubGlobal("localStorage", {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

async function renderTracker(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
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

// Fire a hidden → visible transition on document
async function simulateTabRefocus() {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => "hidden",
  });
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => "visible",
  });
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await act(async () => {}); // drain fetch micro-tasks
}

describe("DietProgressTracker — cross-device sync toast", () => {
  it("does NOT show the sync toast on the initial mount fetch", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT)),
    ]);

    await renderTracker(fetchMock);

    // Mount fetch applied the server record...
    expect(
      fetchMock.mock.calls.some(
        ([url, opts]: [string, RequestInit?]) =>
          String(url).includes("/api/diet-progress") && (!opts?.method || opts.method === "GET")
      )
    ).toBe(true);
    // ...but no toast rendered.
    expect(screen.queryByTestId("sync-toast")).not.toBeInTheDocument();
  });

  it("shows the sync toast when the tab regains visibility and the server has a newer updated_at", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT)), // mount
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT, true)), // refocus — newer
    ]);

    await renderTracker(fetchMock);
    expect(screen.queryByTestId("sync-toast")).not.toBeInTheDocument();

    await simulateTabRefocus();

    expect(screen.getByTestId("sync-toast")).toBeInTheDocument();
    expect(screen.getByTestId("sync-toast")).toHaveTextContent(
      "Progress updated from another device"
    );
  });

  it("does NOT show the toast on refocus when the server record is not newer", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT)), // mount already has latest
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT)), // refocus — older
    ]);

    await renderTracker(fetchMock);
    await simulateTabRefocus();

    expect(screen.queryByTestId("sync-toast")).not.toBeInTheDocument();
  });

  it("auto-dismisses the sync toast after ~4 seconds", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT)),
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT)),
    ]);

    await renderTracker(fetchMock);
    await simulateTabRefocus();
    expect(screen.getByTestId("sync-toast")).toBeInTheDocument();

    // The 4 s dismissal timer was scheduled with real timers when the toast
    // appeared, so wait for it with real time (waitFor polls until removal).
    await waitFor(
      () => expect(screen.queryByTestId("sync-toast")).not.toBeInTheDocument(),
      { timeout: 5000 }
    );
  }, 10000);

  it("dismisses the sync toast when the dismiss button is clicked", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT)),
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT)),
    ]);

    await renderTracker(fetchMock);
    await simulateTabRefocus();
    expect(screen.getByTestId("sync-toast")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("sync-toast-dismiss"));

    expect(screen.queryByTestId("sync-toast")).not.toBeInTheDocument();
  });

  it("shows the sync toast when a save is rejected with 409 and the server record is applied", async () => {
    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      const u = String(url);
      if (u.includes("/api/diet-progress")) {
        if (!options?.method || options.method === "GET") {
          return jsonOk(makeServerRecord(INITIAL_UPDATED_AT));
        }
        // POST → conflict: another device saved newer data
        return Promise.resolve(
          new Response(JSON.stringify(makeServerRecord(NEWER_UPDATED_AT, true)), {
            status: 409,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (u.includes("/api/diet-charts/email-reminders")) {
        return jsonOk({ email_reminders_enabled: true });
      }
      return jsonOk({});
    });

    await renderTracker(fetchMock);
    expect(screen.queryByTestId("sync-toast")).not.toBeInTheDocument();

    const week1Btn = await screen.findByTestId("milestone-checkbox-week1");
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    expect(screen.getByTestId("sync-toast")).toBeInTheDocument();
  });
});
