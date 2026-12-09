// @vitest-environment jsdom
/**
 * Integration tests: the cross-component localStorage handshake between
 * DietChartModal (writer) and DietProgressTracker (reader).
 *
 * DietChartModal persists the AI-generated recovery timeline under
 * `kb_diet_recovery_timeline_${email}` after a diet chart is generated.
 * DietProgressTracker reads that key on mount and renders a personalised
 * tip on each of the four milestone cards.
 *
 *  1. After generating a diet chart via the modal, the Dashboard tracker
 *     shows a non-empty personalised tip on all four milestone cards.
 *  2. When no diet chart has been generated, milestone cards show only the
 *     generic sublabels — no tip is rendered.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import { DietProgressTracker, RECOVERY_MILESTONES } from "../Dashboard";
import DietChartModal from "../../components/DietChartModal";
import type { Finding, AnalysisResults } from "../../components/LandingPage";
import { sensitiveSessionStorage as localStorage } from "../../privacy/storage";

// ── Shared constants ──────────────────────────────────────────────────────────

const PATIENT_EMAIL = "patient@example.com";
const TIMELINE_KEY = `kb_diet_recovery_timeline_${PATIENT_EMAIL}`;

const RECOVERY_TIMELINE = {
  week1: "Cut fried snacks and add 30 minutes of walking daily.",
  weeks2to4: "Introduce oats and methi to lower LDL steadily.",
  months2to3: "Book a repeat lipid profile to measure improvement.",
  longTerm: "Maintain the diet; LDL should stay under 100 mg/dL.",
};

const ABNORMAL_FINDINGS: Finding[] = [
  {
    id: "f1",
    parameter: "LDL Cholesterol",
    value: "180 mg/dL",
    normalRange: "< 100 mg/dL",
    status: "warning",
    explanation: "LDL is elevated.",
    precautions: [],
    diet: [],
    risks: [],
    futureAnalysis: "",
  },
];

const ANALYSIS_RESULTS: AnalysisResults = {
  patientName: "Test Patient",
  reportType: "Lipid Profile",
  findings: ABNORMAL_FINDINGS,
} as AnalysisResults;

const DIET_CHART_RESPONSE = {
  allNormal: false,
  targetedConditions: ["High LDL Cholesterol"],
  overview: "A heart-healthy plan targeting elevated LDL.",
  duration: "3 months",
  dailyCalories: "1800 kcal",
  waterIntake: "2.5 L",
  meals: {
    breakfast: { time: "8:00 AM", foods: ["Oats porridge", "Walnuts"] },
  },
  foodBenefits: [],
  recoveryTimeline: RECOVERY_TIMELINE,
  avoidFoods: [],
  supplements: [],
  specialNotes: [],
};

// ── fetch stub ────────────────────────────────────────────────────────────────

function jsonOk(body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  );
}

function stubFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/privacy/me")) {
        return jsonOk({ consentActive: true });
      }
      if (urlStr.includes("/api/diet-chart") && !urlStr.includes("/api/diet-charts")) {
        return jsonOk(DIET_CHART_RESPONSE);
      }
      if (urlStr.includes("/api/diet-charts/email-reminders")) {
        return jsonOk({ email_reminders_enabled: true });
      }
      if (urlStr.includes("/api/diet-progress")) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: "not found" }), { status: 404 })
        );
      }
      return jsonOk({});
    })
  );
}

// ── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  sessionStorage.clear();
  stubFetch();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  sessionStorage.clear();
});

async function renderTracker() {
  await act(async () => {
    render(
      <DietProgressTracker
        email={PATIENT_EMAIL}
        abnormalCount={ABNORMAL_FINDINGS.length}
        abnormalFindings={ABNORMAL_FINDINGS}
      />
    );
  });
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("DietChartModal → DietProgressTracker recovery-tip handshake", () => {
  it("uses the signed-in email when the stored email is missing and updates all mounted milestones", async () => {
    expect(localStorage.getItem("kb_user_email")).toBeNull();
    await renderTracker();
    const modal = render(
      <DietChartModal results={ANALYSIS_RESULTS} userEmail={PATIENT_EMAIL} onClose={() => {}} reportId="report-1" />
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId("button-generate-diet"));
    });
    expect(JSON.parse(localStorage.getItem(TIMELINE_KEY)!)).toEqual(RECOVERY_TIMELINE);
    const saveCall = vi.mocked(fetch).mock.calls.find(([url]) => url === "/api/diet-charts");
    expect(JSON.parse(saveCall![1]!.body as string).patientEmail).toBe(PATIENT_EMAIL);
    expect(screen.queryByText(/couldn't save its personalised tips/)).not.toBeInTheDocument();
    modal.unmount();
    for (const ms of RECOVERY_MILESTONES) {
      expect(screen.getByText(RECOVERY_TIMELINE[ms.id])).toBeInTheDocument();
    }
  });

  it("prefers the signed-in email over a stale stored email", async () => {
    localStorage.setItem("kb_user_email", "previous@example.com");
    render(<DietChartModal results={ANALYSIS_RESULTS} userEmail={PATIENT_EMAIL} onClose={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("button-generate-diet"));
    });
    expect(JSON.parse(localStorage.getItem(TIMELINE_KEY)!)).toEqual(RECOVERY_TIMELINE);
    expect(localStorage.getItem("kb_diet_recovery_timeline_previous@example.com")).toBeNull();
  });

  it("keeps the plan visible and explains that tips weren't saved when no email is available", async () => {
    render(<DietChartModal results={ANALYSIS_RESULTS} onClose={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("button-generate-diet"));
    });
    expect(screen.getByRole("status").textContent).toContain("couldn't save its personalised tips");
    expect(screen.getByText(DIET_CHART_RESPONSE.overview)).toBeInTheDocument();
    expect(localStorage.getItem("kb_diet_recovery_timeline_")).toBeNull();
    expect(localStorage.getItem("kb_diet_recovery_timeline_undefined")).toBeNull();
  });

  it("shows the notice when browser storage silently refuses the timeline write", async () => {
    const setItem = vi.spyOn(localStorage, "setItem").mockImplementation(() => {});
    try {
      render(<DietChartModal results={ANALYSIS_RESULTS} userEmail={PATIENT_EMAIL} onClose={() => {}} />);
      await act(async () => {
        fireEvent.click(screen.getByTestId("button-generate-diet"));
      });
      expect(screen.getByRole("status").textContent).toContain("couldn't save its personalised tips");
      expect(screen.getByText(DIET_CHART_RESPONSE.overview)).toBeInTheDocument();
    } finally {
      setItem.mockRestore();
    }
  });

  it.each([false, true])("updates a mounted tracker after generation (existing tips: %s), without a reload", async (hasExistingTips) => {
    localStorage.setItem("kb_user_email", PATIENT_EMAIL);
    const oldTimeline = Object.fromEntries(
      RECOVERY_MILESTONES.map(ms => [ms.id, `Previous tip for ${ms.id}`])
    );
    if (hasExistingTips) localStorage.setItem(TIMELINE_KEY, JSON.stringify(oldTimeline));
    await renderTracker();

    const modal = render(<DietChartModal results={ANALYSIS_RESULTS} onClose={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("button-generate-diet"));
    });
    // Unmount only the modal: the tracker must update in place, not on remount.
    modal.unmount();
    for (const ms of RECOVERY_MILESTONES) {
      expect(screen.getByText(RECOVERY_TIMELINE[ms.id])).toBeInTheDocument();
      expect(screen.queryByText(oldTimeline[ms.id])).not.toBeInTheDocument();
    }
  });

  it("ignores update notifications for a different patient", async () => {
    localStorage.setItem(TIMELINE_KEY, JSON.stringify(RECOVERY_TIMELINE));
    await renderTracker();
    localStorage.setItem(TIMELINE_KEY, JSON.stringify({ ...RECOVERY_TIMELINE, week1: "Unrelated tip" }));
    act(() => {
      window.dispatchEvent(new CustomEvent("kb-recovery-timeline-updated", {
        detail: { email: "other@example.com" },
      }));
    });
    expect(screen.getByText(RECOVERY_TIMELINE.week1)).toBeInTheDocument();
    expect(screen.queryByText("Unrelated tip")).not.toBeInTheDocument();
  });

  it("removes its same-tab update listener on unmount", async () => {
    const removeListener = vi.spyOn(window, "removeEventListener");
    await renderTracker();
    cleanup();
    expect(removeListener).toHaveBeenCalledWith("kb-recovery-timeline-updated", expect.any(Function));
    removeListener.mockRestore();
  });

  it("shows a non-empty personalised tip on all four milestone cards after a diet chart is generated", async () => {
    // The modal reads the patient's email from localStorage when persisting
    localStorage.setItem("kb_user_email", PATIENT_EMAIL);

    // Step 1: generate the diet chart in the modal
    render(
      <DietChartModal results={ANALYSIS_RESULTS} onClose={() => {}} reportId="report-1" />
    );
    const generateBtn = await screen.findByTestId("button-generate-diet");
    await act(async () => {
      fireEvent.click(generateBtn);
    });

    // The modal must have written the timeline to the shared localStorage key
    const stored = localStorage.getItem(TIMELINE_KEY);
    expect(stored).not.toBeNull();
    expect(JSON.parse(stored!)).toEqual(RECOVERY_TIMELINE);

    cleanup();

    // Step 2: open the Dashboard tracker and check every milestone card
    await renderTracker();

    expect(RECOVERY_MILESTONES).toHaveLength(4);
    for (const ms of RECOVERY_MILESTONES) {
      const tip = RECOVERY_TIMELINE[ms.id as keyof typeof RECOVERY_TIMELINE];
      expect(tip.trim().length).toBeGreaterThan(0);
      // The personalised tip text must be rendered on the card
      expect(screen.getByText(tip)).toBeInTheDocument();
      // The generic sublabel is still present alongside it
      expect(screen.getByText(ms.sublabel)).toBeInTheDocument();
    }
  });

  it("shows only the generic sublabels (no tips) when no diet chart has been generated", async () => {
    // No timeline key in localStorage — fresh patient
    await renderTracker();

    for (const ms of RECOVERY_MILESTONES) {
      expect(screen.getByText(ms.sublabel)).toBeInTheDocument();
      const tip = RECOVERY_TIMELINE[ms.id as keyof typeof RECOVERY_TIMELINE];
      expect(screen.queryByText(tip)).not.toBeInTheDocument();
    }
    // No tip markers ("💡" prefix spans) are rendered at all
    expect(screen.queryAllByText(/💡/)).toHaveLength(0);
  });
});
