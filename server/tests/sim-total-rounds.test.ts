/**
 * The SIM_TOTAL_ROUNDS env override must resolve to a sane round count that the
 * server then returns from /api/simulate/rounds (and the UI adopts). This locks
 * the env → count parsing: non-default values pass through; junk falls back.
 */
import { describe, it, expect } from 'vitest';
import { resolveSimTotalRounds, DEFAULT_SIM_TOTAL_ROUNDS } from '../../shared/simulationConfig';

describe('resolveSimTotalRounds', () => {
  it('adopts a non-default override (8)', () => {
    expect(resolveSimTotalRounds('8')).toBe(8);
  });

  it('adopts a larger non-default override (16)', () => {
    expect(resolveSimTotalRounds('16')).toBe(16);
  });

  it('accepts the boundary values 1 and 500', () => {
    expect(resolveSimTotalRounds('1')).toBe(1);
    expect(resolveSimTotalRounds('500')).toBe(500);
  });

  it('falls back when unset', () => {
    expect(resolveSimTotalRounds(undefined)).toBe(DEFAULT_SIM_TOTAL_ROUNDS);
    expect(resolveSimTotalRounds('')).toBe(DEFAULT_SIM_TOTAL_ROUNDS);
  });

  it('falls back on non-numeric, fractional, zero, negative, and out-of-range', () => {
    expect(resolveSimTotalRounds('abc')).toBe(DEFAULT_SIM_TOTAL_ROUNDS);
    expect(resolveSimTotalRounds('8.5')).toBe(DEFAULT_SIM_TOTAL_ROUNDS);
    expect(resolveSimTotalRounds('0')).toBe(DEFAULT_SIM_TOTAL_ROUNDS);
    expect(resolveSimTotalRounds('-4')).toBe(DEFAULT_SIM_TOTAL_ROUNDS);
    expect(resolveSimTotalRounds('501')).toBe(DEFAULT_SIM_TOTAL_ROUNDS);
  });
});
