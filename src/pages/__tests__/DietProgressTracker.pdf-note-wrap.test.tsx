// @vitest-environment jsdom
/**
 * Regression tests: DietProgressTracker — PDF milestone block height when a
 * note wraps to multiple lines.
 *
 * The milestone block height used to be fixed:
 *
 *   blockH = 10 + (tipText ? 8 : 0) + (entry.note ? 8 : 0)
 *
 * which added only 8mm for a note regardless of how many lines it wrapped to,
 * so a long note overflowed the rounded rectangle and obscured the next
 * milestone block.  blockH is now computed from the actual line count that
 * splitTextToSize returns.
 *
 * The jsPDF mock here (unlike the single-line mock in the sibling suite)
 * wraps text realistically into multiple lines and records the coordinates of
 * every text() and roundedRect() call, so we can assert geometrically that
 * single-page notes stay inside their milestone block and oversized cards
 * stop at the bottom margin without losing continuation text.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { DietProgressTracker, RECOVERY_MILESTONES, type DietProgress } from '../Dashboard';
import type { Finding } from '../../components/LandingPage';
import { sensitiveSessionStorage as localStorage } from '../../privacy/storage';

// ─── Captured call logs (populated by the jsPDF mock below) ───────────────────

interface TextCall { text: string; x: number; y: number; page: number }
interface RectCall { x: number; y: number; w: number; h: number; style?: string; page: number }

const textCalls: TextCall[] = [];
const roundedRectCalls: RectCall[] = [];
const saveCalls: string[] = [];
let currentPage = 1;
let pageCount = 1;

// Wrap text into chunks of at most `max` characters on word boundaries —
// a realistic stand-in for jsPDF.splitTextToSize.
const WRAP_CHARS = 55;
function wrapText(text: string, max = WRAP_CHARS): string[] {
  const words = String(text).split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    if (line && (line + ' ' + w).length > max) {
      lines.push(line);
      line = w;
    } else {
      line = line ? line + ' ' + w : w;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [''];
}

vi.mock('jspdf', () => {
  function MockJsPDF() { /* empty */ }

  MockJsPDF.prototype.internal = {
    pageSize: { getWidth: () => 210, getHeight: () => 297 },
    getNumberOfPages: () => pageCount,
  };
  MockJsPDF.prototype.setFillColor  = function() {};
  MockJsPDF.prototype.setDrawColor  = function() {};
  MockJsPDF.prototype.setTextColor  = function() {};
  MockJsPDF.prototype.setFont       = function() {};
  MockJsPDF.prototype.setFontSize   = function() {};
  MockJsPDF.prototype.setPage       = function(page: number) { currentPage = page; };
  MockJsPDF.prototype.rect          = function() {};
  MockJsPDF.prototype.line          = function() {};
  MockJsPDF.prototype.addPage       = function() { currentPage = ++pageCount; };
  MockJsPDF.prototype.getTextWidth  = function() { return 30; };
  MockJsPDF.prototype.roundedRect = function(x: number, y: number, w: number, h: number, _rx: number, _ry: number, style?: string) {
    roundedRectCalls.push({ x, y, w, h, style, page: currentPage });
  };
  // Realistic multi-line wrapping mock
  MockJsPDF.prototype.splitTextToSize = function(text: string) { return wrapText(text); };
  MockJsPDF.prototype.text = function(text: string, x: number, y: number) {
    textCalls.push({ text: String(text), x, y, page: currentPage });
  };
  MockJsPDF.prototype.save   = function(filename: string) { saveCalls.push(filename); };
  MockJsPDF.prototype.output = function() { return '%PDF-1.4\n%%EOF'; };

  return { jsPDF: MockJsPDF };
});

// ─── Constants / helpers ───────────────────────────────────────────────────────

const PATIENT_EMAIL = 'note-wrap-pdf@example.com';
const STORAGE_KEY   = `kb_diet_progress_${PATIENT_EMAIL}`;
const MARGIN = 15;
const CONTENT_W = 210 - MARGIN * 2; // 180 — width of every milestone block rect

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

function stubFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, opts?: RequestInit) => {
      const u      = String(url);
      const method = opts?.method?.toUpperCase() ?? 'GET';
      if (u.includes('/api/diet-progress') && method === 'GET') {
        return Promise.resolve(new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }));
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
  await act(async () => {
    render(
      <DietProgressTracker
        email={PATIENT_EMAIL}
        abnormalCount={ABNORMAL_FINDINGS.length}
        abnormalFindings={ABNORMAL_FINDINGS}
      />,
    );
  });
}

async function clickExport() {
  const btn = await screen.findByTestId('button-export-progress');
  await act(async () => { fireEvent.click(btn); });
  await waitFor(() => expect(saveCalls.length).toBeGreaterThan(0), { timeout: 5000 });
}

/** Milestone block rects: full-content-width rounded rects drawn fill+stroke. */
function milestoneBlockRects(): RectCall[] {
  return roundedRectCalls.filter(r => r.style === 'FD' && r.x === MARGIN && r.w === CONTENT_W);
}

/** All text calls whose text starts with the given prefix. */
function textCallsStartingWith(prefix: string): TextCall[] {
  return textCalls.filter(t => t.text.startsWith(prefix));
}

/** The block rect that contains a given text baseline y (top ≤ y). */
function containingBlock({ y: yBaseline, page }: TextCall): RectCall | undefined {
  const candidates = milestoneBlockRects().filter(r => r.page === page && r.y <= yBaseline);
  return candidates.sort((a, b) => b.y - a.y)[0];
}

// A note long enough to wrap to several lines with the 55-char wrap mock.
const LONG_NOTE =
  'This is an extremely long personal note that the patient has written ' +
  'to describe their experience during the recovery milestone in great detail. ' +
  'It contains multiple sentences and would normally wrap across several lines ' +
  'in the generated PDF document layout engine when rendered on the page.';

beforeEach(() => {
  window.sessionStorage.clear();
  textCalls.length = 0;
  roundedRectCalls.length = 0;
  saveCalls.length = 0;
  currentPage = 1;
  pageCount = 1;
  vi.clearAllMocks();
  stubFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('DietProgressTracker — PDF block height with wrapped notes', () => {

  it('wraps a long note into multiple rendered lines', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(buildProgress({ week1: { note: LONG_NOTE } })));
    await renderTracker();
    await clickExport();

    // Sanity: the mock actually wrapped the note into ≥ 2 lines.
    const firstNoteLine = textCallsStartingWith('Note:');
    expect(firstNoteLine.length).toBe(1);
    const noteX = firstNoteLine[0].x;
    // Continuation lines share the same x and immediately follow at +4mm steps.
    const continuation = textCalls.filter(
      t => t.x === noteX && t.y > firstNoteLine[0].y && LONG_NOTE.includes(t.text),
    );
    expect(continuation.length).toBeGreaterThanOrEqual(1);
  });

  it('keeps every wrapped note line inside its milestone block rectangle', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(buildProgress({ week1: { note: LONG_NOTE } })));
    await renderTracker();
    await clickExport();

    const noteStart = textCallsStartingWith('Note:')[0];
    expect(noteStart).toBeDefined();
    const block = containingBlock(noteStart);
    expect(block).toBeDefined();

    // All note lines: the "Note:" line plus subsequent lines at the same x
    // that belong to the long note text.
    const noteLines = textCalls.filter(
      t => t.x === noteStart.x && t.y >= noteStart.y &&
           (t.text.startsWith('Note:') || LONG_NOTE.includes(t.text)),
    );
    expect(noteLines.length).toBeGreaterThanOrEqual(2);

    // Every note-line baseline must stay within the block: y ≤ blockTop + blockH.
    for (const line of noteLines) {
      expect(line.y).toBeLessThanOrEqual(block!.y + block!.h);
    }
  });

  it('does not let a long note overlap the next milestone block', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(buildProgress({ week1: { note: LONG_NOTE } })));
    await renderTracker();
    await clickExport();

    const blocks = milestoneBlockRects().sort((a, b) => a.y - b.y);
    expect(blocks.length).toBe(RECOVERY_MILESTONES.length);

    // Blocks must not overlap: each block starts after the previous one ends.
    for (let i = 1; i < blocks.length; i++) {
      expect(blocks[i].y).toBeGreaterThanOrEqual(blocks[i - 1].y + blocks[i - 1].h);
    }

    // The last wrapped note line must sit above the top of the second block.
    const noteStart = textCallsStartingWith('Note:')[0];
    const noteLines = textCalls.filter(
      t => t.x === noteStart.x && t.y >= noteStart.y &&
           (t.text.startsWith('Note:') || LONG_NOTE.includes(t.text)),
    );
    const lastLineY = Math.max(...noteLines.map(l => l.y));
    expect(lastLineY).toBeLessThanOrEqual(blocks[1].y);
  });

  it('grows the block height with the number of wrapped lines (regression for fixed 8mm)', async () => {
    const shortNote = 'Short note.';
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(buildProgress({ week1: { note: shortNote }, weeks2to4: { note: LONG_NOTE } })),
    );
    await renderTracker();
    await clickExport();

    const blocks = milestoneBlockRects().sort((a, b) => a.y - b.y);
    expect(blocks.length).toBe(RECOVERY_MILESTONES.length);

    const expectedExtraLines = wrapText(`Note: ${LONG_NOTE}`).length - wrapText(`Note: ${shortNote}`).length;
    expect(expectedExtraLines).toBeGreaterThanOrEqual(1);
    // Block with the long note must be taller by exactly 4mm per extra line.
    expect(blocks[1].h - blocks[0].h).toBe(expectedExtraLines * 4);
  });

  it('never draws text past the bottom margin for a note that exceeds one full page', async () => {
    // ~40 repetitions × ~90 chars ≈ 3 600 chars → ~65 wrapped lines at 55 chars,
    // a blockH of ~270 mm which overflows the 267 mm content area of an A4 page.
    const VERY_LONG_NOTE = Array(40)
      .fill('This patient note is intentionally very long to trigger PDF page-overflow during export. ')
      .join('');

    localStorage.setItem(STORAGE_KEY, JSON.stringify(buildProgress({ week1: { note: VERY_LONG_NOTE } })));
    await renderTracker();
    await clickExport();

    const PAGE_H = 297;
    const BOTTOM_MARGIN = PAGE_H - MARGIN; // 282 mm for A4

    // The PDF footer is intentionally drawn at pageH - 7.5 (below the bottom
    // content margin, in the margin gutter).  Exclude it from the check so
    // only content text — headings, milestone labels, and note lines — is
    // verified against the bottom margin.
    const FOOTER_STRINGS = ['Generated by Kritrima', 'Page '];
    const contentCalls = textCalls.filter(
      t => !FOOTER_STRINGS.some(f => t.text.startsWith(f)),
    );

    // No content text call may land past the bottom content margin.
    // The paginator must have started a new page for overflow lines.
    for (const call of contentCalls) {
      expect(call.y).toBeLessThanOrEqual(BOTTOM_MARGIN);
    }
  });

  it.each([
    { repetitions: 40, completed: false, minimumNotePages: 2 },
    { repetitions: 90, completed: true, minimumNotePages: 3 },
  ])('clamps an oversized card and preserves its note ($repetitions repetitions, completed=$completed)', async ({
    repetitions, completed, minimumNotePages,
  }) => {
    const note = Array(repetitions)
      .fill('This patient note is intentionally very long to trigger PDF page-overflow during export.')
      .join(' ');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(buildProgress({ week1: { note, completed } })));
    await renderTracker();
    await clickExport();

    const blocks = milestoneBlockRects();
    expect(blocks).toHaveLength(RECOVERY_MILESTONES.length);
    for (const block of blocks) {
      expect(block.y).toBeGreaterThanOrEqual(MARGIN);
      expect(block.h).toBeGreaterThan(0);
      expect(block.y + block.h).toBeLessThanOrEqual(297 - MARGIN);
    }
    // The first card is clamped to the usable height of a fresh page.
    expect(blocks[0].y).toBe(MARGIN);
    expect(blocks[0].h).toBe(297 - MARGIN * 2);

    // Compare the exact ordered lines, not just coordinates, so pagination
    // cannot silently drop or duplicate any of the patient's note.
    const expectedLines = wrapText(`Note: ${note}`);
    const noteStartIndex = textCalls.findIndex(call => call.text.startsWith('Note:'));
    expect(noteStartIndex).toBeGreaterThanOrEqual(0);
    const noteCalls = textCalls.slice(noteStartIndex, noteStartIndex + expectedLines.length);
    expect(noteCalls.map(call => call.text)).toEqual(expectedLines);
    expect(new Set(noteCalls.map(call => call.page)).size).toBeGreaterThanOrEqual(minimumNotePages);
    for (const call of noteCalls) {
      expect(call.y).toBeGreaterThanOrEqual(MARGIN);
      expect(call.y).toBeLessThanOrEqual(297 - MARGIN);
    }
    // The fallback intentionally leaves continuation lines unshaded.
    const continuationCalls = noteCalls.filter(call => call.page > blocks[0].page);
    expect(continuationCalls.length).toBeGreaterThan(0);
    for (const call of continuationCalls) {
      expect(containingBlock(call)).toBeUndefined();
    }

    const lastNote = noteCalls[noteCalls.length - 1];
    const nextBlock = blocks[1];
    expect(nextBlock.page).toBeGreaterThanOrEqual(lastNote.page);
    if (nextBlock.page === lastNote.page) {
      expect(nextBlock.y).toBeGreaterThan(lastNote.y);
    }
  });
});
