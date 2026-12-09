// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — concurrent two-device milestone sync
 *
 * Strategy: the server uses an optimistic-lock on `updated_at`.
 *   POST /api/diet-progress { clientUpdatedAt: "<last-known-ts>" }
 *   → 200  if updated_at on the DB row still equals clientUpdatedAt (or no row yet)
 *   → 409  if the row has been updated by another device since clientUpdatedAt
 *         body contains the current server record so the losing device can reconcile
 *
 * Scenarios tested
 * ─────────────────
 *  1. First device wins — its POST returns 200 and serverUpdatedAtRef advances
 *     so the next save uses the new token, not the stale one.
 *  2. Second device (same clientUpdatedAt) loses — its POST gets 409; the
 *     component reconciles by applying the server record returned in the 409 body.
 *  3. After a 409 reconciliation the component carries the refreshed token from
 *     the 409 body into the next save.
 *  4. Rapid sequential saves each advance the token — the second save sends the
 *     updated_at received from the first save's 200 response.
 *  5. First-ever save (no existing row) sends clientUpdatedAt: null and succeeds.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { DietProgressTracker } from "../Dashboard";
import type { Finding } from "../../components/LandingPage";

// ── Shared constants ──────────────────────────────────────────────────────────

const PATIENT_EMAIL = "concurrent@example.com";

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

const SERVER_UPDATED_AT_V2 = "2025-01-01T10:00:01.000Z"; // after device A wins
const SERVER_UPDATED_AT_V3 = "2025-01-01T10:00:02.000Z"; // after subsequent save

// Builds a minimal server DietProgressRecord
function makeServerRecord(updatedAt: string, week1Completed = false) {
  return {
    id: "rec-1",
    patient_email: PATIENT_EMAIL,
    start_date: "2025-01-01",
    milestones: {
      week1:      { completed: week1Completed, completedAt: week1Completed ? "2025-01-01" : null, note: "" },
      weeks2to4:  { completed: false, completedAt: null, note: "" },
      months2to3: { completed: false, completedAt: null, note: "" },
      longTerm:   { completed: false, completedAt: null, note: "" },
    },
    updated_at: updatedAt,
  };
}

// ── fetch response helpers ─────────────────────────────────────────────────────

function jsonOk(body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  );
}

function jsonErr(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    })
  );
}

// ── Setup / teardown ──────────────────────────────────────────────────────────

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
});

// ── Helper: render and wait for mount fetches to complete ─────────────────────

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

// ── Helper: build a standard fetch mock for diet-progress + email-reminders ──

function makeFetchMock(
  onDietProgressPost: (body: Record<string, unknown>, callIndex: number) => Promise<Response>
) {
  let postCount = 0;
  return vi.fn((url: string, options?: RequestInit) => {
    const u = String(url);
    if (u.includes("/api/diet-progress")) {
      if (!options?.method || options.method === "GET") {
        return jsonErr(404, { error: "No progress record found" });
      }
      const body = JSON.parse(options.body as string) as Record<string, unknown>;
      return onDietProgressPost(body, postCount++);
    }
    if (u.includes("/api/diet-charts/email-reminders")) {
      return jsonOk({ email_reminders_enabled: true });
    }
    return jsonOk({});
  });
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("DietProgressTracker — concurrent two-device milestone sync", () => {

  // ── 1. Winning device POST returns 200, serverUpdatedAtRef advances ────────
  it("first POST (no prior token) returns 200; the next save sends the updated_at from that response", async () => {
    const sentTokens: Array<string | null> = [];

    const fetchMock = makeFetchMock(async (body, idx) => {
      sentTokens.push((body.clientUpdatedAt as string | null) ?? null);
      const nextUpdatedAt = idx === 0 ? SERVER_UPDATED_AT_V2 : SERVER_UPDATED_AT_V3;
      return jsonOk(makeServerRecord(nextUpdatedAt));
    });

    await renderTracker(fetchMock);

    const week1Btn = await screen.findByTestId("milestone-checkbox-week1");

    // Save #1 — first-ever, no token
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    // Save #2 — must carry token from save #1 response
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    expect(sentTokens).toHaveLength(2);
    expect(sentTokens[0]).toBeNull();                   // no prior token on first save
    expect(sentTokens[1]).toBe(SERVER_UPDATED_AT_V2);   // V2 token from first response
  });

  // ── 2. Losing device POST 409 → component reconciles with server record ───
  it("applies the server record from a 409 response, overwriting the local optimistic update", async () => {
    // Server already has week1=completed (device A won).  Device B tries to
    // un-check week1 and receives a 409 with the server's current state.
    const serverRecord = makeServerRecord(SERVER_UPDATED_AT_V2, true /* week1 done */);

    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      const u = String(url);
      if (u.includes("/api/diet-progress")) {
        if (!options?.method || options.method === "GET") {
          return jsonOk(serverRecord); // device B sees device A's committed state on mount
        }
        // Any POST from device B is stale → 409
        return jsonErr(409, serverRecord);
      }
      if (u.includes("/api/diet-charts/email-reminders")) {
        return jsonOk({ email_reminders_enabled: true });
      }
      return jsonOk({});
    });

    await renderTracker(fetchMock);

    // After mount the component must reflect the server record: week1 = completed
    const week1Btn = await screen.findByTestId("milestone-checkbox-week1");
    await waitFor(() => {
      expect(week1Btn).toHaveAttribute("title", "Mark incomplete");
    });

    // Device B toggles week1 off — POST fires and gets 409
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    // After 409 reconciliation the server wins: week1 must still be completed
    await waitFor(() => {
      expect(week1Btn).toHaveAttribute("title", "Mark incomplete");
    });
  });

  // ── 3. Token from 409 body is used on the very next save ─────────────────
  it("carries the updated_at from the 409 body into the next POST after reconciliation", async () => {
    const serverRecordV2 = makeServerRecord(SERVER_UPDATED_AT_V2, true);

    const sentTokens: Array<string | null> = [];
    let postCount = 0;

    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      const u = String(url);
      if (u.includes("/api/diet-progress")) {
        if (!options?.method || options.method === "GET") {
          return jsonOk(serverRecordV2);
        }
        const body = JSON.parse(options.body as string) as Record<string, unknown>;
        sentTokens.push((body.clientUpdatedAt as string | null) ?? null);
        postCount += 1;
        if (postCount === 1) {
          // First post → 409, return V2 record
          return jsonErr(409, serverRecordV2);
        }
        // Second post → 200 with V3
        return jsonOk(makeServerRecord(SERVER_UPDATED_AT_V3));
      }
      if (u.includes("/api/diet-charts/email-reminders")) {
        return jsonOk({ email_reminders_enabled: true });
      }
      return jsonOk({});
    });

    await renderTracker(fetchMock);

    const week2Btn = await screen.findByTestId("milestone-checkbox-weeks2to4");

    // POST #1 → 409 → reconcile
    await act(async () => { fireEvent.click(week2Btn); });
    await act(async () => {});

    // POST #2 → 200
    await act(async () => { fireEvent.click(week2Btn); });
    await act(async () => {});

    expect(postCount).toBe(2);
    // After reconciliation the component must send the server's V2 token
    expect(sentTokens[1]).toBe(SERVER_UPDATED_AT_V2);
  });

  // ── 4. Rapid sequential saves each advance the token ─────────────────────
  it("each successive save sends the updated_at returned by the previous successful response", async () => {
    const sentTokens: Array<string | null> = [];
    const serverTimestamps = [SERVER_UPDATED_AT_V2, SERVER_UPDATED_AT_V3];
    let postCount = 0;

    const fetchMock = makeFetchMock(async (body) => {
      sentTokens.push((body.clientUpdatedAt as string | null) ?? null);
      const ts = serverTimestamps[postCount] ?? SERVER_UPDATED_AT_V3;
      postCount += 1;
      return jsonOk(makeServerRecord(ts));
    });

    await renderTracker(fetchMock);

    const week1Btn = await screen.findByTestId("milestone-checkbox-week1");

    // Save #1
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    // Save #2
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    expect(postCount).toBe(2);
    expect(sentTokens[0]).toBeNull();                 // first-ever: no prior token
    expect(sentTokens[1]).toBe(SERVER_UPDATED_AT_V2); // carries token from save #1
  });

  // ── 5. First-ever save sends null clientUpdatedAt and succeeds ────────────
  it("sends clientUpdatedAt: null on the very first save (no existing server row)", async () => {
    let capturedBody: Record<string, unknown> | null = null;

    const fetchMock = makeFetchMock(async (body) => {
      capturedBody = body;
      return jsonOk(makeServerRecord(SERVER_UPDATED_AT_V2));
    });

    await renderTracker(fetchMock);

    const week1Btn = await screen.findByTestId("milestone-checkbox-week1");
    await act(async () => { fireEvent.click(week1Btn); });
    await act(async () => {});

    expect(capturedBody).not.toBeNull();
    expect((capturedBody as unknown as Record<string, unknown>).clientUpdatedAt).toBeNull();
  });
});
