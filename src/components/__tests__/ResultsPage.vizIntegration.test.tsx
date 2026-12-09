// @vitest-environment jsdom
// Confirms the Universal Visualisation System is actually wired into
// ResultsPage (not just tested in isolation), and that it sits alongside —
// not instead of — the existing Detailed Analysis list.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ResultsPage from '../ResultsPage';
import type { AnalysisResults } from '../LandingPage';

const MOCK_USER = { firstName: 'Test', lastName: 'Patient', email: 'test@example.com' };

const MOCK_RESULTS: AnalysisResults = {
  reportType: 'Blood Test',
  patientName: 'Test Patient',
  keyInsights: ['All values reviewed.'],
  findings: [
    { id: 'f1', parameter: 'MCV', value: '105 fL', normalRange: '80-100 fL', status: 'warning', explanation: 'Red cells are larger than usual.', precautions: [], diet: [], risks: [], futureAnalysis: '' },
    { id: 'f2', parameter: 'TSH', value: '6.2 mIU/L', normalRange: '0.4-4.0 mIU/L', status: 'warning', explanation: 'Thyroid stimulating hormone is high.', precautions: [], diet: [], risks: [], futureAnalysis: '' },
    { id: 'f3', parameter: 'Lumbar Spine MRI', value: 'Diffuse disc bulge at L4-L5', normalRange: '', status: 'warning', explanation: 'A disc in the lower back is bulging.', plainHeadline: 'A disc in your lower back is slightly bulging', precautions: [], diet: [], risks: [], futureAnalysis: '' },
  ],
};

describe('ResultsPage — Universal Visualisation System integration', () => {
  it('renders a Visual Overview above Detailed Analysis, without removing any existing finding card', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/reports')) return new Response(JSON.stringify([]), { status: 200 });
      return new Response('{}', { status: 200 });
    }));

    render(
      <ResultsPage
        results={MOCK_RESULTS}
        user={MOCK_USER}
        onUploadNew={() => {}}
        onNewAnalysisComplete={() => {}}
        onSignOut={() => {}}
        onViewDashboard={() => {}}
      />
    );

    expect(await screen.findByText('Visual Overview')).toBeInTheDocument();
    // MCV alone can't fill the (mcv+mch+rdw) red-cell panel, so it correctly
    // degrades to "Other results" rather than rendering an incomplete panel.
    expect(screen.getByText(/other results/i)).toBeInTheDocument();
    // TSH alone is enough to render the thyroid panel (only TSH is required).
    expect(screen.getByText(/your thyroid/i)).toBeInTheDocument();
    // The MRI finding gets its plain-language card plus a body diagram,
    // rendered exactly once (in the Visual Overview, not duplicated below).
    expect(screen.getAllByText(/a disc in your lower back is slightly bulging/i).length).toBe(1);
    expect(screen.getByText(/where this shows up on the body/i)).toBeInTheDocument();
    expect(screen.getByText('Detailed Analysis')).toBeInTheDocument();
    // Original per-finding cards (with their own explainer buttons) are untouched.
    expect(screen.getAllByTestId('button-what-is-f1').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('button-what-is-f2').length).toBeGreaterThan(0);
    // f3 (MRI) is only rendered in the Visual Overview now, not in Detailed
    // Analysis below it — so it should not have a second explainer button there.
    expect(screen.queryAllByTestId('button-what-is-f3').length).toBe(1);

    vi.unstubAllGlobals();
  });
});
