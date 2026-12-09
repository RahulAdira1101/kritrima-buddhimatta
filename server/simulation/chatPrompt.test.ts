/**
 * Regression tests: the Stage 5 chat system prompt must cite the round count the
 * simulation ACTUALLY ran (env-configurable via SIM_TOTAL_ROUNDS), never a
 * stale hardcoded value.
 *
 * Run: npx vitest run server/simulation/chatPrompt.test.ts
 */
import { describe, expect, it } from "vitest";
import { buildSimChatSystemPrompt, resolveTotalRounds } from "./chatPrompt.js";

// Production shape: a round-0 baseline snapshot followed by rounds 1..N, so the
// array length is N+1 and the round count must come from the max round index.
function makeContext(rounds: number) {
  return {
    population_history: Array.from({ length: rounds + 1 }, (_, i) => ({
      round: i, healthy: 100 - i, diseased: i, immune: i, mutating: 0,
    })),
  };
}

describe("buildSimChatSystemPrompt round count", () => {
  it("report agent cites the actual 8-round run throughout the prompt", () => {
    const prompt = buildSimChatSystemPrompt({
      agentId: "report-agent",
      diseaseFocus: "cancer",
      simulationContext: makeContext(8),
      totalRoundsFallback: 8,
    });

    expect(prompt).toContain("8-round");
    expect(prompt).toContain("across the 8 rounds");
    expect(prompt).not.toContain("12-round");
    expect(prompt).not.toContain("across the 12 rounds");
  });

  it("report agent uses the trajectory rather than a stale fallback", () => {
    const prompt = buildSimChatSystemPrompt({
      agentId: "report-agent",
      simulationContext: makeContext(8),
      totalRoundsFallback: 12,
    });

    expect(prompt).toContain("8-round");
    expect(prompt).not.toContain("12-round");
  });

  it("cell agent cites the actual round count rather than a stale fallback", () => {
    const prompt = buildSimChatSystemPrompt({
      agentId: "diseased-cell-1",
      agentName: "Diseased Cell",
      agentRole: "diseased",
      simulationContext: makeContext(8),
      totalRoundsFallback: 12,
    });

    expect(prompt).toContain("ran for 8 rounds");
  });
});

describe("resolveTotalRounds", () => {
  it.each([8, 30])("returns %i rounds without counting the round-0 baseline", (rounds) => {
    expect(resolveTotalRounds(makeContext(rounds), 12)).toBe(rounds);
  });

  it.each([
    ["missing context", undefined],
    ["empty population_history", { population_history: [] }],
    ["non-array population_history", { population_history: "nope" }],
    ["baseline-only history", { population_history: [{ round: 0 }] }],
  ])("uses the configured fallback for %s", (_name, context) => {
    expect(resolveTotalRounds(context, 20)).toBe(20);
  });
});
