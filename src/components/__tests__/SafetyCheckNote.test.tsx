// @vitest-environment jsdom
// The Tier-3 safety re-read of a critical finding is recorded on the report.
// These lock what a patient is told about that check: it must describe only
// what the check actually did, and never change the finding it re-read.
//
// Two claims this copy must never make (see server/analyze.ts):
//  - that the check agreed with the uploaded report: it only sees the values
//    and wording already recorded on the findings;
//  - that a non-degraded check was an independent second vendor: `degraded`
//    only means "did not run on the slot designated for it".
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import SafetyCheckNote from '../SafetyCheckNote';

afterEach(cleanup);

const OVERCLAIMS = /original report document|source report|uploaded report|independent|second opinion|verified|double-check|confirms your results/i;

function note() {
  return screen.getByTestId('safety-check-note');
}

describe('SafetyCheckNote', () => {
  it('says the check could not run when it was skipped, without changing the result', () => {
    render(<SafetyCheckNote verification={{ status: 'skipped', reason: 'no slot available' }} criticalCount={1} />);
    expect(note()).toHaveTextContent('could not run');
    expect(note()).toHaveTextContent(/were not changed/i);
    expect(note()).toHaveTextContent(/confirm the urgent result with a doctor/i);
    // A stack-free internal reason stays in the logs, not on the patient's report.
    expect(note()).not.toHaveTextContent('no slot available');
  });

  it('describes a degraded run as a backup service, not a lost independent opinion', () => {
    render(<SafetyCheckNote verification={{ status: 'passed', provider: 'groqB_mid', degraded: true }} criticalCount={2} />);
    expect(note()).toHaveTextContent('ran on a backup service');
    expect(note()).toHaveTextContent(/normally used for it was unavailable/i);
    // Internal slot identifiers are not patient-facing.
    expect(note()).not.toHaveTextContent('groqB_mid');
  });

  it('states what a clean re-read actually compared, claiming nothing about the original document', () => {
    render(<SafetyCheckNote verification={{ status: 'passed', provider: 'claude', degraded: false }} criticalCount={1} />);
    expect(note()).toHaveTextContent(/compares the values recorded for the urgent results with the wording written about them/i);
    expect(note()).toHaveTextContent(/does not re-read your original report/i);
    expect(note()).toHaveTextContent(/reported no mismatch/i);
    expect(note()).toHaveTextContent(/never changes, lowers or removes a result/i);
    expect(note()).not.toHaveTextContent(/no longer urgent|downgrad|resolved/i);
  });

  it('asks the patient to confirm with a doctor when the check flagged a mismatch', () => {
    render(<SafetyCheckNote verification={{ status: 'flagged', provider: 'claude', issues: ['value mismatch on potassium'] }} criticalCount={1} />);
    expect(note()).toHaveTextContent(/worth confirming/i);
    expect(note()).toHaveTextContent(/possible mismatch/i);
    expect(note()).toHaveTextContent(/Nothing in your results was changed/i);
    // Raw checker issues are clinician-facing detail, not patient-facing copy.
    expect(note()).not.toHaveTextContent('value mismatch on potassium');
  });

  it.each([
    ['passed independently', { status: 'passed', provider: 'claude', degraded: false }],
    ['passed on a fallback slot', { status: 'passed', provider: 'groqA_heavy', degraded: true }],
    ['flagged', { status: 'flagged', issues: ['x'] }],
    ['skipped', { status: 'skipped', reason: 'all slots unavailable' }],
  ])('makes no unsupported source-document or independence claim when %s', (_label, verification) => {
    render(<SafetyCheckNote verification={verification} criticalCount={1} />);
    const text = note().textContent ?? '';
    expect(text.replace(/does not re-read your original report document\.?/i, '')).not.toMatch(OVERCLAIMS);
  });

  it.each([
    ['older report with no record', undefined],
    ['null record', null],
    ['unrecognised status', { status: 'in-progress' }],
    ['non-object record', 'passed'],
  ])('renders nothing for a %s', (_label, verification) => {
    const { container } = render(<SafetyCheckNote verification={verification} criticalCount={1} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('stays hidden when no finding was critical, even if a record is present', () => {
    const { container } = render(<SafetyCheckNote verification={{ status: 'skipped' }} criticalCount={0} />);
    expect(container).toBeEmptyDOMElement();
  });
});
