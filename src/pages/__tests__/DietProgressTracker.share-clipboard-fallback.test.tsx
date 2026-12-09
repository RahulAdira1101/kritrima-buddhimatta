// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — clipboard fallback when browser blocks access
 *
 * When navigator.clipboard.writeText rejects (e.g. permissions denied or an
 * insecure context), the Share button must:
 *  1. Still show the "Could not copy — please try manually." toast.
 *  2. Display a selectable textarea containing the full shareable text so the
 *     patient can copy it manually.
 *
 * Covered scenarios:
 *  1. Clipboard rejection → toast appears with the error message.
 *  2. Clipboard rejection → fallback textarea is rendered with the shareable text.
 *  3. Clipboard rejection → fallback textarea contains the patient's email.
 *  4. Clipboard rejection → fallback textarea contains all milestone labels.
 *  5. Fallback textarea is NOT shown when clipboard succeeds.
 *  6. Fallback can be dismissed via the close button.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { DietProgressTracker, RECOVERY_MILESTONES, type DietProgress } from '../Dashboard';
import type { Finding } from '../../components/LandingPage';

// ─── Constants ──────────────────────────────────────────────────────────────

const PATIENT_EMAIL = 'clipboard-fallback@example.com';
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

// ─── Helpers ────────────────────────────────────────────────────────────────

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
  localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
}

/** Stub fetch so mount effects don't make real network calls. */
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

/** Stub clipboard so that writeText REJECTS with a NotAllowedError. */
function stubClipboardRejected() {
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: vi.fn(() => Promise.reject(new DOMException('Read permission denied.', 'NotAllowedError'))),
    },
    configurable: true,
    writable: true,
  });
  // Ensure the clipboard branch is taken (not navigator.share)
  Object.defineProperty(navigator, 'share', {
    value: undefined,
    configurable: true,
    writable: true,
  });
}

/** Stub clipboard so that writeText RESOLVES (success path). */
function stubClipboardSuccess() {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(() => Promise.resolve()) },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(navigator, 'share', {
    value: undefined,
    configurable: true,
    writable: true,
  });
}

/** Render the tracker and wait for mount effects to settle. */
async function renderTracker() {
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
  return result;
}

/** Click the Share button and wait for async share logic to complete. */
async function clickShare() {
  const btn = await screen.findByTestId('button-share-progress');
  await act(async () => {
    fireEvent.click(btn);
  });
}

// ─── Setup / teardown ───────────────────────────────────────────────────────

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  stubFetch();
  seedLocalStorage(buildProgress());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('DietProgressTracker — Share clipboard fallback on permission denied', () => {

  // 1. Toast appears with the error message ──────────────────────────────────
  it('shows the "Could not copy" toast when clipboard.writeText rejects', async () => {
    stubClipboardRejected();
    await renderTracker();
    await clickShare();

    await waitFor(() => {
      expect(screen.getByText(/could not copy/i)).toBeInTheDocument();
    });
  });

  // 2. Fallback textarea is rendered ─────────────────────────────────────────
  it('renders the clipboard fallback textarea when clipboard.writeText rejects', async () => {
    stubClipboardRejected();
    await renderTracker();
    await clickShare();

    await waitFor(() => {
      expect(screen.getByTestId('clipboard-fallback-textarea')).toBeInTheDocument();
    });
  });

  // 3. Fallback textarea contains the patient's email ────────────────────────
  it('fallback textarea contains the patient email in the shareable text', async () => {
    stubClipboardRejected();
    await renderTracker();
    await clickShare();

    await waitFor(() => {
      const textarea = screen.getByTestId('clipboard-fallback-textarea') as HTMLTextAreaElement;
      expect(textarea.value).toContain(PATIENT_EMAIL);
    });
  });

  // 4. Fallback textarea contains all milestone labels ───────────────────────
  it('fallback textarea contains all milestone labels in the shareable text', async () => {
    stubClipboardRejected();
    await renderTracker();
    await clickShare();

    await waitFor(() => {
      const textarea = screen.getByTestId('clipboard-fallback-textarea') as HTMLTextAreaElement;
      for (const ms of RECOVERY_MILESTONES) {
        expect(textarea.value).toContain(ms.label);
      }
    });
  });

  // 5. Fallback textarea is NOT shown when clipboard succeeds ────────────────
  it('does NOT render the clipboard fallback textarea when clipboard.writeText succeeds', async () => {
    stubClipboardSuccess();
    await renderTracker();
    await clickShare();

    await waitFor(() => {
      expect(screen.queryByTestId('clipboard-fallback-textarea')).not.toBeInTheDocument();
    });
  });

  // 6. Close button dismisses the fallback ───────────────────────────────────
  it('dismisses the fallback textarea when the close button is clicked', async () => {
    stubClipboardRejected();
    await renderTracker();
    await clickShare();

    // Wait until fallback is visible
    await waitFor(() => {
      expect(screen.getByTestId('clipboard-fallback-textarea')).toBeInTheDocument();
    });

    // Click the close button
    const closeBtn = screen.getByTestId('clipboard-fallback-close');
    await act(async () => {
      fireEvent.click(closeBtn);
    });

    await waitFor(() => {
      expect(screen.queryByTestId('clipboard-fallback-textarea')).not.toBeInTheDocument();
    });
  });

});
