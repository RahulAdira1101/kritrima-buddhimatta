// @vitest-environment jsdom
// Confirms the safety-check record stored on a report actually reaches the
// report view, and that an urgent finding renders identically with or
// without it (the check informs; it never edits a finding).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ResultsPage from '../ResultsPage';
import type { AnalysisResults } from '../LandingPage';

const USER = { firstName: 'Test', lastName: 'Patient', email: 'safety-check@example.invalid' };

const CRITICAL_RESULTS: AnalysisResults = {
  reportType: 'Blood Test',
  patientName: 'Test Patient',
  findings: [{
    id: 'f1', parameter: 'Potassium', value: '7.1 mmol/L', normalRange: '3.5-5.1 mmol/L',
    status: 'critical', explanation: 'Potassium is dangerously high.',
    precautions: [], diet: [], risks: [], futureAnalysis: '',
  }],
};

function stubFetch() {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('/api/reports')) return new Response('[]', { status: 200 });
    return new Response('{}', { status: 200 });
  }));
}

function renderReport(results: AnalysisResults) {
  stubFetch();
  return render(
    <ResultsPage results={results} user={USER} onUploadNew={() => {}} onNewAnalysisComplete={() => {}} onSignOut={() => {}} onViewDashboard={() => {}} />
  );
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('ResultsPage — critical-finding safety check', () => {
  it('surfaces a skipped safety check on a report with a critical finding', async () => {
    renderReport({ ...CRITICAL_RESULTS, verification: { status: 'skipped', reason: 'all slots unavailable' } });
    const note = await screen.findByTestId('safety-check-note');
    expect(note).toHaveTextContent('could not run');
    expect(note).not.toHaveTextContent('all slots unavailable');
    // The finding itself is untouched: same value, same urgent treatment.
    expect(screen.getAllByText('7.1 mmol/L').length).toBeGreaterThan(0);
    expect(screen.getByText('Care needed soon')).toBeInTheDocument();
  });

  it('shows no note on a report stored before the record existed', async () => {
    renderReport(CRITICAL_RESULTS);
    expect(await screen.findByText('Care needed soon')).toBeInTheDocument();
    expect(screen.queryByTestId('safety-check-note')).not.toBeInTheDocument();
  });

  it('does not show the note when the report has no critical finding', async () => {
    renderReport({
      ...CRITICAL_RESULTS,
      findings: [{ ...CRITICAL_RESULTS.findings[0], status: 'warning', value: '5.4 mmol/L' }],
      verification: { status: 'passed', provider: 'claude' },
    });
    expect(await screen.findByText('Care needed soon')).toBeInTheDocument();
    expect(screen.queryByTestId('safety-check-note')).not.toBeInTheDocument();
  });
});
