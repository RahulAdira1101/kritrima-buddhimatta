// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — PDF export with Unicode recovery tips
 *
 * AI-generated recovery tips can contain em-dashes, arrows, degree symbols,
 * or non-ASCII characters. jsPDF's built-in helvetica font only supports the
 * WinAnsi (cp1252) character set, so unsupported characters would silently
 * render as blank spaces or garbage glyphs.
 *
 * This suite confirms that:
 *  1. Export completes (doc.save called) when tips contain Unicode characters.
 *  2. Each tip's text is attempted to be rendered (doc.text called with it).
 *  3. Unsupported symbols (arrows, checkmarks) are transliterated so no
 *     character outside the Latin-1 range reaches doc.text.
 *  4. The toPdfSafeText helper maps common typographic characters correctly.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { DietProgressTracker, RECOVERY_MILESTONES, toPdfSafeText, type DietProgress } from '../Dashboard';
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

const EMAIL = 'patient@example.com';
const STORAGE_KEY  = `kb_diet_progress_${EMAIL}`;
const TIMELINE_KEY = `kb_diet_recovery_timeline_${EMAIL}`;

/** Tips containing em-dash, degree symbol, arrows, checkmark, and non-ASCII text. */
const UNICODE_TIMELINE = {
  week1:      'Drink 2–3 litres of water daily — hydration is key',
  weeks2to4:  'Keep food below 40°C → avoid re-heating twice',
  months2to3: 'Schedule blood test ✓ and review ferritin levels',
  longTerm:   'Maintain diet with dāl, sabzī and 30 min of yoga',
};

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
        abnormalCount={ABNORMAL_FINDINGS.length}
        abnormalFindings={ABNORMAL_FINDINGS}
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
  localStorage.setItem(STORAGE_KEY, JSON.stringify(buildProgress()));
  localStorage.setItem(TIMELINE_KEY, JSON.stringify(UNICODE_TIMELINE));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('DietProgressTracker — PDF export with Unicode recovery tips', () => {

  // ── 1. Export completes without throwing ────────────────────────────────────
  it('completes doc.save() when tips contain Unicode characters', async () => {
    await renderTracker();
    await clickExport();

    expect(saveCalls.length).toBe(1);
    expect(saveCalls[0]).toMatch(/^recovery-progress-.+\.pdf$/);
  });

  // ── 2. Every tip is attempted to be rendered ────────────────────────────────
  it('calls doc.text with the content of every recovery tip', async () => {
    await renderTracker();
    await clickExport();

    const allText = textCalls.join('\n');
    // Distinctive fragments from each tip (safe ASCII substrings)
    expect(allText).toContain('litres of water daily');
    expect(allText).toContain('avoid re-heating twice');
    expect(allText).toContain('review ferritin levels');
    expect(allText).toContain('30 min of yoga');
  });

  // ── 3. No character outside Latin-1 reaches the renderer for tips ───────────
  it('transliterates unsupported symbols so tips contain only cp1252-safe characters', async () => {
    await renderTracker();
    await clickExport();

    const tipTexts = textCalls.filter(t =>
      t.includes('water daily') || t.includes('re-heating') ||
      t.includes('ferritin') || t.includes('yoga'),
    );
    expect(tipTexts.length).toBeGreaterThanOrEqual(4);
    for (const t of tipTexts) {
      for (const ch of t) {
        expect(ch.charCodeAt(0)).toBeLessThanOrEqual(0xFF);
      }
    }
    // Arrows and checkmarks were transliterated, not dropped
    const allText = tipTexts.join('\n');
    expect(allText).toContain('->');
    expect(allText).toContain('[x]');
  });

  // ── 4. Degree symbol is preserved (it IS in cp1252) ─────────────────────────
  it('keeps the degree symbol, which helvetica supports', async () => {
    await renderTracker();
    await clickExport();

    expect(textCalls.join('\n')).toContain('40°C');
  });

  // ── 5. Helper unit checks ────────────────────────────────────────────────────
  it('toPdfSafeText maps common typographic characters to safe equivalents', () => {
    expect(toPdfSafeText('2–3 litres — daily')).toBe('2-3 litres - daily');
    expect(toPdfSafeText('“quote” and ‘tick’…')).toBe('"quote" and \'tick\'...');
    expect(toPdfSafeText('A → B ← C ✓ ✗')).toBe('A -> B <- C [x] [ ]');
    expect(toPdfSafeText('dāl and sabzī')).toBe('dal and sabzi');
    expect(toPdfSafeText('₹500 budget')).toBe('Rs. 500 budget');
    expect(toPdfSafeText('40°C stays')).toBe('40°C stays');
    // Untranslatable characters become '?', never silently vanish
    expect(toPdfSafeText('薬')).toBe('?');
    expect(toPdfSafeText('plain ASCII stays')).toBe('plain ASCII stays');
  });
});
