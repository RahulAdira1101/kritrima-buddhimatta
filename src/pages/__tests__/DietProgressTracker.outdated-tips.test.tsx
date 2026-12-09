// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Dashboard, { DietProgressTracker } from '../Dashboard';
import App from '../../App';
import { sensitiveSessionStorage as storage } from '../../privacy/storage';
import { invalidateRecoveryTimeline, outdatedRecoveryTipsKey, readRecoveryTimelineState, recoveryTimelineKey } from '../../lib/recoveryTimeline';
import type { AnalysisResults } from '../../components/LandingPage';

vi.mock('../../components/UploadNewReportModal', () => ({
  default: ({ isOpen, onComplete }: { isOpen: boolean; onComplete: (analysis: AnalysisResults) => void }) => isOpen
    ? <button onClick={() => { activeResults = results; onComplete(results); }}>Complete synthetic upload</button>
    : null,
}));
vi.mock('../../pages/Landing3D', () => ({
  default: ({ onSignIn }: { onSignIn: (email: string, password: string) => unknown }) =>
    <button onClick={() => onSignIn(email, 'synthetic-test-password')}>Open synthetic account</button>,
}));
vi.mock('../../privacy/PrivacyControls', () => ({ PrivacyControls: () => null, PrivacyLinks: () => null }));
vi.mock('../../components/ProfileSwitcher', () => ({ default: () => null }));
vi.mock('../../components/MixedHistoryPrompt', () => ({ default: () => null }));

const email = 'outdated-tips@example.invalid';
const timeline = { week1: 'Fresh first-week tip', weeks2to4: 'Fresh next-month tip', months2to3: 'Fresh follow-up tip', longTerm: 'Fresh long-term tip' };
const findings: AnalysisResults['findings'] = [{
  id: 'synthetic-finding', parameter: 'LDL Cholesterol', value: '160 mg/dL', normalRange: '<100 mg/dL',
  status: 'warning', explanation: 'Synthetic fixture', precautions: [], diet: [], risks: [], futureAnalysis: '',
}];
const results = { patientName: 'Latest Patient', reportType: 'Lipid Profile', findings } as AnalysisResults;
const oldResults: AnalysisResults = {
  ...results,
  patientName: 'Previous Patient',
  findings: [{ ...findings[0], value: '190 mg/dL' }],
};
let activeResults = results;
const chart = {
  allNormal: false, targetedConditions: [], overview: 'Synthetic chart', duration: '3 months', dailyCalories: '1800 kcal',
  waterIntake: '2 L', meals: {}, foodBenefits: [], recoveryTimeline: timeline, avoidFoods: [], supplements: [], specialNotes: [],
};
function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
}
function stubFetch() {
  const mock = vi.fn((url: string) => {
    if (url === '/api/auth/signin') return json({ email, first_name: 'Test', last_name: 'Patient', analysis_data: oldResults });
    if (url === '/api/reports') return json([{ id: activeResults === results ? 'latest-report' : 'old-report', analysis_data: activeResults, report_type: 'Lipid Profile', created_at: '2026-10-17', file_name: 'synthetic.pdf' }]);
    if (url === '/api/diet-chart') return json(chart);
    if (String(url).includes('/api/privacy/me')) return json({ consentActive: true });
    if (String(url).includes('/api/diet-charts/email-reminders')) return json({ email_reminders_enabled: false });
    if (String(url).includes('/api/diet-progress')) return Promise.resolve(new Response('null', { status: 404 }));
    return json({});
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}
async function tracker(onRegenerateDietChart = vi.fn(), abnormalCount = 1) {
  await act(async () => {
    render(<DietProgressTracker email={email} abnormalCount={abnormalCount} abnormalFindings={findings} onRegenerateDietChart={onRegenerateDietChart} />);
  });
}
function seedOldTips() {
  storage.setItem(recoveryTimelineKey(email), JSON.stringify({ ...timeline, week1: 'Old first-week tip' }));
}
beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  activeResults = results;
  stubFetch();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

describe('outdated recovery tips prompt', () => {
  it.each([
    ['results', true], ['results', false], ['dashboard', true], ['dashboard', false],
  ] as const)('completes an upload from %s through the app and invalidates only existing tips (%s)', async (entryPoint, hadTips) => {
    activeResults = oldResults;
    if (hadTips) seedOldTips();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open synthetic account' }));
    const dashboardButton = (await screen.findAllByRole('button', { name: /dashboard/i }, { timeout: 5000 }))[0];
    if (entryPoint === 'dashboard') {
      fireEvent.click(dashboardButton);
      await screen.findByRole('heading', { name: 'Recovery Progress Tracker' });
    }
    // Use the real screen's upload action and its completion callback, not a
    // pre-seeded invalidation marker. Only the upload/AI service is a fixture.
    fireEvent.click((await screen.findAllByRole('button', { name: /upload|new report/i }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Complete synthetic upload' }));
    expect(storage.getItem(recoveryTimelineKey(email))).toBeNull();
    expect(storage.getItem(outdatedRecoveryTipsKey(email))).toBe(hadTips ? 'true' : null);
    fireEvent.click((await screen.findAllByRole('button', { name: /dashboard/i }))[0]);
    await screen.findByRole('heading', { name: 'Recovery Progress Tracker' });
    expect(screen.queryByText('Old first-week tip')).not.toBeInTheDocument();
    if (hadTips) expect(screen.getByTestId('recovery-tips-outdated')).toBeInTheDocument();
    else expect(screen.queryByTestId('recovery-tips-outdated')).not.toBeInTheDocument();
  });

  it('does not label a first-time patient or absent timeline as outdated', async () => {
    await tracker();
    act(() => invalidateRecoveryTimeline(email));
    expect(screen.queryByTestId('recovery-tips-outdated')).not.toBeInTheDocument();
    expect(storage.getItem(outdatedRecoveryTipsKey(email))).toBeNull();
  });

  it('explains invalidated tips and provides an explicit action without generating automatically', async () => {
    seedOldTips();
    const openChart = vi.fn();
    await tracker(openChart);
    act(() => invalidateRecoveryTimeline(email));
    expect(screen.queryByText('Old first-week tip')).not.toBeInTheDocument();
    expect(screen.getByTestId('recovery-tips-outdated')).toHaveTextContent('Your diet chart tips are outdated');
    expect(openChart).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate diet chart' }));
    expect(openChart).toHaveBeenCalledOnce();
  });

  it('keeps the reason when the tracker unmounts after analysis and is reopened', async () => {
    seedOldTips();
    await tracker();
    cleanup();
    invalidateRecoveryTimeline(email);
    await tracker();
    expect(screen.getByTestId('recovery-tips-outdated')).toBeInTheDocument();
    expect(readRecoveryTimelineState(email)).toEqual({ timeline: null, outdated: true });
  });

  it('removes the note and marker once a valid fresh timeline is saved', async () => {
    seedOldTips();
    invalidateRecoveryTimeline(email);
    await tracker();
    act(() => {
      storage.setItem(recoveryTimelineKey(email), JSON.stringify(timeline));
      window.dispatchEvent(new CustomEvent('kb-recovery-timeline-updated', { detail: { email } }));
    });
    expect(screen.queryByTestId('recovery-tips-outdated')).not.toBeInTheDocument();
    expect(screen.getByText(timeline.week1)).toBeInTheDocument();
    expect(storage.getItem(outdatedRecoveryTipsKey(email))).toBeNull();
  });

  it('does not dismiss the note on a missing or malformed saved timeline', async () => {
    seedOldTips();
    invalidateRecoveryTimeline(email);
    await tracker();
    act(() => {
      storage.setItem(recoveryTimelineKey(email), '{invalid');
      window.dispatchEvent(new CustomEvent('kb-recovery-timeline-updated', { detail: { email } }));
    });
    expect(screen.getByTestId('recovery-tips-outdated')).toBeInTheDocument();
  });

  it('ignores a different patient’s clear and update notifications', async () => {
    seedOldTips();
    await tracker();
    act(() => {
      storage.setItem(recoveryTimelineKey('other@example.invalid'), JSON.stringify(timeline));
      invalidateRecoveryTimeline('other@example.invalid');
      window.dispatchEvent(new CustomEvent('kb-recovery-timeline-updated', { detail: { email: 'other@example.invalid' } }));
    });
    expect(screen.queryByTestId('recovery-tips-outdated')).not.toBeInTheDocument();
    expect(screen.getByText('Old first-week tip')).toBeInTheDocument();
  });

  it('does not encourage an unnecessary recovery plan when the new report is all normal', async () => {
    seedOldTips();
    invalidateRecoveryTimeline(email);
    await tracker(vi.fn(), 0);
    expect(screen.getByTestId('recovery-tips-outdated')).toHaveTextContent('no findings that need a recovery diet plan');
    expect(screen.queryByRole('button', { name: 'Regenerate diet chart' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review diet guidance' })).toBeInTheDocument();
  });

  it('opens the latest report’s chart flow and clears the note after explicit generation', async () => {
    const mock = stubFetch();
    storage.setItem('kb_user_email', email);
    seedOldTips();
    invalidateRecoveryTimeline(email);
    await act(async () => {
      render(<Dashboard user={{ firstName: 'Test', lastName: 'Patient', email }}
        currentResults={{ ...results, patientName: 'Older Patient' }}
        onBack={vi.fn()} onUploadNew={vi.fn()} onNewAnalysisComplete={vi.fn()} />);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Regenerate diet chart' }));
    expect(screen.getByRole('heading', { name: 'Targeted Recovery Diet Chart' })).toBeInTheDocument();
    expect(mock.mock.calls.filter(([url]) => url === '/api/diet-chart')).toHaveLength(0);
    await act(async () => { fireEvent.click(screen.getByTestId('button-generate-diet')); });
    await waitFor(() => expect(screen.queryByTestId('recovery-tips-outdated')).not.toBeInTheDocument());
    const save = mock.mock.calls.find(([url]) => url === '/api/diet-charts') as unknown as [string, RequestInit] | undefined;
    expect(save).toBeDefined();
    expect(JSON.parse(save![1].body as string).reportId).toBe('latest-report');
    expect(JSON.parse(storage.getItem(recoveryTimelineKey(email))!)).toEqual(timeline);
  });
});
