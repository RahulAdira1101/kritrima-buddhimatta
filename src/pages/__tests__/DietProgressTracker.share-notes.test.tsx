// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — shareProgressReport with milestone notes
 *
 * The shareProgressReport function builds a plain-text summary and either
 * passes it to navigator.share or writes it to the clipboard.  Notes saved on
 * milestones are serialised as:
 *
 *   📝 "<note text>"
 *
 * This suite confirms:
 *  1. A milestone with a saved note → the shared/copied text contains the note
 *     wrapped in quotes, preceded by the 📝 emoji.
 *  2. A milestone with no note → no stray 📝 line appears in the output.
 *  3. Notes from multiple milestones all appear in the shared text.
 *  4. The 📝 line appears exactly once per milestone that has a note.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { DietProgressTracker, RECOVERY_MILESTONES, type DietProgress } from '../Dashboard';
import type { Finding } from '../../components/LandingPage';

// ─── Constants ─────────────────────────────────────────────────────────────────

const PATIENT_EMAIL = 'share-notes@example.com';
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

/** Build a DietProgress object with optional per-milestone overrides. */
function buildProgress(
  milestoneData: Partial<Record<string, { completed?: boolean; note?: string }>>,
  startDate = '2025-01-01',
): DietProgress {
  return {
    startDate,
    milestones: Object.fromEntries(
      RECOVERY_MILESTONES.map(m => {
        const override = milestoneData[m.id] ?? {};
        return [
          m.id,
          {
            completed:   override.completed ?? false,
            completedAt: override.completed ? '2025-03-01' : null,
            note:        override.note ?? '',
          },
        ];
      }),
    ),
  };
}

/** Seed localStorage with a DietProgress snapshot. */
function seedLocalStorage(progress: DietProgress) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
}

/** Standard fetch stub: no server record, POST succeeds, reminders enabled. */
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

/** Capture the text written to the clipboard via navigator.clipboard.writeText. */
function stubClipboard(): { written: string[] } {
  const written: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(async (text: string) => { written.push(text); }) },
    configurable: true,
    writable: true,
  });
  // Ensure navigator.share is undefined so the clipboard branch is taken
  Object.defineProperty(navigator, 'share', {
    value: undefined,
    configurable: true,
    writable: true,
  });
  return { written };
}

/** Render DietProgressTracker and wait for mount effects to settle. */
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

/** Click the Share button and wait for the clipboard to be written. */
async function clickShare(written: string[]) {
  const btn = await screen.findByTestId('button-share-progress');
  await act(async () => {
    fireEvent.click(btn);
  });
  await waitFor(() => expect(written.length).toBeGreaterThan(0), { timeout: 5000 });
}

// ─── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  stubFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('DietProgressTracker — shareProgressReport with milestone notes', () => {

  // ── 1. Note appears in shared text, wrapped in quotes with 📝 prefix ────────
  it('includes a milestone note wrapped in quotes preceded by 📝 in the shared text', async () => {
    const noteContent = 'Feeling much better after Week 1!';
    const progress    = buildProgress({ week1: { completed: true, note: noteContent } });
    seedLocalStorage(progress);

    const { written } = stubClipboard();
    await renderTracker();
    await clickShare(written);

    const sharedText = written[0];
    expect(sharedText).toContain(`📝 "${noteContent}"`);
  });

  // ── 2. No 📝 line for milestones that have no note ──────────────────────────
  it('does not include any 📝 line for milestones that have no note', async () => {
    // All milestones have empty notes
    const progress = buildProgress({});
    seedLocalStorage(progress);

    const { written } = stubClipboard();
    await renderTracker();
    await clickShare(written);

    const sharedText = written[0];
    expect(sharedText).not.toContain('📝');
  });

  // ── 3. Notes from multiple milestones all appear in the shared text ──────────
  it('includes notes from all milestones that have notes', async () => {
    const progress = buildProgress({
      week1:      { completed: true,  note: 'Week 1 was tough but rewarding.' },
      weeks2to4:  { completed: true,  note: 'Habits are forming nicely.' },
      months2to3: { completed: false, note: 'Blood test booked for next month.' },
      longTerm:   { completed: false, note: 'Excited to hit the target!' },
    });
    seedLocalStorage(progress);

    const { written } = stubClipboard();
    await renderTracker();
    await clickShare(written);

    const sharedText = written[0];
    expect(sharedText).toContain(`📝 "Week 1 was tough but rewarding."`);
    expect(sharedText).toContain(`📝 "Habits are forming nicely."`);
    expect(sharedText).toContain(`📝 "Blood test booked for next month."`);
    expect(sharedText).toContain(`📝 "Excited to hit the target!"`);
  });

  // ── 4. Exactly one 📝 line per milestone that has a note ────────────────────
  it('adds exactly one 📝 line per milestone that has a note and none for the rest', async () => {
    // Only week1 and months2to3 have notes; weeks2to4 and longTerm do not
    const progress = buildProgress({
      week1:      { note: 'My first note.' },
      months2to3: { note: 'Blood tests scheduled.' },
    });
    seedLocalStorage(progress);

    const { written } = stubClipboard();
    await renderTracker();
    await clickShare(written);

    const sharedText = written[0];

    // Count occurrences of 📝 — should be exactly 2
    const noteLineCount = (sharedText.match(/📝/g) ?? []).length;
    expect(noteLineCount).toBe(2);

    expect(sharedText).toContain(`📝 "My first note."`);
    expect(sharedText).toContain(`📝 "Blood tests scheduled."`);
  });

});
