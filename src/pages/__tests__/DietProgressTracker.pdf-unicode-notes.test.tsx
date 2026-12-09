// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — PDF export with Unicode milestone notes
 *
 * Patients can type anything into milestone note fields: emojis, non-Latin
 * scripts, arrows, smart quotes, etc.  jsPDF's built-in helvetica font only
 * supports the WinAnsi (cp1252) character set, so unsupported characters would
 * silently render as blank spaces or garbage glyphs.
 *
 * This suite confirms that:
 *  1. Export completes when notes contain emoji / non-Latin text.
 *  2. Note text is attempted to be rendered (doc.text called with it).
 *  3. No character outside the Latin-1 range (charCode > 0xFF) reaches
 *     doc.text for note text.
 *  4. Abnormal-finding fields (parameter, value, normalRange) are also
 *     sanitised before reaching doc.text.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { DietProgressTracker, type DietProgress } from '../Dashboard';
import type { Finding } from '../../components/LandingPage';

// ─── Captured call logs ────────────────────────────────────────────────────────

const saveCalls: string[] = [];
const textCalls: string[] = [];

// ─── jsPDF mock ────────────────────────────────────────────────────────────────

vi.mock('jspdf', () => {
  function MockJsPDF() {
    /* constructor body intentionally empty */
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
  MockJsPDF.prototype.text            = function(text: string) { textCalls.push(String(text)); };
  MockJsPDF.prototype.save            = function(filename: string) { saveCalls.push(filename); };
  MockJsPDF.prototype.output          = function() { return '%PDF-1.4\n%%EOF'; };

  return { jsPDF: MockJsPDF };
});

// ─── Constants ─────────────────────────────────────────────────────────────────

const EMAIL = 'patient-notes@example.com';
const STORAGE_KEY = `kb_diet_progress_${EMAIL}`;

/** Progress with notes containing emoji, non-Latin scripts, and arrows. */
const UNICODE_NOTE_PROGRESS: DietProgress = {
  startDate: '2025-01-01',
  milestones: {
    week1:      { completed: true,  completedAt: '2025-01-07', note: 'Felt great! 🎉 Very motivated → keep going' },
    weeks2to4:  { completed: false, completedAt: null,          note: 'दाल चावल खाया और ठीक रहा' },
    months2to3: { completed: false, completedAt: null,          note: 'Check ferritin ✓ next week' },
    longTerm:   { completed: false, completedAt: null,          note: '' },
  },
};

/** Abnormal findings with non-ASCII characters in value and normalRange. */
const UNICODE_FINDINGS: Finding[] = [
  {
    id: 'f1',
    parameter: 'Iron — Serum',      // em-dash in parameter name
    value: '45 μg/dL',              // Greek mu
    normalRange: '60–170 μg/dL',    // en-dash + Greek mu
    status: 'warning',
    explanation: 'Low iron.',
    precautions: [],
    diet: [],
    risks: [],
    futureAnalysis: '',
  },
];

// ─── Helpers ───────────────────────────────────────────────────────────────────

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
  await act(async () => {
    render(
      <DietProgressTracker
        email={EMAIL}
        abnormalCount={UNICODE_FINDINGS.length}
        abnormalFindings={UNICODE_FINDINGS}
      />,
    );
  });
}

async function clickExport() {
  const btn = await screen.findByTestId('button-export-progress');
  await act(async () => {
    fireEvent.click(btn);
  });
  await waitFor(() => expect(saveCalls.length).toBeGreaterThan(0), { timeout: 5000 });
}

// ─── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  localStorage.clear();
  saveCalls.length = 0;
  textCalls.length = 0;
  vi.clearAllMocks();
  stubFetch();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(UNICODE_NOTE_PROGRESS));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('DietProgressTracker — PDF export with Unicode milestone notes', () => {

  // ── 1. Export completes without throwing ────────────────────────────────────
  it('completes doc.save() when milestone notes contain emoji / non-Latin text', async () => {
    await renderTracker();
    await clickExport();

    expect(saveCalls.length).toBe(1);
    expect(saveCalls[0]).toMatch(/^recovery-progress-.+\.pdf$/);
  });

  // ── 2. Note content is rendered ─────────────────────────────────────────────
  it('calls doc.text with content from each non-empty milestone note', async () => {
    await renderTracker();
    await clickExport();

    const allText = textCalls.join('\n');
    // Safe ASCII fragments that must survive sanitisation
    expect(allText).toContain('Felt great');         // week1 note
    expect(allText).toContain('keep going');         // week1 note after arrow
    expect(allText).toContain('Check ferritin');     // months2to3 note
  });

  // ── 3. No character outside Latin-1 reaches doc.text for note lines ─────────
  it('ensures all characters in note lines are within the cp1252 range', async () => {
    await renderTracker();
    await clickExport();

    // Filter to lines that contain note content (keyed by safe fragments)
    const noteLines = textCalls.filter(t =>
      t.includes('Felt great') || t.includes('keep going') ||
      t.includes('Check ferritin') || t.includes('Note:'),
    );
    expect(noteLines.length).toBeGreaterThanOrEqual(1);

    for (const line of noteLines) {
      for (const ch of line) {
        expect(
          ch.charCodeAt(0),
          `Character "${ch}" (U+${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}) outside cp1252 range reached doc.text`,
        ).toBeLessThanOrEqual(0xFF);
      }
    }
  });

  // ── 4. Arrow in note is transliterated, not dropped ─────────────────────────
  it('transliterates arrow in note text rather than dropping it', async () => {
    await renderTracker();
    await clickExport();

    const allText = textCalls.join('\n');
    // '→' should become '->'
    expect(allText).toContain('->');
    // The original arrow must not appear
    expect(allText).not.toContain('\u2192');
  });

  // ── 5. Abnormal-finding fields are sanitised ────────────────────────────────
  it('sanitises abnormal-finding parameter, value, and normalRange before rendering', async () => {
    await renderTracker();
    await clickExport();

    const allText = textCalls.join('\n');

    // em-dash in parameter name transliterated to '-'
    expect(allText).toContain('Iron - Serum');
    // Greek mu (μ, U+03BC) outside cp1252 must not reach doc.text
    expect(allText).not.toContain('\u03BC');
    // en-dash in normal range transliterated to '-'
    expect(allText).toContain('60-170');

    // The specific finding-related text calls must all be within Latin-1
    const findingLines = textCalls.filter(t =>
      t.includes('Iron') || t.includes('Serum') ||
      t.includes('45') || t.includes('60-170') ||
      t.includes('WARNING') || t.includes('warning'),
    );
    expect(findingLines.length).toBeGreaterThanOrEqual(1);
    for (const line of findingLines) {
      for (const ch of line) {
        expect(
          ch.charCodeAt(0),
          `Unsanitised character "${ch}" (U+${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}) found in finding-related doc.text call`,
        ).toBeLessThanOrEqual(0xFF);
      }
    }
  });
});
