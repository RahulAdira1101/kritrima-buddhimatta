/**
 * Pure helpers for the round-count that must stay consistent everywhere the
 * simulation UI surfaces it — the Stage 3 progress counter and stop condition,
 * the Stage 4 report masthead, and the StageBar tooltips.
 *
 * The authoritative count comes from the server (driven by the SIM_TOTAL_ROUNDS
 * env var) in the first /api/simulate/rounds response; DEFAULT_SIM_TOTAL_ROUNDS
 * is only a pre-response fallback. Keeping these pure lets us prove the env
 * value propagates to every surface without rendering the whole flow.
 */
import { DEFAULT_SIM_TOTAL_ROUNDS } from '../../shared/simulationConfig';

/**
 * The round count to adopt from a /api/simulate/rounds response. Uses the
 * server's `totalRounds` when it is a positive number, otherwise the fallback
 * (so a malformed/absent field never silently zeroes the run).
 */
export function adoptServerTotalRounds(data: unknown, fallback: number = DEFAULT_SIM_TOTAL_ROUNDS): number {
  const t = (data as { totalRounds?: unknown } | null | undefined)?.totalRounds;
  return typeof t === 'number' && t > 0 ? t : fallback;
}

/** Whether the simulation has reached its final round and should stop. */
export function isFinalRound(round: number, maxRounds: number): boolean {
  return round >= maxRounds;
}

/** The Stage 4 report masthead line, e.g. "8-round multi-agent simulation · …". */
export function simulationMastheadLine(totalRounds: number, channelNames: string[], today: string): string {
  return `${totalRounds}-round multi-agent simulation · ${channelNames.join(' · ')} · Generated ${today}`;
}
