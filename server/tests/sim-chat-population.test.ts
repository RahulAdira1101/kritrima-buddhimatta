/**
 * Stage 5's Report Agent must answer round-specific population questions from
 * the actual simulation data, not fabricate plausible numbers. The frontend
 * (buildSimCtx) sends population_history: simResult.population to /simulate/chat,
 * and buildSimChatSystemPrompt injects an explicit round-by-round trajectory so
 * the model reads exact counts rather than guessing.
 *
 * These tests confirm the per-round numbers flow through verbatim for an early,
 * a mid-point, and the final round, and that they match the source data exactly.
 */
import { describe, it, expect } from 'vitest';
import { buildSimChatSystemPrompt } from '../simulation/chatPrompt';

// Production-shaped trajectory: round-0 baseline + rounds 1..12, each with
// deliberately distinct, non-guessable counts so a wrong cite can't coincide.
const population = [
  { round: 0, healthy: 150, diseased: 50, immune: 60, mutating: 10 },
  { round: 1, healthy: 143, diseased: 58, immune: 63, mutating: 12 },
  { round: 2, healthy: 131, diseased: 71, immune: 66, mutating: 15 },
  { round: 3, healthy: 118, diseased: 84, immune: 71, mutating: 19 },
  { round: 4, healthy: 104, diseased: 97, immune: 77, mutating: 24 },
  { round: 5, healthy: 91, diseased: 112, immune: 84, mutating: 28 },
  { round: 6, healthy: 77, diseased: 128, immune: 92, mutating: 33 },
  { round: 7, healthy: 66, diseased: 141, immune: 101, mutating: 37 },
  { round: 8, healthy: 54, diseased: 156, immune: 112, mutating: 41 },
  { round: 9, healthy: 43, diseased: 168, immune: 124, mutating: 44 },
  { round: 10, healthy: 35, diseased: 179, immune: 137, mutating: 46 },
  { round: 11, healthy: 28, diseased: 188, immune: 151, mutating: 47 },
  { round: 12, healthy: 22, diseased: 195, immune: 166, mutating: 48 },
];

function reportPrompt() {
  return buildSimChatSystemPrompt({
    agentId: 'report-agent',
    diseaseFocus: 'breast cancer',
    simulationContext: { population_history: population },
    totalRoundsFallback: 12,
  });
}

/** The exact trajectory line the prompt should contain for a given round. */
function line(r: number): string {
  const p = population.find(x => x.round === r)!;
  return `R${p.round}: healthy=${p.healthy} diseased=${p.diseased} immune=${p.immune} mutating=${p.mutating}`;
}

describe('Report Agent prompt carries exact per-round population', () => {
  it('includes the early-round (3) counts verbatim', () => {
    expect(reportPrompt()).toContain(line(3));
  });

  it('includes the mid-point-round (6) counts verbatim', () => {
    expect(reportPrompt()).toContain(line(6));
  });

  it('includes the final-round (12) counts verbatim', () => {
    expect(reportPrompt()).toContain(line(12));
  });

  it('includes every round from the trajectory (no dropped rows)', () => {
    const prompt = reportPrompt();
    for (const p of population) {
      expect(prompt).toContain(line(p.round));
    }
  });

  it('does not contain a wrong healthy count for round 3', () => {
    // Round 3 healthy is 118; a nearby plausible-but-wrong value must be absent.
    const prompt = reportPrompt();
    expect(prompt).toContain('R3: healthy=118');
    expect(prompt).not.toContain('R3: healthy=120');
    expect(prompt).not.toContain('R3: healthy=100');
  });

  it('instructs the model to use exact numbers from the trajectory', () => {
    expect(reportPrompt()).toContain('use the exact numbers from the trajectory');
  });
});

function cellPrompt() {
  return buildSimChatSystemPrompt({
    agentId: 'diseased-cell-1',
    agentName: 'Diseased Cell',
    agentRole: 'diseased',
    diseaseFocus: 'breast cancer',
    simulationContext: { population_history: population },
    totalRoundsFallback: 12,
  });
}

describe('Cell (non-report) agent prompt carries exact per-round population', () => {
  it('includes the early-round (3) counts verbatim', () => {
    expect(cellPrompt()).toContain(line(3));
  });

  it('includes the peak-diseased-round (12) counts verbatim', () => {
    // Diseased peaks at round 12 (195); a "when did you peak?" answer is verifiable.
    expect(cellPrompt()).toContain(line(12));
  });

  it('includes every round from the trajectory (no dropped rows)', () => {
    const prompt = cellPrompt();
    for (const p of population) {
      expect(prompt).toContain(line(p.round));
    }
  });

  it('instructs the cell agent to use exact trajectory numbers', () => {
    expect(cellPrompt()).toContain('use the exact numbers from the trajectory');
  });
});

describe('trajectory is only injected when data is present', () => {
  it('omits the trajectory section when no population_history is given', () => {
    const prompt = buildSimChatSystemPrompt({
      agentId: 'report-agent',
      diseaseFocus: 'breast cancer',
      simulationContext: {},
      totalRoundsFallback: 12,
    });
    expect(prompt).not.toContain('ROUND-BY-ROUND POPULATION TRAJECTORY');
  });

  it('omits the trajectory section for a cell agent when no history is given', () => {
    const prompt = buildSimChatSystemPrompt({
      agentId: 'diseased-cell-1',
      agentName: 'Diseased Cell',
      agentRole: 'diseased',
      diseaseFocus: 'breast cancer',
      simulationContext: {},
      totalRoundsFallback: 12,
    });
    expect(prompt).not.toContain('ROUND-BY-ROUND POPULATION TRAJECTORY');
  });
});
