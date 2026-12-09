// @vitest-environment jsdom
/**
 * Frontend component tests for the email-prompt retry behaviour in DietChartModal.
 *
 * Scenario under test:
 *   1. The diet chart is generated successfully.
 *   2. The patient opens the email prompt and submits a mismatched / wrong address.
 *   3. The API returns a 403 (or 500) error.
 *   4. The modal shows the error message but keeps the prompt open and the input editable.
 *   5. The patient corrects the address and resubmits — this time the API returns 200.
 *   6. The success message is shown and the prompt eventually closes.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import DietChartModal from "../DietChartModal";
import type { AnalysisResults } from "../LandingPage";

// ── Minimal props ─────────────────────────────────────────────────────────────
const REPORT_ID = "test-report-123";
const PATIENT_EMAIL = "patient@example.com";

const MOCK_RESULTS: AnalysisResults = {
  reportType: "Lipid Panel",
  patientName: "Test Patient",
  findings: [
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
  ],
};

const MOCK_DIET_CHART = {
  allNormal: false,
  targetedConditions: ["High LDL Cholesterol"],
  overview: "A focused recovery diet to lower LDL cholesterol.",
  duration: "12 weeks",
  dailyCalories: "1800 kcal",
  waterIntake: "2.5 L/day",
  meals: {
    breakfast: {
      time: "8:00-9:00 AM",
      foods: ["Oatmeal with flaxseeds"],
      notes: "Avoid sugar",
    },
  },
  foodBenefits: [
    {
      food: "Oatmeal",
      targetedCondition: "High LDL",
      scienceBehind: "Beta-glucan reduces LDL.",
      timelineToEffect: "4-6 weeks",
    },
  ],
  recoveryTimeline: {
    week1: "Reduced bloating.",
    weeks2to4: "LDL begins to drop.",
    months2to3: "10-15% LDL reduction.",
    longTerm: "Sustained heart health.",
  },
  avoidFoods: ["Fried foods"],
  supplements: ["Omega-3 (1g/day)"],
  specialNotes: ["Avoid skipping meals"],
};

// ── fetch mock helpers ────────────────────────────────────────────────────────
function mockFetch(...handlers: Array<() => Promise<Response>>) {
  let call = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      const h = handlers[call] ?? handlers[handlers.length - 1];
      call++;
      return h();
    })
  );
}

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

// ── Test suite ────────────────────────────────────────────────────────────────
describe("DietChartModal — email prompt retry behaviour", () => {
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    // Stub localStorage used by the component
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) =>
        key === "kb_user_email" ? PATIENT_EMAIL : null
      ),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /**
   * Helper: render the modal, generate the diet chart, and open the email prompt.
   * Returns the email input element for convenience.
   */
  async function renderAndOpenEmailPrompt() {
    // fetch call 1: /api/diet-chart  → success
    // fetch call 2: /api/diet-charts  → save to DB (non-critical, can succeed or fail)
    mockFetch(
      () => jsonOk(MOCK_DIET_CHART), // POST /api/diet-chart
      () => jsonOk({ id: "saved-chart-1" }) // POST /api/diet-charts  (save to DB)
    );

    render(
      <DietChartModal
        results={MOCK_RESULTS}
        onClose={onClose}
        reportId={REPORT_ID}
      />
    );

    // Click the generate button to enter the "chart generated" state
    const generateBtn = await screen.findByTestId("button-generate-diet");
    fireEvent.click(generateBtn);

    // Wait until the diet chart content is rendered (email button becomes visible)
    const emailBtn = await screen.findByTestId("button-email-diet-chart");
    expect(emailBtn).toBeInTheDocument();

    // Open the email prompt
    fireEvent.click(emailBtn);

    // The email input should now be visible
    const input = await screen.findByPlaceholderText("patient@example.com");
    expect(input).toBeInTheDocument();

    return input;
  }

  // ── 1. Error path keeps prompt open ──────────────────────────────────────
  it("shows an error and keeps the prompt open when a mismatched email returns 403", async () => {
    const input = await renderAndOpenEmailPrompt();

    // Override fetch for the email API call — wrong email triggers 403
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonErr(403, {
          error: "Email does not match the patient on record",
        })
      )
    );

    // Type a wrong email address
    fireEvent.change(input, { target: { value: "attacker@evil.com" } });

    // Submit
    const sendBtn = screen.getByTestId("button-send-email-confirm");
    fireEvent.click(sendBtn);

    // Error message should appear
    await waitFor(() => {
      expect(
        screen.getByText(/does not match/i)
      ).toBeInTheDocument();
    });

    // The email input must still be present (prompt did NOT close)
    expect(
      screen.getByPlaceholderText("patient@example.com")
    ).toBeInTheDocument();

    // The send button must still be present and enabled
    expect(screen.getByTestId("button-send-email-confirm")).not.toBeDisabled();
  });

  // ── 2. Service-unavailable error keeps prompt open ────────────────────────
  it("shows a service-unavailable error and keeps the prompt open on 500", async () => {
    const input = await renderAndOpenEmailPrompt();

    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonErr(500, {
          code: "EMAIL_SERVICE_UNAVAILABLE",
          error: "Email service not configured",
        })
      )
    );

    fireEvent.change(input, { target: { value: PATIENT_EMAIL } });
    fireEvent.click(screen.getByTestId("button-send-email-confirm"));

    await waitFor(() => {
      expect(
        screen.getByText(/not available right now/i)
      ).toBeInTheDocument();
    });

    // Prompt still open
    expect(
      screen.getByPlaceholderText("patient@example.com")
    ).toBeInTheDocument();
  });

  // ── 3. Retry after failure succeeds ──────────────────────────────────────
  it("allows the patient to correct the address and resend successfully after a 403", async () => {
    const input = await renderAndOpenEmailPrompt();

    let emailCall = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        emailCall++;
        if (emailCall === 1) {
          // First attempt: wrong email → 403
          return jsonErr(403, {
            error: "Email does not match the patient on record",
          });
        }
        // Second attempt: correct email → 200
        return jsonOk({ success: true });
      })
    );

    // ── First attempt: wrong email ──
    fireEvent.change(input, { target: { value: "wrong@example.com" } });
    fireEvent.click(screen.getByTestId("button-send-email-confirm"));

    await waitFor(() => {
      expect(screen.getByText(/does not match/i)).toBeInTheDocument();
    });

    // Prompt must still be open and input must be editable
    const inputAfterError = screen.getByPlaceholderText(
      "patient@example.com"
    );
    expect(inputAfterError).toBeInTheDocument();

    // ── Second attempt: correct email ──
    // Changing the input value should also clear the error (onChange wipes emailError)
    fireEvent.change(inputAfterError, { target: { value: PATIENT_EMAIL } });

    // Error message should be gone after editing the input
    expect(screen.queryByText(/does not match/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("button-send-email-confirm"));

    // Success message should appear
    await waitFor(() => {
      expect(
        screen.getByText(/sent successfully/i)
      ).toBeInTheDocument();
    });
  });

  // ── 4. Email address is preserved across dismiss / reopen cycles ─────────
  it("preserves the typed email address when the prompt is dismissed then reopened", async () => {
    const input = await renderAndOpenEmailPrompt();

    // Type a new address (different from the localStorage default)
    const TYPED_EMAIL = "newaddress@hospital.org";
    fireEvent.change(input, { target: { value: TYPED_EMAIL } });
    expect(input).toHaveValue(TYPED_EMAIL);

    // Dismiss the prompt by clicking the toggle button again
    const emailToggleBtn = screen.getByTestId("button-email-diet-chart");
    fireEvent.click(emailToggleBtn);

    // The input should no longer be visible
    expect(
      screen.queryByPlaceholderText("patient@example.com")
    ).not.toBeInTheDocument();

    // Reopen the prompt
    fireEvent.click(emailToggleBtn);

    // The input should be back — and still hold the previously typed address
    const reopenedInput = await screen.findByPlaceholderText(
      "patient@example.com"
    );
    expect(reopenedInput).toHaveValue(TYPED_EMAIL);
  });

  // ── 5. Rapid double-click only fires one network request ─────────────────
  it("fires only one fetch when the send button is clicked twice rapidly while the first request is in-flight", async () => {
    const input = await renderAndOpenEmailPrompt();

    // Use a deferred promise so the first fetch never resolves during the test,
    // keeping emailSending=true when the second click fires.
    let resolveFirstFetch!: (r: Response) => void;
    const firstFetchPending = new Promise<Response>((res) => {
      resolveFirstFetch = res;
    });

    const fetchMock = vi.fn().mockReturnValueOnce(firstFetchPending);
    vi.stubGlobal("fetch", fetchMock);

    fireEvent.change(input, { target: { value: PATIENT_EMAIL } });

    const sendBtn = screen.getByTestId("button-send-email-confirm");

    // First click — starts the in-flight request
    fireEvent.click(sendBtn);

    // Second click — should be a no-op because emailSending is now true
    fireEvent.click(sendBtn);

    // Resolve the pending fetch so the component can settle
    resolveFirstFetch(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    // Wait for the success state
    await waitFor(() => {
      expect(screen.getByText(/sent successfully/i)).toBeInTheDocument();
    });

    // Despite two clicks, only one network call should have been made
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // ── 6. Client-side validation error keeps prompt open ────────────────────
  it("shows a validation error and keeps the prompt open when the address format is invalid", async () => {
    const input = await renderAndOpenEmailPrompt();

    // No fetch call should be made for a client-side validation failure
    vi.stubGlobal("fetch", vi.fn());

    fireEvent.change(input, { target: { value: "not-an-email" } });
    fireEvent.click(screen.getByTestId("button-send-email-confirm"));

    // Validation error shown
    await waitFor(() => {
      expect(
        screen.getByText(/valid email/i)
      ).toBeInTheDocument();
    });

    // No network request was made
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();

    // Prompt and input still present
    expect(
      screen.getByPlaceholderText("patient@example.com")
    ).toBeInTheDocument();
  });
});
