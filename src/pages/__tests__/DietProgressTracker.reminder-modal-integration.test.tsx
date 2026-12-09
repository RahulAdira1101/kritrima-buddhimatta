// @vitest-environment jsdom
/**
 * Integration tests: Dashboard → ReminderModal localStorage data flow
 *
 * These tests verify that the Dashboard component reads DietProgress from
 * localStorage and passes it correctly to the ReminderModal when the patient
 * opens it via the "Remind Me" button.
 *
 * Specifically they guard against a regression where the modal would show
 * 0/4 milestones even when localStorage contains completed milestones.
 *
 * Approach:
 *  1. Seed localStorage with a known DietProgress before rendering.
 *  2. Render Dashboard (all network calls mocked to avoid side-effects).
 *  3. Click the "Remind Me" button to open the modal.
 *  4. Assert the modal's milestone count, progress bar width, and next-up
 *     label all reflect the seeded data — not a blank default state.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Dashboard from '../Dashboard';
import { RECOVERY_MILESTONES, type DietProgress, type MilestoneEntry } from '../Dashboard';
import type { AnalysisResults } from '../../components/LandingPage';

// ─── Constants ────────────────────────────────────────────────────────────────

const PATIENT_EMAIL = 'patient@example.com';
const STORAGE_KEY = `kb_diet_progress_${PATIENT_EMAIL}`;

const TEST_USER = {
  firstName: 'Alice',
  lastName:  'Test',
  email:     PATIENT_EMAIL,
};

type MilestoneId = typeof RECOVERY_MILESTONES[number]['id'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Build a DietProgress with the listed milestones marked complete. */
function buildProgress(completedIds: MilestoneId[], startDate = '2025-01-01'): DietProgress {
  return {
    startDate,
    milestones: Object.fromEntries(
      RECOVERY_MILESTONES.map(m => [
        m.id,
        {
          completed:   (completedIds as string[]).includes(m.id),
          completedAt: (completedIds as string[]).includes(m.id) ? '2025-03-01' : null,
          note:        '',
        } satisfies MilestoneEntry,
      ])
    ),
  };
}

/**
 * Write a DietProgress to localStorage (mirroring DietProgressTracker's
 * localProgress() key) and return the round-tripped parsed value so the
 * test can make assertions about what the component actually receives.
 */
function seedLocalStorage(completedIds: MilestoneId[], startDate = '2025-01-01'): DietProgress {
  const progress = buildProgress(completedIds, startDate);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  return JSON.parse(localStorage.getItem(STORAGE_KEY)!) as DietProgress;
}

/** Mock fetch: reports=[], diet-progress=404, email-reminders=enabled. */
function mockFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, opts?: RequestInit) => {
      const u = String(url);
      const method = opts?.method?.toUpperCase() ?? 'GET';

      // Dashboard history
      if (u.includes('/api/reports')) {
        return Promise.resolve(
          new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } }),
        );
      }

      // DietProgressTracker — pretend server has no record so localStorage wins
      if (u.includes('/api/diet-progress') && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }),
        );
      }

      // DietProgressTracker — POST sync (fire & forget in tests)
      if (u.includes('/api/diet-progress') && method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ updated_at: new Date().toISOString() }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }

      // Email reminder toggle preference
      if (u.includes('/api/diet-charts/email-reminders')) {
        return Promise.resolve(
          new Response(JSON.stringify({ email_reminders_enabled: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }

      // Weekly check-in / follow-up reminder sends
      if (u.includes('/api/weekly-checkin') || u.includes('/api/followup-reminder')) {
        return Promise.resolve(
          new Response(JSON.stringify({ message: 'ok' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }

      // Fallback: 200 empty object
      return Promise.resolve(
        new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      );
    }),
  );
}

const NOOP_RESULTS: AnalysisResults = {
  reportType: '',
  findings: [],
};

const BASE_DASHBOARD_PROPS = {
  user:                  TEST_USER,
  currentResults:        NOOP_RESULTS,
  onBack:                vi.fn(),
  onUploadNew:           vi.fn(),
  onNewAnalysisComplete: vi.fn(),
};

// ─── Setup / teardown ─────────────────────────────────────────────────────────

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mockFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Dashboard → ReminderModal: localStorage data flows through correctly', () => {

  it('opens the modal when the Remind Me button is clicked', async () => {
    seedLocalStorage([]);

    await act(async () => {
      render(<Dashboard {...BASE_DASHBOARD_PROPS} />);
    });

    const remindBtn = await screen.findByTestId('button-remind-me');
    fireEvent.click(remindBtn);

    // Modal is open — the Weekly Check-in tab is visible by default
    expect(screen.getByTestId('tab-weekly-checkin')).toBeTruthy();
  });

  it('shows 0/4 and Week 1 as next when localStorage has no completed milestones', async () => {
    seedLocalStorage([]);

    await act(async () => {
      render(<Dashboard {...BASE_DASHBOARD_PROPS} />);
    });

    fireEvent.click(await screen.findByTestId('button-remind-me'));

    // Count label
    expect(screen.getByText('0/4')).toBeTruthy();

    // Progress bar at 0%
    expect(document.querySelector('[style*="width: 0%"]')).not.toBeNull();

    // First milestone is next
    expect(screen.getByText(/Week 1/)).toBeTruthy();
    expect(screen.getByText(/First steps & initial adjustment/)).toBeTruthy();
  });

  it('shows 2/4 and Months 2–3 as next when two milestones are complete in localStorage', async () => {
    seedLocalStorage(['week1', 'weeks2to4']);

    await act(async () => {
      render(<Dashboard {...BASE_DASHBOARD_PROPS} />);
    });

    fireEvent.click(await screen.findByTestId('button-remind-me'));

    // Must NOT be stuck at 0/4
    expect(screen.queryByText('0/4')).toBeNull();

    // Count label
    expect(screen.getByText('2/4')).toBeTruthy();

    // Progress bar at 50%
    expect(document.querySelector('[style*="width: 50%"]')).not.toBeNull();

    // Third milestone is next
    expect(screen.getByText(/Months 2–3/)).toBeTruthy();
    expect(screen.getByText(/Follow-up blood tests scheduled/)).toBeTruthy();
  });

  it('shows 3/4 and 6+ Months as next when three milestones are complete', async () => {
    seedLocalStorage(['week1', 'weeks2to4', 'months2to3']);

    await act(async () => {
      render(<Dashboard {...BASE_DASHBOARD_PROPS} />);
    });

    fireEvent.click(await screen.findByTestId('button-remind-me'));

    expect(screen.getByText('3/4')).toBeTruthy();
    expect(document.querySelector('[style*="width: 75%"]')).not.toBeNull();
    expect(screen.getByText(/6\+ Months/)).toBeTruthy();
  });

  it('shows 4/4 and "All milestones complete" with no Next: label when all are done', async () => {
    seedLocalStorage(['week1', 'weeks2to4', 'months2to3', 'longTerm']);

    await act(async () => {
      render(<Dashboard {...BASE_DASHBOARD_PROPS} />);
    });

    fireEvent.click(await screen.findByTestId('button-remind-me'));

    expect(screen.getByText('4/4')).toBeTruthy();
    expect(document.querySelector('[style*="width: 100%"]')).not.toBeNull();
    expect(screen.getByText(/All milestones complete/)).toBeTruthy();

    // "Next:" label must not appear when all are done
    expect(screen.queryByText(/^Next:/)).toBeNull();
  });

  it('POSTs completedCount=2 to /api/weekly-checkin matching the displayed 2/4 label', async () => {
    const startDate = '2025-01-01';
    seedLocalStorage(['week1', 'weeks2to4'], startDate);

    const fetchMock = vi.fn().mockImplementation((url: string, opts?: RequestInit) => {
      const u = String(url);
      const method = opts?.method?.toUpperCase() ?? 'GET';
      if (u.includes('/api/reports'))
        return Promise.resolve(new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (u.includes('/api/diet-progress') && method === 'GET')
        return Promise.resolve(new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }));
      if (u.includes('/api/diet-progress') && method === 'POST')
        return Promise.resolve(new Response(JSON.stringify({ updated_at: new Date().toISOString() }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (u.includes('/api/diet-charts/email-reminders'))
        return Promise.resolve(new Response(JSON.stringify({ email_reminders_enabled: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      // weekly-checkin and followup-reminder
      return Promise.resolve(new Response(JSON.stringify({ message: 'ok' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      render(<Dashboard {...BASE_DASHBOARD_PROPS} />);
    });

    fireEvent.click(await screen.findByTestId('button-remind-me'));

    // Confirm display values before sending
    expect(screen.getByText('2/4')).toBeTruthy();
    expect(document.querySelector('[style*="width: 50%"]')).not.toBeNull();

    // Click Send
    fireEvent.click(screen.getByTestId('button-send-checkin'));

    await waitFor(() => {
      const checkinCall = fetchMock.mock.calls.find(
        (call: any[]) => String(call[0]).includes('/api/weekly-checkin'),
      );
      expect(checkinCall).toBeDefined();
    });

    const checkinCall = fetchMock.mock.calls.find(
      (call: any[]) => String(call[0]).includes('/api/weekly-checkin'),
    )!;
    const [, options] = checkinCall as [string, RequestInit];
    const body = JSON.parse(options.body as string) as Record<string, unknown>;

    // Payload must match the displayed values
    expect(body.completedCount).toBe(2);
    expect(body.totalMilestones).toBe(4);
    expect(body.email).toBe(PATIENT_EMAIL);
    expect(body.startDate).toBe(startDate);

    const next = body.nextMilestone as { label: string; sublabel: string; icon: string };
    expect(next.label).toBe('Months 2–3');
    expect(next.sublabel).toBe('Follow-up blood tests scheduled');
    expect(next.icon).toBe('🔬');
  });

  it('reflects a milestone completed in the same session (save() → localStorage → modal)', async () => {
    // Seed only week1 as complete; the patient will complete weeks2to4 live.
    seedLocalStorage(['week1']);

    // The tracker (with its milestone checkboxes) only renders when there is
    // at least one abnormal finding, so provide one.
    const abnormalResults: AnalysisResults = {
      ...NOOP_RESULTS,
      findings: [
        {
          id: 'f1',
          parameter: 'Hemoglobin',
          value: '9.0',
          normalRange: '13–17',
          status: 'warning',
          explanation: '',
          precautions: [],
          diet: [],
          risks: [],
          futureAnalysis: '',
        },
      ],
    };

    await act(async () => {
      render(<Dashboard {...BASE_DASHBOARD_PROPS} currentResults={abnormalResults} />);
    });

    // Complete the second milestone via the tracker checkbox
    const checkbox = await screen.findByTestId('milestone-checkbox-weeks2to4');
    await act(async () => {
      fireEvent.click(checkbox);
    });

    // save() must have written the updated progress to localStorage
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!) as DietProgress;
    expect(stored.milestones['weeks2to4'].completed).toBe(true);

    // Now open the Remind Me modal — it re-reads localStorage on open
    fireEvent.click(await screen.findByTestId('button-remind-me'));

    // Count must reflect the just-completed milestone, not the seeded 1/4
    expect(screen.queryByText('1/4')).toBeNull();
    expect(screen.getByText('2/4')).toBeTruthy();
    expect(document.querySelector('[style*="width: 50%"]')).not.toBeNull();

    // Next-up label (only rendered inside the modal) must have advanced past
    // weeks2to4 to the third milestone
    const nextLabel = screen.getByText(/Next:/);
    expect(nextLabel.textContent).toContain('Months 2–3');
    expect(nextLabel.textContent).toContain('Follow-up blood tests scheduled');
  });

});
