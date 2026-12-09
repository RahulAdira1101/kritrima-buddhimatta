// @vitest-environment jsdom
/**
 * Task 268 — the body diagram gained spleen, bladder, esophagus, and
 * adrenal_glands highlight values (server/routes.ts ANATOMY_KEYWORDS + AI
 * prompt, and ORGAN_LABELS/BodyDiagram here). This pins that each new value
 * renders its "Affected area" label and a diagram marker instead of being
 * silently swallowed by DIFFUSE_HIGHLIGHTS or an ORGAN_LABELS gap.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import ConditionExplainerModal from "../ConditionExplainerModal";

function jsonResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

// expectedMarkerCount: how many SVG shapes should pick up the
// "organ-highlight" class for this value — 2 for adrenal_glands, since both
// glands light up together as an unsided pair (see BodyDiagram), 1 for
// everything else.
const NEW_ORGANS: Array<[string, string, number]> = [
  ["spleen", "Spleen", 1],
  ["bladder", "Bladder", 1],
  ["esophagus", "Esophagus", 1],
  ["adrenal_glands", "Adrenal Glands", 2],
];

describe("ConditionExplainerModal — new body-diagram organs", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  for (const [highlight, label, expectedMarkerCount] of NEW_ORGANS) {
    it(`renders a diagram marker, pointer line, and affected-area label for highlight="${highlight}"`, async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          jsonResponse({
            simpleExplanation: "Test explanation.",
            whereInBody: `This finding relates to your ${label.toLowerCase()}.`,
            whatHappens: "",
            highlight,
            severity_note: "Test note.",
            source: "ai_generated",
          }),
        ),
      );

      render(
        <ConditionExplainerModal
          parameterName="Test Parameter"
          value="abnormal"
          explanation="Test report wording."
          onClose={() => {}}
        />,
      );

      await waitFor(() => {
        expect(screen.getAllByText(label).length).toBeGreaterThan(0);
      });
      expect(screen.getByText(/Affected area:/)).toBeInTheDocument();

      // The label text alone doesn't prove the SVG actually lit up the
      // right shape(s) — assert on the highlight class BodyDiagram applies
      // directly to the organ marker(s), and on the dashed pointer line
      // that BodyDiagram only renders for this exact highlight value.
      // The modal renders via createPortal into document.body, not into
      // the `render()` container, so query document.body directly.
      const markers = document.body.querySelectorAll(".organ-highlight");
      expect(markers.length).toBe(expectedMarkerCount);

      const dashedLines = Array.from(document.body.querySelectorAll("line")).filter(
        (el) => el.getAttribute("stroke-dasharray") === "3 2",
      );
      expect(dashedLines.length).toBeGreaterThan(0);
    });
  }
});
