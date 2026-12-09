// @vitest-environment jsdom
/**
 * The condition explainer used to render the SAME sentence — "We couldn't
 * reach the server to generate a simpler explanation" — for every non-OK
 * response from POST /api/explain-condition. A paywall (402), a foreign
 * report (403) and a deleted report (404) all looked like an outage, which
 * is how a paywall bug spent weeks looking like a broken upload.
 *
 * These tests pin the wording per outcome: only a genuine connectivity
 * failure may blame the network, a 402 must point at unlocking, and a
 * server-side generation failure must say so. In every case the technical
 * wording from the report is still shown.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import ConditionExplainerModal from "../ConditionExplainerModal";

const PARAMETER = "Serum Creatinine";
const REPORT_WORDING = "Creatinine is above the reference range for your age.";

function renderModal(extra: Record<string, unknown> = {}) {
  return render(
    <ConditionExplainerModal
      parameterName={PARAMETER}
      value="1.8 mg/dL"
      explanation={REPORT_WORDING}
      onClose={() => {}}
      reportId="report-1"
      {...extra}
    />,
  );
}

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe("ConditionExplainerModal — failure wording per outcome", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("blames the network only when the request never reached the server", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new TypeError("Failed to fetch"));

    renderModal();

    expect(await screen.findByText(/you may be offline/i)).toBeInTheDocument();
    // Never a dead end — the report's own wording is still on screen.
    expect(screen.getAllByText(REPORT_WORDING).length).toBeGreaterThan(0);
    // Retrying a connectivity blip is plausible, so the link is offered.
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("points a 402 at unlocking instead of claiming the server is unreachable", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      jsonResponse(402, { error: "Condition explainer is part of Premium Insights", locked: true }),
    );

    renderModal();

    // Both the "what this means" note and the provenance line say it, so
    // assert on at least one rather than exactly one.
    expect((await screen.findAllByText(/part of Premium Insights/i)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/couldn't reach the server/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/you may be offline/i)).not.toBeInTheDocument();
    // The unlock control is surfaced, and retrying the same blocked request
    // is not offered as if it might work.
    expect(screen.getByTestId("button-unlock-insights")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument();
    expect(screen.getAllByText(REPORT_WORDING).length).toBeGreaterThan(0);
  });

  it("says the report belongs to another account on a 403", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      jsonResponse(403, { error: "Access denied" }),
    );

    renderModal();

    expect(await screen.findByText(/different account/i)).toBeInTheDocument();
    expect(screen.queryByText(/you may be offline/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(REPORT_WORDING).length).toBeGreaterThan(0);
  });

  it("says the report is gone on a 404", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      jsonResponse(404, { error: "Report not found" }),
    );

    renderModal();

    expect(await screen.findByText(/no longer has this report/i)).toBeInTheDocument();
    expect(screen.queryByText(/you may be offline/i)).not.toBeInTheDocument();
  });

  it("reports a server-side refusal as the server's, not the connection's", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      jsonResponse(500, { error: "boom" }),
    );

    renderModal();

    expect(await screen.findByText(/refused this request \(error 500\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/you may be offline/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("keeps the server's own 'couldn't generate' wording on a 200 fallback", async () => {
    // Layer 3 of the endpoint's fallback: the AI failed but the request
    // itself was fine — that is a generation failure, not a refusal.
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      jsonResponse(200, {
        simpleExplanation: REPORT_WORDING,
        whereInBody: "",
        whatHappens: "",
        highlight: "general",
        severity_note:
          "We couldn't generate a simpler explanation right now — this is the original wording from your report.",
        source: "unavailable",
      }),
    );

    renderModal();

    expect(
      (await screen.findAllByText(/couldn't generate a simpler explanation right now/i)).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/you may be offline/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("still shows the AI explanation untouched on success", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      jsonResponse(200, {
        simpleExplanation: "Creatinine is a waste product your kidneys filter out.",
        whereInBody: "Your kidneys, in your lower back.",
        whatHappens: "Waste builds up when filtering slows down.",
        highlight: "left_kidney",
        severity_note: "Worth discussing with your doctor.",
        source: "ai_generated",
      }),
    );

    renderModal();

    expect(
      await screen.findByText("Creatinine is a waste product your kidneys filter out."),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument();
    });
  });
});
