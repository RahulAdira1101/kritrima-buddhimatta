/**
 * @vitest-environment jsdom
 *
 * Proves a non-default SIM_TOTAL_ROUNDS (e.g. 8), once returned by the server,
 * propagates to every round-count surface in the simulation UI:
 *   - Stage 3 progress counter + stop-at-N behaviour (adoptServerTotalRounds / isFinalRound)
 *   - Stage 4 report masthead ("8-round multi-agent simulation …")
 *   - StageBar Stage 3 & 4 tooltips ("8 rounds" / "8-round …"), via a real render
 *
 * These exercise the exact helpers/component the app renders, so the assertions
 * track production rather than a re-implementation.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { adoptServerTotalRounds, isFinalRound, simulationMastheadLine } from './simulationRounds';
import { getStageHelp, StageBar } from './DiseaseSimulationFramework';
import { DEFAULT_SIM_TOTAL_ROUNDS } from '../../shared/simulationConfig';

describe('adoptServerTotalRounds', () => {
  it('adopts the server count when present (8, not the 12 default)', () => {
    expect(adoptServerTotalRounds({ totalRounds: 8 }, DEFAULT_SIM_TOTAL_ROUNDS)).toBe(8);
  });

  it('falls back when totalRounds is missing, non-numeric, or non-positive', () => {
    expect(adoptServerTotalRounds({}, 12)).toBe(12);
    expect(adoptServerTotalRounds({ totalRounds: 'nope' }, 12)).toBe(12);
    expect(adoptServerTotalRounds({ totalRounds: 0 }, 12)).toBe(12);
    expect(adoptServerTotalRounds(undefined, 12)).toBe(12);
  });
});

describe('isFinalRound (Stage 3 stops at the configured count)', () => {
  it('stops exactly at round 8 for an 8-round run', () => {
    expect(isFinalRound(7, 8)).toBe(false);
    expect(isFinalRound(8, 8)).toBe(true);
    expect(isFinalRound(9, 8)).toBe(true);
  });
});

describe('simulationMastheadLine (Stage 4 masthead)', () => {
  it('reads "8-round multi-agent simulation …" for an 8-round run', () => {
    const line = simulationMastheadLine(8, ['Tumour Core', 'Margin', 'Bloodstream'], 'Jan 1, 2026');
    expect(line).toBe('8-round multi-agent simulation · Tumour Core · Margin · Bloodstream · Generated Jan 1, 2026');
    expect(line).not.toContain('12-round');
  });
});

describe('getStageHelp (StageBar tooltip text)', () => {
  it('Stage 3 mentions "8 rounds" and Stage 4 "8-round" for an 8-round run', () => {
    const help = getStageHelp(8);
    expect(help[3]).toContain('8 rounds');
    expect(help[4]).toContain('8-round');
    expect(help[3]).not.toContain('12 rounds');
  });
});

describe('StageBar renders the configured count in its Stage 3 tooltip', () => {
  it('shows "8 rounds" when totalRounds=8', () => {
    render(<StageBar active={3} completed={[1, 2]} totalRounds={8} />);
    // Tooltip is hidden until the Stage 3 help icon is hovered.
    expect(screen.queryByText(/8 rounds of multi-agent simulation/)).toBeNull();

    // Stage row = <div>[ iconDiv, textDiv(name+desc), helpDiv ]</div>.
    // 'Simulation Engine' is the name div; walk up to the row, hover the help wrapper.
    const stage3Row = screen.getByText('Simulation Engine').parentElement!.parentElement!;
    const helpWrapper = stage3Row.lastElementChild as HTMLElement;
    fireEvent.mouseEnter(helpWrapper);

    expect(screen.getByText(/8 rounds of multi-agent simulation/)).toBeTruthy();
  });
});
