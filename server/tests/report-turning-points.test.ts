/**
 * Stage 4 must never show a round number the simulation did not run. The AI can
 * hallucinate rounds like 0, 15, or 99 on a 12-round run, or emit two entries
 * for the same round. normalizeTurningPoints() is the guard that runs before the
 * client receives the response; these tests lock its guarantees so a future
 * refactor cannot silently drop them.
 */
import { describe, it, expect } from 'vitest';
import { normalizeTurningPoints } from '../simulation/reportPostProcess';

const TOTAL = 12;

describe('normalizeTurningPoints — round-range clamp', () => {
  it('pulls every out-of-range round into [1, TOTAL]', () => {
    const raw = [
      { round: 0, title: 'too low' },
      { round: 15, title: 'too high' },
      { round: 99, title: 'way too high' },
      { round: 6, title: 'valid' },
    ];
    const { turningPoints, clampedCount } = normalizeTurningPoints(raw, TOTAL, []);

    for (const tp of turningPoints) {
      expect(tp.round).toBeGreaterThanOrEqual(1);
      expect(tp.round).toBeLessThanOrEqual(TOTAL);
    }
    // 0 → 1, 15 → 12, 99 → 12 (three clamped; 6 untouched)
    expect(clampedCount).toBe(3);
    expect(turningPoints.some(tp => tp.round === 1)).toBe(true);
    expect(turningPoints.some(tp => tp.round === TOTAL)).toBe(true);
  });

  it('clamps non-finite / missing round values to a valid round', () => {
    const raw = [
      { round: NaN, title: 'nan' },
      { round: undefined as unknown as number, title: 'missing' },
      { round: 'oops' as unknown as number, title: 'string' },
    ];
    const { turningPoints } = normalizeTurningPoints(raw, TOTAL, []);
    for (const tp of turningPoints) {
      expect(Number.isFinite(tp.round)).toBe(true);
      expect(tp.round).toBeGreaterThanOrEqual(1);
      expect(tp.round).toBeLessThanOrEqual(TOTAL);
    }
  });
});

describe('normalizeTurningPoints — duplicate collapse', () => {
  it('collapses duplicate rounds to a single entry, keeping the richest explanation', () => {
    const raw = [
      { round: 5, title: 'short', biological_explanation: 'brief' },
      { round: 5, title: 'long', biological_explanation: 'a much longer and more informative explanation' },
      { round: 8, title: 'other', biological_explanation: 'x' },
    ];
    const { turningPoints, duplicatesRemoved } = normalizeTurningPoints(raw, TOTAL, []);

    const round5 = turningPoints.filter(tp => tp.round === 5);
    expect(round5).toHaveLength(1);
    expect(round5[0].title).toBe('long');
    expect(duplicatesRemoved).toBe(1);
  });

  it('collapses duplicates created by clamping two different out-of-range rounds', () => {
    // 15 and 99 both clamp to 12 → must become a single entry.
    const raw = [
      { round: 15, biological_explanation: 'short' },
      { round: 99, biological_explanation: 'the longer explanation wins' },
      { round: 3 },
    ];
    const { turningPoints } = normalizeTurningPoints(raw, TOTAL, []);
    const at12 = turningPoints.filter(tp => tp.round === TOTAL);
    expect(at12).toHaveLength(1);
    expect(at12[0].biological_explanation).toBe('the longer explanation wins');
    // No round appears more than once.
    const rounds = turningPoints.map(tp => tp.round);
    expect(new Set(rounds).size).toBe(rounds.length);
  });
});

describe('normalizeTurningPoints — output invariants', () => {
  it('always returns rounds within range and sorted ascending, even after backfill', () => {
    const popHistory = Array.from({ length: TOTAL + 1 }, (_, i) => ({
      round: i, healthy: 100 - i, diseased: i, immune: i, mutating: 0,
    }));
    // Only one valid + one out-of-range → backfill kicks in to reach >= 4.
    const raw = [{ round: 50 }, { round: 4 }];
    const { turningPoints } = normalizeTurningPoints(raw, TOTAL, popHistory);

    expect(turningPoints.length).toBeGreaterThanOrEqual(4);
    for (const tp of turningPoints) {
      expect(tp.round).toBeGreaterThanOrEqual(1);
      expect(tp.round).toBeLessThanOrEqual(TOTAL);
    }
    const rounds = turningPoints.map(tp => tp.round);
    expect([...rounds].sort((a, b) => a - b)).toEqual(rounds);
  });

  it('handles a non-array input without throwing', () => {
    expect(normalizeTurningPoints(undefined, TOTAL, []).turningPoints).toEqual([]);
    expect(normalizeTurningPoints(null, TOTAL, []).turningPoints).toEqual([]);
  });
});
