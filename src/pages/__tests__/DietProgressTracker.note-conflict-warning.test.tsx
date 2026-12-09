// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — milestone note conflict warning
 *
 * When the tab regains visibility and the server has a different saved note
 * for the milestone currently being edited, an inline warning is shown below
 * the note editor.  It must:
 *
 *  1. Appear  when applyServerRecord (showToast=true) brings a server note that
 *     differs from the baseline note at the time editing began.
 *  2. NOT appear when the server note matches the editing baseline.
 *  3. Clear when the dismiss (✕) button inside the warning is clicked.
 *  4. Clear when the Save button is clicked.
 *  5. Clear when the ✕ cancel button (closes the editor) is clicked.
 *  6. Clear when Escape is pressed in the note input.
 *  7. NOT appear when the editor is closed (applyServerRecord fires but no
 *     milestone is being edited).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { DietProgressTracker } from "../Dashboard";
import type { Finding } from "../../components/LandingPage";

// ── Constants ─────────────────────────────────────────────────────────────────

const PATIENT_EMAIL = "note-conflict@example.com";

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

const INITIAL_UPDATED_AT = "2025-03-01T08:00:00.000Z";
const NEWER_UPDATED_AT   = "2025-03-01T08:05:00.000Z";

// ── Server record builders ────────────────────────────────────────────────────

function makeServerRecord(
  updatedAt: string,
  week1Note = "",
  week1Completed = false
) {
  return {
    id: "rec-1",
    patient_email: PATIENT_EMAIL,
    start_date: "2025-01-01",
    milestones: {
      week1:      { completed: week1Completed, completedAt: null, note: week1Note },
      weeks2to4:  { completed: false, completedAt: null, note: "" },
      months2to3: { completed: false, completedAt: null, note: "" },
      longTerm:   { completed: false, completedAt: null, note: "" },
    },
    updated_at: updatedAt,
  };
}

// ── fetch response helpers ────────────────────────────────────────────────────

function jsonOk(body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  );
}

/**
 * Build a fetch mock that serves a sequence of GET /api/diet-progress responses.
 * The first call gets responses[0], the second gets responses[1], etc.
 * (The last entry is reused for any additional calls.)
 */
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
      // POST (save) → always succeed
      return jsonOk({ updated_at: NEWER_UPDATED_AT });
    }
    if (u.includes("/api/diet-charts/email-reminders")) {
      return jsonOk({ email_reminders_enabled: true });
    }
    return jsonOk({});
  });
}

// ── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  vi.stubGlobal("localStorage", {
    getItem:    vi.fn(() => null),
    setItem:    vi.fn(),
    removeItem: vi.fn(),
    clear:      vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

// ── Helper: render component and drain initial fetches ────────────────────────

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

// ── Helper: simulate a hidden→visible tab transition and drain fetches ─────────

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

// ── Helper: open the week1 note editor ───────────────────────────────────────
// week1 is always `isActive` in a fresh progress record (no milestones done),
// so its "note" button is always rendered.

async function openNoteEditor() {
  const noteBtn = screen.getByTestId("milestone-note-btn-week1");
  await act(async () => { fireEvent.click(noteBtn); });
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("DietProgressTracker — milestone note conflict warning", () => {

  // 1. Warning appears when server brings a different note while editing ───────
  it("shows the conflict warning when a refocus brings a different server note for the milestone being edited", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT, "")),           // mount
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT,   "Updated note from device B")), // refocus
    ]);

    await renderTracker(fetchMock);
    await openNoteEditor();

    // Warning must NOT be visible before the refocus
    expect(screen.queryByTestId("milestone-note-conflict-week1")).not.toBeInTheDocument();

    await simulateTabRefocus();

    expect(screen.getByTestId("milestone-note-conflict-week1")).toBeInTheDocument();
    expect(screen.getByTestId("milestone-note-conflict-week1")).toHaveTextContent(
      "A newer note from another device exists"
    );
  });

  // 2. Warning does NOT appear when the server note matches the editing baseline
  it("does NOT show the conflict warning when the server note matches the baseline at edit-open time", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT, "")), // mount
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT,   "")), // refocus — same note
    ]);

    await renderTracker(fetchMock);
    await openNoteEditor();
    await simulateTabRefocus();

    expect(screen.queryByTestId("milestone-note-conflict-week1")).not.toBeInTheDocument();
  });

  // 3. Dismiss button clears the warning ─────────────────────────────────────
  it("clears the conflict warning when the dismiss (✕) button inside it is clicked", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT, "")),
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT,   "Remote change")),
    ]);

    await renderTracker(fetchMock);
    await openNoteEditor();
    await simulateTabRefocus();

    expect(screen.getByTestId("milestone-note-conflict-week1")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId("milestone-note-conflict-dismiss-week1"));
    });

    expect(screen.queryByTestId("milestone-note-conflict-week1")).not.toBeInTheDocument();
  });

  // 4. Save clears the warning ────────────────────────────────────────────────
  it("clears the conflict warning when the Save button is clicked", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT, "")),
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT,   "Remote change")),
    ]);

    await renderTracker(fetchMock);
    await openNoteEditor();
    await simulateTabRefocus();

    expect(screen.getByTestId("milestone-note-conflict-week1")).toBeInTheDocument();

    // Click Save (the button adjacent to the note input)
    const saveBtn = screen.getByRole("button", { name: /^save$/i });
    await act(async () => { fireEvent.click(saveBtn); });

    // Editor closes, warning must be gone
    expect(screen.queryByTestId("milestone-note-conflict-week1")).not.toBeInTheDocument();
  });

  // 5. ✕ cancel button clears the warning ────────────────────────────────────
  it("clears the conflict warning when the ✕ cancel button (close editor) is clicked", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT, "")),
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT,   "Remote change")),
    ]);

    await renderTracker(fetchMock);
    await openNoteEditor();
    await simulateTabRefocus();

    expect(screen.getByTestId("milestone-note-conflict-week1")).toBeInTheDocument();

    // The ✕ cancel button closes the editor entirely
    const cancelBtn = screen.getByRole("button", { name: "✕" });
    await act(async () => { fireEvent.click(cancelBtn); });

    expect(screen.queryByTestId("milestone-note-conflict-week1")).not.toBeInTheDocument();
  });

  // 6. Escape key clears the warning ─────────────────────────────────────────
  it("clears the conflict warning when Escape is pressed in the note input", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT, "")),
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT,   "Remote change")),
    ]);

    await renderTracker(fetchMock);
    await openNoteEditor();
    await simulateTabRefocus();

    expect(screen.getByTestId("milestone-note-conflict-week1")).toBeInTheDocument();

    const input = screen.getByTestId("milestone-note-input-week1");
    await act(async () => {
      fireEvent.keyDown(input, { key: "Escape", code: "Escape" });
    });

    expect(screen.queryByTestId("milestone-note-conflict-week1")).not.toBeInTheDocument();
  });

  // 7. Warning does not appear when no milestone is being edited ──────────────
  it("does NOT show the conflict warning when refocus fires while no note editor is open", async () => {
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT, "")),
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT,   "Remote change")),
    ]);

    await renderTracker(fetchMock);
    // Do NOT open the editor — just trigger a refocus
    await simulateTabRefocus();

    expect(screen.queryByTestId("milestone-note-conflict-week1")).not.toBeInTheDocument();
  });

  // 8. Warning does not re-trigger after dismiss on a subsequent same-note refresh
  it("does not re-show the conflict warning on a second refocus that brings the same already-seen server note", async () => {
    // Third GET returns the same note as the second — should not re-warn because
    // applyServerRecord updates editBaselineNoteRef after the first warning.
    const fetchMock = makeFetchMock([
      () => jsonOk(makeServerRecord(INITIAL_UPDATED_AT, "")),
      () => jsonOk(makeServerRecord(NEWER_UPDATED_AT,   "Remote change")),
      () => jsonOk(makeServerRecord("2025-03-01T08:10:00.000Z", "Remote change")), // same note
    ]);

    await renderTracker(fetchMock);
    await openNoteEditor();

    // First refocus → conflict appears
    await simulateTabRefocus();
    expect(screen.getByTestId("milestone-note-conflict-week1")).toBeInTheDocument();

    // Dismiss it
    await act(async () => {
      fireEvent.click(screen.getByTestId("milestone-note-conflict-dismiss-week1"));
    });
    expect(screen.queryByTestId("milestone-note-conflict-week1")).not.toBeInTheDocument();

    // Second refocus with the same note — must NOT re-trigger the warning
    await simulateTabRefocus();
    expect(screen.queryByTestId("milestone-note-conflict-week1")).not.toBeInTheDocument();
  });
});
