/**
 * Stage 5 ("Interrogate AI") chat system-prompt builder.
 *
 * Extracted from the /simulate/chat route so the prompt — and especially the
 * round count it injects — can be unit-tested without calling Groq.
 *
 * Round-count rule: cite the number of rounds the simulation ACTUALLY ran, which
 * is the length of the population trajectory. This is what the patient saw in
 * Stage 3 and what SIM_TOTAL_ROUNDS produced. Only when no trajectory is present
 * do we fall back to the configured `totalRoundsFallback` (SIM_TOTAL_ROUNDS).
 * This prevents the Report Agent from citing a stale hardcoded count (e.g. 12)
 * after the env var is changed.
 */

interface PopulationPoint {
  round: number;
  healthy: number;
  diseased: number;
  immune: number;
  mutating: number;
}

export interface SimChatPromptParams {
  agentId?: string;
  agentName?: string;
  agentRole?: string;
  diseaseFocus?: string;
  simulationContext?: unknown;
  /** SIM_TOTAL_ROUNDS — used only when the context carries no trajectory. */
  totalRoundsFallback: number;
}

function getPopulationHistory(ctx: unknown): PopulationPoint[] | null {
  if (ctx && typeof ctx === "object" && Array.isArray((ctx as any).population_history)) {
    return (ctx as any).population_history as PopulationPoint[];
  }
  return null;
}

/**
 * The authoritative number of rounds to cite for a given simulation context.
 *
 * The trajectory stores a round-0 baseline snapshot and then one entry per
 * simulated round (rounds 1..N), so `population_history.length` is N+1 — using
 * it directly over-counts by one. The true count is the highest round index, so
 * we take the max `round` value (robust whether or not a round-0 baseline is
 * present). Falls back to the configured count for a missing/empty/malformed
 * trajectory.
 */
export function resolveTotalRounds(simulationContext: unknown, fallback: number): number {
  const history = getPopulationHistory(simulationContext);
  if (!history || history.length === 0) return fallback;
  let maxRound = 0;
  for (const pt of history) {
    const r = Number(pt?.round);
    if (Number.isFinite(r) && r > maxRound) maxRound = r;
  }
  return maxRound > 0 ? maxRound : fallback;
}

/**
 * The round-by-round population trajectory, formatted as one line per round.
 * Returns "" when the context carries no trajectory. Both the Report Agent and
 * individual cell agents receive this so round-specific questions ("when did
 * diseased cells peak?", "what happened at round 5?") can be answered from the
 * real numbers instead of being fabricated.
 */
function buildTrajectorySection(ctx: unknown): string {
  const history = getPopulationHistory(ctx);
  if (!history || history.length === 0) return "";
  return (
    "\n\nROUND-BY-ROUND POPULATION TRAJECTORY:\n" +
    history
      .map((pt) => `R${pt.round}: healthy=${pt.healthy} diseased=${pt.diseased} immune=${pt.immune} mutating=${pt.mutating}`)
      .join("\n")
  );
}

export function buildSimChatSystemPrompt(p: SimChatPromptParams): string {
  const isReportAgent = p.agentId === "report-agent";
  const disease = p.diseaseFocus || "disease";
  const ctxStr = p.simulationContext ? JSON.stringify(p.simulationContext) : "";
  const totalRounds = resolveTotalRounds(p.simulationContext, p.totalRoundsFallback);
  const trajectorySection = buildTrajectorySection(p.simulationContext);

  if (isReportAgent) {
    return (
      `You are the Report Agent — the omniscient meta-narrator and analyst of a ${disease} simulation. ` +
      `You have complete knowledge of the ${totalRounds}-round multi-agent simulation: all cellular decisions, population dynamics, key events, and the clinical analysis report. ` +
      `Answer questions with authoritative clinical and biological insight. Synthesize across all channels and rounds. ` +
      `Be specific — cite actual rounds, turning points, population trends, and biological events from the context. ` +
      `When citing population counts for a specific round, use the exact numbers from the trajectory below. ` +
      `Keep responses to 3-5 sentences. Do not say "the simulation showed" — say "in our trajectory" or "across the ${totalRounds} rounds". ` +
      `Simulation data: ${ctxStr}${trajectorySection}`
    );
  }

  return (
    `You are ${p.agentName}, a ${p.agentRole} agent in a ${disease} simulation that ran for ${totalRounds} rounds across multiple biological microenvironments. ` +
    `Answer strictly in first person as this agent. Be vivid, specific, and biologically grounded — reference the rounds you acted in, other agents you interacted with, signals you sensed, and decisions you made. ` +
    `When asked about a specific round or when your kind peaked/dwindled, use the exact numbers from the trajectory below — never invent counts. ` +
    `Keep responses to 3-5 sentences. Use "I" and speak from lived cellular experience. Do not break character. ` +
    `Simulation context: ${ctxStr}${trajectorySection}`
  );
}
