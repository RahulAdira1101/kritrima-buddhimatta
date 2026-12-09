// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — toast timer cleanup on unmount
 *
 * Task 138 added a cleanup useEffect that clears all four toast timers
 * (share, sync, reminder, pdfError) when the component unmounts.
 *
 * These tests confirm that:
 *  1. Unmounting while a share toast timer is active calls clearTimeout for it.
 *  2. Unmounting while a sync toast timer is active calls clearTimeout for it.
 *  3. Unmounting while a reminder toast timer is active calls clearTimeout for it.
 *
 * Strategy: use fake timers so the setTimeout callbacks never fire on their own,
 * spy on clearTimeout to confirm the cleanup useEffect actually cancels them,
 * then advance fake timers past the original delay to prove no setState fires on
 * the now-unmounted component (no React warnings, no thrown errors).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { DietProgressTracker } from '../Dashboard';
import type { Finding } from '../../components/LandingPage';

// ─── Shared fixtures ──────────────────────────────────────────────────────────

const PATIENT_EMAIL = 'unmount-toast@example.com';

const ABNORMAL_FINDINGS: Finding[] = [
  {
    id: 'f1',
    parameter: 'Hemoglobin',
    value: '9 g/dL',
    normalRange: '12–17 g/dL',
    status: 'warning',
    explanation: 'Low hemoglobin.',
    precautions: [],
    diet: [],
    risks: [],
    futureAnalysis: '',
  },
];

const INITIAL_UPDATED_AT = '2025-01-01T10:00:00.000Z';
const NEWER_UPDATED_AT   = '2025-01-01T10:05:00.000Z';

function makeServerRecord(updatedAt: string) {
  return {
    id: 'rec-1',
    patient_email: PATIENT_EMAIL,
    start_date: '2025-01-01',
    milestones: {
      week1:      { completed: false, completedAt: null, note: '' },
      weeks2to4:  { completed: false, completedAt: null, note: '' },
      months2to3: { completed: false, completedAt: null, note: '' },
      longTerm:   { completed: false, completedAt: null, note: '' },
    },
    updated_at: updatedAt,
  };
}

function jsonOk(body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

function jsonError(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

// ─── Setup / teardown ─────────────────────────────────────────────────────────

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });

  vi.stubGlobal('localStorage', {
    getItem:    vi.fn(() => null),
    setItem:    vi.fn(),
    removeItem: vi.fn(),
    clear:      vi.fn(),
  });

  // No navigator.share → share path uses clipboard instead.
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: undefined,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Mount DietProgressTracker with a fetch mock that serves a single server record. */
async function mountTracker(fetchImpl: (url: string, opts?: RequestInit) => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(fetchImpl));

  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <DietProgressTracker
        email={PATIENT_EMAIL}
        abnormalCount={ABNORMAL_FINDINGS.length}
        abnormalFindings={ABNORMAL_FINDINGS}
      />,
    );
  });
  // Drain any remaining micro-tasks from the mount fetch.
  await act(async () => {});
  return result;
}

/** Standard fetch: GET returns initial record, PATCH succeeds, reminders enabled. */
function makeBaseFetch(opts: { patchFails?: boolean } = {}) {
  return async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('/api/diet-progress')) {
      if (!init?.method || init.method === 'GET') {
        return jsonOk(makeServerRecord(INITIAL_UPDATED_AT));
      }
      return jsonOk({ updated_at: INITIAL_UPDATED_AT });
    }
    if (u.includes('/api/diet-charts/email-reminders')) {
      if (!init?.method || init.method === 'GET') {
        return jsonOk({ email_reminders_enabled: true });
      }
      // PATCH: caller can force a failure to trigger the reminder toast.
      if (opts.patchFails) return jsonError(500, { error: 'server error' });
      return jsonOk({ email_reminders_enabled: true });
    }
    return jsonOk({});
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('DietProgressTracker — toast timer cleanup on unmount', () => {
  // ── 1. Share toast ──────────────────────────────────────────────────────────
  it('cancels the share toast timer when the component unmounts mid-toast', async () => {
    // Stub clipboard so the share path sets the toast and its 3 s timer.
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
      share: undefined,
    });

    const { unmount } = await mountTracker(makeBaseFetch());

    // Trigger share → "Progress summary copied to clipboard!" toast + 3 s timer.
    await act(async () => {
      fireEvent.click(screen.getByTestId('button-share-progress'));
    });
    await act(async () => {});

    // Toast is visible; timer is pending.
    expect(screen.queryByText('Progress summary copied to clipboard!')).toBeInTheDocument();

    // Spy BEFORE unmounting so we capture the cleanup clearTimeout calls.
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');

    // Unmount with the timer still pending.
    unmount();

    // The cleanup useEffect must have called clearTimeout at least once.
    expect(clearSpy).toHaveBeenCalled();

    // Advance past the 3 s delay — no setState should fire, no error thrown.
    act(() => { vi.advanceTimersByTime(4000); });
  });

  // ── 2. Sync toast ───────────────────────────────────────────────────────────
  it('cancels the sync toast timer when the component unmounts mid-toast', async () => {
    let getCount = 0;
    const { unmount } = await mountTracker(async (url, init) => {
      const u = String(url);
      if (u.includes('/api/diet-progress')) {
        if (!init?.method || init.method === 'GET') {
          // First GET → initial record; second GET (visibilitychange) → newer.
          return jsonOk(makeServerRecord(getCount++ === 0 ? INITIAL_UPDATED_AT : NEWER_UPDATED_AT));
        }
        return jsonOk({ updated_at: INITIAL_UPDATED_AT });
      }
      if (u.includes('/api/diet-charts/email-reminders')) {
        return jsonOk({ email_reminders_enabled: true });
      }
      return jsonOk({});
    });

    // Trigger visibility-based re-sync so the sync toast (4 s timer) appears.
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await act(async () => {});

    // Sync toast should be visible.
    expect(screen.getByTestId('sync-toast')).toBeInTheDocument();

    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    unmount();

    // Cleanup must have cleared the sync timer.
    expect(clearSpy).toHaveBeenCalled();

    // Advancing past the 4 s delay must not throw.
    act(() => { vi.advanceTimersByTime(5000); });
  });

  // ── 3. Reminder toast ───────────────────────────────────────────────────────
  it('cancels the reminder toast timer when the component unmounts mid-toast', async () => {
    // PATCH failure causes the reminder-toast + 4 s timer.
    const { unmount } = await mountTracker(makeBaseFetch({ patchFails: true }));

    // Click the toggle button; the optimistic update will be rolled back by the
    // failed PATCH and the error reminder toast will appear.
    await act(async () => {
      fireEvent.click(screen.getByTestId('button-toggle-email-reminders'));
    });
    await act(async () => {});

    // Reminder toast should now be visible.
    expect(screen.getByTestId('reminder-toast')).toBeInTheDocument();

    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    unmount();

    // Cleanup must have cancelled the reminder timer.
    expect(clearSpy).toHaveBeenCalled();

    // No setState should fire after the original 4 s window elapses.
    act(() => { vi.advanceTimersByTime(5000); });
  });
});
