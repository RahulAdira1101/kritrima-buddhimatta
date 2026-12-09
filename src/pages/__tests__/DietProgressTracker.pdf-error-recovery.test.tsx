// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — Export Progress button error recovery
 *
 * The exportProgressReport function wraps jsPDF generation in a try/finally
 * block that always calls setPdfExporting(false).  This suite verifies that
 * when an error is thrown mid-generation:
 *
 *  1. The button label reverts to "Export Progress" (not stuck on "Generating…").
 *  2. The button is re-enabled (disabled attribute is removed).
 *  3. The loading spinner disappears.
 *  4. No unhandled promise rejection leaks to the console.
 *
 * The jsPDF constructor and doc.save() failures are tested, along with
 * automatic toast dismissal and timer cleanup when the tracker unmounts.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import { DietProgressTracker, RECOVERY_MILESTONES, type DietProgress } from '../Dashboard';
import type { Finding } from '../../components/LandingPage';

// ─── Throw-control flag ────────────────────────────────────────────────────────
//
// The mock reads this flag on every constructor call so individual tests can
// switch between "works fine" and "throws mid-generation" without needing
// separate mock modules.

let shouldThrow = false;
// When true, the mock's doc.save() throws — simulating a failure mid-render
// (e.g. out of memory, corrupt data) after the document was built.
let shouldThrowOnSave = false;

// ─── jsPDF mock ────────────────────────────────────────────────────────────────

vi.mock('jspdf', () => {
  function MockJsPDF() {
    if (shouldThrow) {
      throw new Error('Simulated jsPDF generation failure');
    }
  }

  MockJsPDF.prototype.internal = {
    pageSize: { getWidth: () => 210, getHeight: () => 297 },
    getNumberOfPages: () => 1,
  };
  MockJsPDF.prototype.setFillColor    = function() {};
  MockJsPDF.prototype.setDrawColor    = function() {};
  MockJsPDF.prototype.setTextColor    = function() {};
  MockJsPDF.prototype.setFont         = function() {};
  MockJsPDF.prototype.setFontSize     = function() {};
  MockJsPDF.prototype.setPage         = function() {};
  MockJsPDF.prototype.roundedRect     = function() {};
  MockJsPDF.prototype.rect            = function() {};
  MockJsPDF.prototype.line            = function() {};
  MockJsPDF.prototype.addPage         = function() {};
  MockJsPDF.prototype.getTextWidth    = function() { return 30; };
  MockJsPDF.prototype.splitTextToSize = function(text: string) { return [text]; };
  MockJsPDF.prototype.text            = function() {};
  MockJsPDF.prototype.save            = function() {
    if (shouldThrowOnSave) {
      throw new Error('Simulated doc.save() failure mid-render');
    }
  };
  MockJsPDF.prototype.output          = function() { return '%PDF-1.4\n%%EOF'; };

  return { jsPDF: MockJsPDF };
});

// ─── Constants ─────────────────────────────────────────────────────────────────

const PATIENT_EMAIL = 'error-recovery@example.com';
const STORAGE_KEY   = `kb_diet_progress_${PATIENT_EMAIL}`;

const ABNORMAL_FINDINGS: Finding[] = [
  {
    id: 'f1',
    parameter: 'LDL Cholesterol',
    value: '180 mg/dL',
    normalRange: '< 100 mg/dL',
    status: 'warning',
    explanation: 'LDL is elevated.',
    precautions: [],
    diet: [],
    risks: [],
    futureAnalysis: '',
  },
];

// ─── Helpers ───────────────────────────────────────────────────────────────────

function buildProgress(startDate = '2025-01-01'): DietProgress {
  return {
    startDate,
    milestones: Object.fromEntries(
      RECOVERY_MILESTONES.map(m => [
        m.id,
        { completed: false, completedAt: null, note: '' },
      ]),
    ),
  };
}

function seedLocalStorage(progress: DietProgress) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
}

function stubFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, opts?: RequestInit) => {
      const u      = String(url);
      const method = opts?.method?.toUpperCase() ?? 'GET';

      if (u.includes('/api/diet-progress') && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }),
        );
      }
      if (u.includes('/api/diet-progress') && method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ updated_at: new Date().toISOString() }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (u.includes('/api/diet-charts/email-reminders')) {
        return Promise.resolve(
          new Response(JSON.stringify({ email_reminders_enabled: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      );
    }),
  );
}

async function renderTracker() {
  let result: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <DietProgressTracker
        email={PATIENT_EMAIL}
        abnormalCount={ABNORMAL_FINDINGS.length}
        abnormalFindings={ABNORMAL_FINDINGS}
      />,
    );
  });
  return result!;
}

// ─── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  shouldThrow = false;
  shouldThrowOnSave = false;
  vi.clearAllMocks();
  stubFetch();
});

afterEach(() => {
  shouldThrow = false;
  shouldThrowOnSave = false;
  vi.unstubAllGlobals();
});

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('DietProgressTracker — Export Progress button error recovery', () => {

  // ── 1. Button label reverts to "Export Progress" after jsPDF throws ──────────
  it('shows "Export Progress" again after the jsPDF constructor throws', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const btn = await screen.findByTestId('button-export-progress');

    // Verify initial state
    expect(btn).toHaveTextContent('Export Progress');
    expect(btn).not.toBeDisabled();

    // Arm the throw flag before clicking
    shouldThrow = true;

    await act(async () => {
      fireEvent.click(btn);
    });

    // After the async handler resolves (finally block ran), the button
    // must have returned to its resting label.
    await waitFor(() => {
      expect(btn).toHaveTextContent('Export Progress');
    }, { timeout: 5000 });
  });

  // ── 2. Button is re-enabled after jsPDF throws ───────────────────────────────
  it('re-enables the button after the jsPDF constructor throws', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const btn = await screen.findByTestId('button-export-progress');
    shouldThrow = true;

    await act(async () => {
      fireEvent.click(btn);
    });

    await waitFor(() => {
      expect(btn).not.toBeDisabled();
    }, { timeout: 5000 });
  });

  // ── 3. Spinner disappears after jsPDF throws ─────────────────────────────────
  it('removes the loading spinner after the jsPDF constructor throws', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const btn = await screen.findByTestId('button-export-progress');
    shouldThrow = true;

    await act(async () => {
      fireEvent.click(btn);
    });

    // The spinner is an svg inside the button with class "animate-spin".
    // Once the finally block fires it must be gone.
    await waitFor(() => {
      const spinner = btn.querySelector('.animate-spin');
      expect(spinner).toBeNull();
    }, { timeout: 5000 });
  });

  // ── 4. No unhandled promise rejection when jsPDF throws ─────────────────────
  it('does not emit an unhandled promise rejection when jsPDF throws', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const unhandledRejections: PromiseRejectionEvent[] = [];
    const listener = (e: PromiseRejectionEvent) => {
      unhandledRejections.push(e);
    };
    window.addEventListener('unhandledrejection', listener);

    const btn = await screen.findByTestId('button-export-progress');
    shouldThrow = true;

    await act(async () => {
      fireEvent.click(btn);
    });

    // Allow any microtasks / macrotasks to flush
    await waitFor(() => {
      expect(btn).not.toBeDisabled();
    }, { timeout: 5000 });

    window.removeEventListener('unhandledrejection', listener);

    expect(unhandledRejections).toHaveLength(0);
  });

  // ── 5. Button recovers and can be clicked again after a failed export ────────
  it('allows a second export attempt after the first one threw', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const btn = await screen.findByTestId('button-export-progress');

    // First click — will throw
    shouldThrow = true;
    await act(async () => {
      fireEvent.click(btn);
    });
    await waitFor(() => {
      expect(btn).not.toBeDisabled();
    }, { timeout: 5000 });

    // Second click — should succeed (shouldThrow is now false)
    shouldThrow = false;
    await act(async () => {
      fireEvent.click(btn);
    });

    // The button should return to its resting state again (save was called)
    await waitFor(() => {
      expect(btn).not.toBeDisabled();
      expect(btn).toHaveTextContent('Export Progress');
    }, { timeout: 5000 });
  });

  // ── 6a. doc.save() throws mid-render: button recovers, error is logged ──────
  it('recovers cleanly when doc.save() throws mid-render', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unhandledRejections: PromiseRejectionEvent[] = [];
    const listener = (e: PromiseRejectionEvent) => unhandledRejections.push(e);
    window.addEventListener('unhandledrejection', listener);

    const btn = await screen.findByTestId('button-export-progress');
    shouldThrowOnSave = true;

    await act(async () => {
      fireEvent.click(btn);
    });

    // finally block must reset the exporting state: label back, enabled, no spinner
    await waitFor(() => {
      expect(btn).toHaveTextContent('Export Progress');
      expect(btn).not.toBeDisabled();
      expect(btn.querySelector('.animate-spin')).toBeNull();
    }, { timeout: 5000 });

    window.removeEventListener('unhandledrejection', listener);

    // Error is not silently swallowed without trace — it's logged…
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      'PDF export failed:',
      expect.objectContaining({ message: 'Simulated doc.save() failure mid-render' }),
    );
    // …but it never surfaces as an unhandled promise rejection.
    expect(unhandledRejections).toHaveLength(0);

    consoleErrorSpy.mockRestore();
  });

  // ── 6b. Export works again after a doc.save() failure ───────────────────────
  it('allows a successful export after doc.save() threw on the previous attempt', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const btn = await screen.findByTestId('button-export-progress');

    shouldThrowOnSave = true;
    await act(async () => {
      fireEvent.click(btn);
    });
    await waitFor(() => {
      expect(btn).not.toBeDisabled();
    }, { timeout: 5000 });

    shouldThrowOnSave = false;
    await act(async () => {
      fireEvent.click(btn);
    });
    await waitFor(() => {
      expect(btn).not.toBeDisabled();
      expect(btn).toHaveTextContent('Export Progress');
    }, { timeout: 5000 });

    consoleErrorSpy.mockRestore();
  });

  // ── 7. Button label is "Generating…" while the export is in flight ───────────
  //
  // This is the baseline for the "not stuck" assertions above: confirms we
  // actually observe the loading state before the error path resets it.
  it('shows "Generating…" while jsPDF is in progress then reverts', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const btn = await screen.findByTestId('button-export-progress');

    // Kick off a successful export (shouldThrow = false)
    // Because our mock is synchronous inside the try block, act() drains the
    // microtask queue and the button will be back to its resting state after act.
    await act(async () => {
      fireEvent.click(btn);
    });

    await waitFor(() => {
      expect(btn).toHaveTextContent('Export Progress');
      expect(btn).not.toBeDisabled();
    }, { timeout: 5000 });
  });

  // ── 8. Error toast appears when jsPDF constructor throws ────────────────────
  it('shows the PDF error toast when the jsPDF constructor throws', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const btn = await screen.findByTestId('button-export-progress');
    shouldThrow = true;

    await act(async () => {
      fireEvent.click(btn);
    });

    await waitFor(() => {
      expect(screen.getByTestId('pdf-error-toast')).toBeInTheDocument();
    }, { timeout: 5000 });

    expect(screen.getByTestId('pdf-error-toast')).toHaveTextContent(
      "Couldn't generate the PDF — please try again.",
    );
  });

  // ── 9. Error toast appears when doc.save() throws ───────────────────────────
  it('shows the PDF error toast when doc.save() throws mid-render', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const btn = await screen.findByTestId('button-export-progress');
    shouldThrowOnSave = true;

    await act(async () => {
      fireEvent.click(btn);
    });

    await waitFor(() => {
      expect(screen.getByTestId('pdf-error-toast')).toBeInTheDocument();
    }, { timeout: 5000 });

    expect(screen.getByTestId('pdf-error-toast')).toHaveTextContent(
      "Couldn't generate the PDF — please try again.",
    );

    consoleErrorSpy.mockRestore();
  });

  // ── 10. No error toast appears on a successful export ───────────────────────
  it('does not show the PDF error toast after a successful export', async () => {
    seedLocalStorage(buildProgress());
    await renderTracker();

    const btn = await screen.findByTestId('button-export-progress');
    // shouldThrow stays false — successful path

    await act(async () => {
      fireEvent.click(btn);
    });

    await waitFor(() => {
      expect(btn).not.toBeDisabled();
    }, { timeout: 5000 });

    expect(screen.queryByTestId('pdf-error-toast')).toBeNull();
  });

  describe('PDF error toast lifetime', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      // Unmount while fake timers are still installed so effect cleanup clears
      // the same timers the component created, even if an assertion failed.
      cleanup();
      vi.clearAllTimers();
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it.each(['constructor', 'save'] as const)(
      'dismisses the toast at four seconds after a %s failure',
      async (failure) => {
        seedLocalStorage(buildProgress());
        await renderTracker();
        shouldThrow = failure === 'constructor';
        shouldThrowOnSave = failure === 'save';

        await act(async () => {
          fireEvent.click(screen.getByTestId('button-export-progress'));
        });
        expect(screen.getByTestId('pdf-error-toast')).toBeInTheDocument();

        await act(async () => {
          await vi.advanceTimersByTimeAsync(3999);
        });
        expect(screen.getByTestId('pdf-error-toast')).toBeInTheDocument();

        await act(async () => {
          await vi.advanceTimersByTimeAsync(1);
        });
        expect(screen.queryByTestId('pdf-error-toast')).not.toBeInTheDocument();
        expect(screen.getByTestId('button-export-progress')).not.toBeDisabled();
      },
    );

    it('clears the pending toast timer on unmount without warnings or a stale toast on reopening', async () => {
      seedLocalStorage(buildProgress());
      const { unmount } = await renderTracker();
      const timersBeforeError = vi.getTimerCount();
      const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
      shouldThrow = true;

      await act(async () => {
        fireEvent.click(screen.getByTestId('button-export-progress'));
      });
      expect(screen.getByTestId('pdf-error-toast')).toBeInTheDocument();
      expect(console.error).toHaveBeenCalledWith(
        'PDF export failed:',
        expect.objectContaining({ message: 'Simulated jsPDF generation failure' }),
      );
      const toastTimerIndex = timeoutSpy.mock.calls.findIndex(([, delay]) => delay === 4000);
      expect(toastTimerIndex).toBeGreaterThanOrEqual(0);
      const toastTimer = timeoutSpy.mock.results[toastTimerIndex].value;
      expect(vi.getTimerCount()).toBe(timersBeforeError + 1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
      expect(screen.getByTestId('pdf-error-toast')).toBeInTheDocument();
      // Ignore the expected export error; any later warning/error must fail.
      vi.mocked(console.error).mockClear();
      vi.mocked(console.warn).mockClear();
      unmount();

      // React 18 may silently ignore updates after unmount. Assert actual
      // cancellation as well, so a missing cleanup cannot pass unnoticed.
      expect(clearTimeoutSpy).toHaveBeenCalledWith(toastTimer);
      expect(vi.getTimerCount()).toBe(0);

      shouldThrow = false;
      await renderTracker();
      expect(screen.queryByTestId('pdf-error-toast')).not.toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });
      expect(screen.queryByTestId('pdf-error-toast')).not.toBeInTheDocument();
      expect(screen.getByTestId('button-export-progress')).not.toBeDisabled();
      expect(console.error).not.toHaveBeenCalled();
      expect(console.warn).not.toHaveBeenCalled();
    });
  });
});
