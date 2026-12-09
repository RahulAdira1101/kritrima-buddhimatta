/**
 * Post-processing for the Stage 4 clinical report's `turning_points`.
 *
 * The AI can hallucinate round numbers outside the simulation's actual range
 * (e.g. round 20 on a 12-round run) or emit two entries for the same round.
 * Stage 4 renders these verbatim ("Round 17: Immune collapse"), so we clamp,
 * deduplicate, and backfill before the client ever sees the response. Kept pure
 * (no Groq, no Express) so the guarantees can be unit-tested directly.
 */

export interface TurningPoint {
  round: number;
  title?: string;
  biological_explanation?: string;
  intervention?: string;
  [key: string]: unknown;
}

export interface NormalizeResult {
  turningPoints: TurningPoint[];
  clampedCount: number;
  duplicatesRemoved: number;
}

/**
 * Clamp every turning point into [1, totalRounds], collapse duplicate rounds
 * (keeping the entry with the longest biological_explanation), sort ascending,
 * and — when fewer than 4 remain and a trajectory is available — backfill
 * generic turning points so Stage 4 always renders a coherent report.
 */
export function normalizeTurningPoints(
  rawTurningPoints: unknown,
  totalRounds: number,
  popHistory: Array<Record<string, any>> = [],
): NormalizeResult {
  const input: TurningPoint[] = Array.isArray(rawTurningPoints)
    ? (rawTurningPoints as TurningPoint[])
    : [];

  // 1. Clamp out-of-range / non-finite rounds into [1, totalRounds].
  let clampedCount = 0;
  const clamped = input.map((tp) => {
    const r = Number(tp?.round);
    if (!Number.isFinite(r) || r < 1 || r > totalRounds) {
      const safe = Math.min(totalRounds, Math.max(1, Math.round(r) || 1));
      clampedCount += 1;
      return { ...tp, round: safe };
    }
    return { ...tp, round: r };
  });

  // 2. Deduplicate by round, keeping the most informative explanation.
  const byRound = new Map<number, TurningPoint>();
  for (const tp of clamped) {
    const r = Number(tp.round);
    const existing = byRound.get(r);
    if (!existing) {
      byRound.set(r, tp);
    } else {
      const existingLen = String(existing.biological_explanation ?? "").length;
      const newLen = String(tp.biological_explanation ?? "").length;
      if (newLen > existingLen) byRound.set(r, tp);
    }
  }
  const beforeDedup = clamped.length;
  let turningPoints = Array.from(byRound.values()).sort(
    (a, b) => Number(a.round) - Number(b.round),
  );
  const duplicatesRemoved = beforeDedup - turningPoints.length;

  // 3. Backfill generic turning points so Stage 4 always has at least 4.
  if (turningPoints.length < 4 && popHistory.length > 1) {
    const existing = new Set<number>(turningPoints.map((tp) => Number(tp.round)));
    const candidates = [1, 3, 6, 9, totalRounds].filter(
      (r) => !existing.has(r) && r <= totalRounds,
    );
    for (const r of candidates) {
      if (turningPoints.length >= 4) break;
      const snap = popHistory.find((p) => p.round === r);
      turningPoints.push({
        round: r,
        title: `Round ${r} population shift`,
        biological_explanation: snap
          ? `At round ${r} the model recorded ${snap.diseased ?? "?"} diseased cells, ${snap.immune ?? "?"} immune cells, and ${snap.mutating ?? "?"} mutating cells — a pivotal moment in the disease trajectory.`
          : `Round ${r} marked a notable transition in the cellular balance across the simulation microenvironments.`,
        intervention: `Early clinical assessment at round ${r} could have guided treatment escalation or de-escalation based on immune response.`,
      });
    }
    turningPoints = turningPoints.sort((a, b) => Number(a.round) - Number(b.round));
  }

  return { turningPoints, clampedCount, duplicatesRemoved };
}
