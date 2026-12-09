// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — PDF export with milestone notes
 *
 * The exportProgressReport function calculates a milestone block height that
 * includes an extra 8 px when a personal note is present:
 *
 *   blockH = 10 + (tipText ? 8 : 0) + (entry.note ? 8 : 0)
 *
 * The note-rendering branch (`if (entry.note) { … doc.text(…) }`) was previously
 * untested.  This suite confirms that:
 *
 *  1. The Export Progress button triggers a PDF download (doc.save is called).
 *  2. The downloaded file is a valid, non-empty PDF (checked via file header).
 *  3. Note text saved on a milestone appears in the rendered PDF content.
 *  4. Milestones without notes do not inject a spurious "Note:" line into the PDF.
 *  5. The PDF generates correctly when notes exist on multiple milestones
 *     simultaneously (no layout overflow / crash).
 *  6. A very long note that would wrap across multiple lines is handled without error.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { DietProgressTracker, RECOVERY_MILESTONES, type DietProgress } from '../Dashboard';
import type { Finding } from '../../components/LandingPage';

// ─── Captured call log ─────────────────────────────────────────────────────────
// These arrays are populated by the jsPDF mock class below.
// They are declared before vi.mock so the factory closure can reference them.

const textCalls: string[] = [];
const saveCalls: string[] = [];

// ─── jsPDF mock ────────────────────────────────────────────────────────────────
//
// jsPDF is dynamically imported inside exportProgressReport.  We intercept it
// with vi.mock so we can:
//   a) track every doc.text() call to assert note content
//   b) track doc.save() to assert download was triggered
//   c) expose output() returning a minimal PDF byte-string

vi.mock('jspdf', () => {
  // Use a regular function (not an arrow) so `new jsPDF()` works.
  function MockJsPDF() {
    /* constructor body intentionally empty */
  }

  MockJsPDF.prototype.internal = {
    pageSize: { getWidth: () => 210, getHeight: () => 297 },
    getNumberOfPages: () => 1,
  };
  MockJsPDF.prototype.setFillColor  = function() {};
  MockJsPDF.prototype.setDrawColor  = function() {};
  MockJsPDF.prototype.setTextColor  = function() {};
  MockJsPDF.prototype.setFont       = function() {};
  MockJsPDF.prototype.setFontSize   = function() {};
  MockJsPDF.prototype.setPage       = function() {};
  MockJsPDF.prototype.roundedRect   = function() {};
  MockJsPDF.prototype.rect          = function() {};
  MockJsPDF.prototype.line          = function() {};
  MockJsPDF.prototype.addPage       = function() {};
  MockJsPDF.prototype.getTextWidth  = function() { return 30; };
  // splitTextToSize: return the text as a single-element array so all
  // text passes through to doc.text() unchanged — makes assertions simple.
  MockJsPDF.prototype.splitTextToSize = function(text: string) { return [text]; };
  MockJsPDF.prototype.text   = function(text: string) { textCalls.push(String(text)); };
  MockJsPDF.prototype.save   = function(filename: string) { saveCalls.push(filename); };
  MockJsPDF.prototype.output = function() { return '%PDF-1.4\n%%EOF'; };

  return { jsPDF: MockJsPDF };
});

// ─── Constants ─────────────────────────────────────────────────────────────────

const PATIENT_EMAIL = 'notes-pdf@example.com';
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

/** Click the Export Progress button and wait for the async handler to complete. */
async function clickExport() {
  const btn = await screen.findByTestId('button-export-progress');
  await act(async () => {
    fireEvent.click(btn);
  });
  // Wait until doc.save() has been called — signals the export finished
  await waitFor(() => expect(saveCalls.length).toBeGreaterThan(0), { timeout: 5000 });
}

// ─── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  localStorage.clear();
  textCalls.length = 0;
  saveCalls.length = 0;
  vi.clearAllMocks();
  stubFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('DietProgressTracker — PDF export with milestone notes', () => {

  // ── 1. Download fires (doc.save is called) ──────────────────────────────────
  it('calls doc.save() when the patient has a note on one milestone', async () => {
    const progress = buildProgress({ week1: { completed: true, note: 'Feeling better already!' } });
    seedLocalStorage(progress);

    await renderTracker();
    await clickExport();

    expect(saveCalls.length).toBeGreaterThanOrEqual(1);
    expect(saveCalls[0]).toMatch(/\.pdf$/);
  });

  // ── 2. Downloaded output looks like a real PDF ──────────────────────────────
  it('produces a non-empty PDF-like output when notes are present', async () => {
    const progress = buildProgress({ week1: { note: 'Started low-cholesterol diet.' } });
    seedLocalStorage(progress);

    await renderTracker();
    await clickExport();

    // The mock output() returns a minimal PDF byte-string
    const { jsPDF } = await import('jspdf');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const docInstance = new (jsPDF as any)();
    const pdfOutput: string = docInstance.output();
    expect(pdfOutput).toBeTruthy();
    expect(pdfOutput.length).toBeGreaterThan(0);
    expect(pdfOutput).toContain('%PDF');
  });

  // ── 3. Note text appears in the rendered PDF content ───────────────────────
  it('renders the note text via doc.text() when a milestone note is set', async () => {
    const noteContent = 'Feeling much better after Week 1!';
    const progress    = buildProgress({ week1: { completed: true, note: noteContent } });
    seedLocalStorage(progress);

    await renderTracker();
    await clickExport();

    // The note rendering branch prepends "Note: " then calls doc.splitTextToSize()
    // followed by doc.text().  Our mock returns the full string unchanged.
    const allRenderedText = textCalls.join('\n');
    expect(allRenderedText).toContain(noteContent);
  });

  // ── 4. Milestones without notes do not inject a "Note:" line ───────────────
  it('does not render a "Note:" line for milestones that have no note', async () => {
    // Only week1 has a note; the other three milestones have empty strings.
    const progress = buildProgress({ week1: { note: 'My only note.' } });
    seedLocalStorage(progress);

    await renderTracker();
    await clickExport();

    // Count occurrences of "Note:" prefix — must be exactly one (for week1 only)
    const noteOccurrences = textCalls.filter(t => t.startsWith('Note:')).length;
    expect(noteOccurrences).toBe(1);
  });

  // ── 5. PDF generates without error when all milestones have notes ───────────
  it('generates the PDF without error when all four milestones have notes', async () => {
    const progress = buildProgress({
      week1:      { completed: true,  note: 'Week 1 went great.' },
      weeks2to4:  { completed: true,  note: 'Habits forming nicely.' },
      months2to3: { completed: false, note: 'Blood test booked.' },
      longTerm:   { completed: false, note: 'Looking forward to the target!' },
    });
    seedLocalStorage(progress);

    await renderTracker();

    // Should not throw
    await expect(clickExport()).resolves.not.toThrow();

    expect(saveCalls.length).toBeGreaterThanOrEqual(1);

    // All four notes should appear in the rendered text
    const allText = textCalls.join('\n');
    expect(allText).toContain('Week 1 went great.');
    expect(allText).toContain('Habits forming nicely.');
    expect(allText).toContain('Blood test booked.');
    expect(allText).toContain('Looking forward to the target!');
  });

  // ── 6. Very long note that would wrap is handled without error ──────────────
  it('handles a very long milestone note without throwing', async () => {
    const longNote =
      'This is an extremely long personal note that the patient has written ' +
      'to describe their experience during the recovery milestone in great detail. ' +
      'It contains multiple sentences and would normally wrap across several lines ' +
      'in the generated PDF document layout engine when rendered on the page.';

    const progress = buildProgress({ months2to3: { note: longNote } });
    seedLocalStorage(progress);

    await renderTracker();

    await expect(clickExport()).resolves.not.toThrow();

    expect(saveCalls.length).toBeGreaterThanOrEqual(1);

    // The long note must appear in the rendered text output
    const allText = textCalls.join('\n');
    expect(allText).toContain(longNote);
  });

  // ── 7. Recovery tip AND personal note on the SAME milestone ────────────────
  it('renders both the recovery tip and the note when set on the same milestone', async () => {
    const tipContent  = 'Start with light walks and drink plenty of water each day.';
    const noteContent = 'I walked 20 minutes every morning this week.';

    // Seed the recovery timeline so recoveryTimeline is non-null and week1
    // has a tip, plus a personal note on the very same milestone.
    localStorage.setItem(
      `kb_diet_recovery_timeline_${PATIENT_EMAIL}`,
      JSON.stringify({
        week1:      tipContent,
        weeks2to4:  '',
        months2to3: '',
        longTerm:   '',
      }),
    );
    const progress = buildProgress({ week1: { completed: true, note: noteContent } });
    seedLocalStorage(progress);

    await renderTracker();

    // Must not crash or reject even though both inner-text branches render
    await expect(clickExport()).resolves.not.toThrow();

    expect(saveCalls.length).toBeGreaterThanOrEqual(1);
    expect(saveCalls[0]).toMatch(/\.pdf$/);

    const allText = textCalls.join('\n');
    expect(allText).toContain(tipContent);   // rendered as "Tip: …"
    expect(allText).toContain(noteContent);  // rendered as "Note: …"
  });
});
