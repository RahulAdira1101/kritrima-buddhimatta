/**
 * Simulation configuration shared between the server and frontend.
 *
 * Server-side override: set the SIM_TOTAL_ROUNDS environment variable to
 * change the round count without touching any code.
 *
 * The frontend imports DEFAULT_SIM_TOTAL_ROUNDS as a fallback; the authoritative
 * value is returned by the server in the first /api/simulate/rounds response.
 */
export const DEFAULT_SIM_TOTAL_ROUNDS = 12;

/** Lowest / highest round counts we accept from the SIM_TOTAL_ROUNDS override. */
export const MIN_SIM_TOTAL_ROUNDS = 1;
export const MAX_SIM_TOTAL_ROUNDS = 500;

/**
 * Resolve the authoritative simulation round count from a raw env value.
 * Accepts a positive integer within [MIN, MAX]; anything else (unset, blank,
 * non-numeric, fractional, out of range) falls back to the default. Kept pure so
 * both the server and tests can exercise it without touching process.env.
 */
export function resolveSimTotalRounds(
  raw: unknown,
  fallback: number = DEFAULT_SIM_TOTAL_ROUNDS,
): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= MIN_SIM_TOTAL_ROUNDS && n <= MAX_SIM_TOTAL_ROUNDS ? n : fallback;
}
