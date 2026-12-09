// @vitest-environment jsdom
/**
 * Tests: DietProgressTracker — PDF export filename sanitisation
 *
 * The export filename is derived from the patient email:
 *
 *   doc.save(`recovery-progress-${(email || 'Patient').replace(/[^a-z0-9]/gi, '-').toLowerCase()}.pdf`)
 *
 * Characters such as dots, plus signs, at-signs, and long subdomains are
 * common in real email addresses but are not universally safe in OS filenames.
 * This suite confirms that:
 *
 *  1. The filename uses only alphanumerics and hyphens for a complex email.
 *  2. The file is a valid, non-empty PDF (starts with %PDF).
 *  3. A plain email (no special chars) still produces a well-formed filename.
 *  4. The "recovery-progress-" prefix and ".pdf" suffix are preserved.
 *  5. All special-character variants (dots, plus, at, subdomain) are replaced.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { DietProgressTracker, RECOVERY_MILESTONES, type DietProgress } from '../Dashboard';
import type { Finding } from '../../components/LandingPage';

// ─── Captured call log ─────────────────────────────────────────────────────────

const saveCalls: string[] = [];
const textCalls: string[] = [];
const pdfOutputs: string[] = [];

// ─── jsPDF mock ────────────────────────────────────────────────────────────────
//
// jsPDF is dynamically imported inside exportProgressReport.  We intercept it
// with vi.mock so we can:
//   a) track doc.save() filename to verify sanitisation
//   b) generate real PDF bytes without triggering a browser download

vi.mock('jspdf', async importOriginal => {
  const actual = await importOriginal<typeof import('jspdf')>();
  function MockJsPDF() {
    const doc = new actual.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const textSpy = vi.spyOn(doc, 'text');
    vi.spyOn(doc, 'save').mockImplementation((filename = 'document.pdf') => {
      saveCalls.push(filename);
      for (const [text] of textSpy.mock.calls) {
        textCalls.push(...(Array.isArray(text) ? text.map(String) : [String(text)]));
      }
      pdfOutputs.push(doc.output());
      return doc;
    });
    return doc;
  }

  return { jsPDF: MockJsPDF };
});

// ─── Constants ─────────────────────────────────────────────────────────────────

/** Email with dots, a plus tag, at-sign, and a multi-part TLD subdomain. */
const SPECIAL_EMAIL = 'first.last+tag@example.co.in';

/** Plain email — no characters outside [a-zA-Z0-9@.] */
const PLAIN_EMAIL = 'patient@example.com';

const STORAGE_KEY_SPECIAL = `kb_diet_progress_${SPECIAL_EMAIL}`;
const STORAGE_KEY_PLAIN   = `kb_diet_progress_${PLAIN_EMAIL}`;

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

function seedLocalStorage(key: string, progress: DietProgress) {
  localStorage.setItem(key, JSON.stringify(progress));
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

async function renderTracker(email: string) {
  let result: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <DietProgressTracker
        email={email}
        abnormalCount={ABNORMAL_FINDINGS.length}
        abnormalFindings={ABNORMAL_FINDINGS}
      />,
    );
  });
  return result!;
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
  pdfOutputs.length = 0;
  vi.clearAllMocks();
  stubFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe('DietProgressTracker — PDF export filename sanitisation', () => {
  it.each([
    ['CJK local part and domain', '患者@例子.测试', 'Not shown (unsupported script)'],
    ['Devanagari local part and domain', 'रोगी@उदाहरण.भारत', 'Not shown (unsupported script)'],
    ['mixed Latin and CJK', 'patient@例子.test', 'Not shown (unsupported script)'],
    ['Latin accents and a decomposable character', 'josé.ā@example.com', 'josé.a@example.com'],
    ['empty email fallback', '', 'Patient'],
  ])('exports a PDF with a font-safe patient label: %s', async (_description, email, expectedLabel) => {
    await renderTracker(email);
    await clickExport();

    const patientHeaders = textCalls.filter(text => text.startsWith('Patient: '));
    expect(patientHeaders).toHaveLength(1);
    expect(patientHeaders[0]).toContain(`Patient: ${expectedLabel}   |   Exported: `);
    expect(patientHeaders[0]).not.toMatch(/[^\u0000-\u00ff]/);
    if (expectedLabel === 'Not shown (unsupported script)') {
      const referenceIndex = textCalls.indexOf('Patient reference (URL-encoded email):');
      expect(referenceIndex).toBeGreaterThan(-1);
      const referenceEnd = textCalls.indexOf('Abnormal Parameters Under Recovery', referenceIndex);
      const encodedReference = textCalls.slice(referenceIndex + 1, referenceEnd).join('');
      expect(decodeURIComponent(encodedReference)).toBe(email);
      // The notice and reference are present in actual generated PDF bytes.
      expect(pdfOutputs[0]).toContain('Not shown \\(unsupported script\\)');
      expect(pdfOutputs[0]).toContain(encodedReference.slice(0, 20));
      expect(patientHeaders[0]).not.toContain('?');
    } else {
      expect(textCalls).not.toContain('Patient reference (URL-encoded email):');
    }
    expect(pdfOutputs[0]).toMatch(/^%PDF-/);
    expect(pdfOutputs[0].length).toBeGreaterThan(1000);
    expect(saveCalls).toEqual([
      `recovery-progress-${(email || 'Patient').replace(/[^a-z0-9]/gi, '-').toLowerCase()}.pdf`,
    ]);
    expect(screen.getByTestId('button-export-progress')).not.toBeDisabled();
    expect(screen.queryByText("Couldn't generate the PDF — please try again.")).not.toBeInTheDocument();
  });

  // ── 1. Complex email → filename contains only alphanumerics and hyphens ──────
  it('produces a filename with only alphanumerics and hyphens for a complex email', async () => {
    seedLocalStorage(STORAGE_KEY_SPECIAL, buildProgress());

    await renderTracker(SPECIAL_EMAIL);
    await clickExport();

    expect(saveCalls.length).toBeGreaterThanOrEqual(1);

    const filename = saveCalls[0];

    // Strip the .pdf suffix before checking the body characters
    expect(filename).toMatch(/\.pdf$/);
    const body = filename.replace(/\.pdf$/, '');

    // Body must contain only alphanumerics and hyphens
    expect(body).toMatch(/^[a-z0-9-]+$/);
  });

  // ── 2. Output is a valid, non-empty PDF ─────────────────────────────────────
  it('produces a valid non-empty PDF for a complex email', async () => {
    seedLocalStorage(STORAGE_KEY_SPECIAL, buildProgress());

    await renderTracker(SPECIAL_EMAIL);
    await clickExport();

    const pdfOutput = pdfOutputs[0];

    expect(pdfOutput).toBeTruthy();
    expect(pdfOutput.length).toBeGreaterThan(0);
    expect(pdfOutput).toContain('%PDF');
  });

  // ── 3. Plain email still produces a well-formed filename ────────────────────
  it('produces a well-formed filename for a plain email with no special characters', async () => {
    seedLocalStorage(STORAGE_KEY_PLAIN, buildProgress());

    await renderTracker(PLAIN_EMAIL);
    await clickExport();

    expect(saveCalls.length).toBeGreaterThanOrEqual(1);

    const filename = saveCalls[0];
    expect(filename).toMatch(/\.pdf$/);

    const body = filename.replace(/\.pdf$/, '');
    expect(body).toMatch(/^[a-z0-9-]+$/);
  });

  // ── 4. Prefix and suffix are preserved ──────────────────────────────────────
  it('preserves the "recovery-progress-" prefix and ".pdf" suffix in the filename', async () => {
    seedLocalStorage(STORAGE_KEY_SPECIAL, buildProgress());

    await renderTracker(SPECIAL_EMAIL);
    await clickExport();

    const filename = saveCalls[0];
    expect(filename).toMatch(/^recovery-progress-.+\.pdf$/);
  });

  // ── 5. Every special character in the email is replaced ─────────────────────
  it('replaces dots, plus signs, at-sign, and subdomain separators with hyphens', async () => {
    seedLocalStorage(STORAGE_KEY_SPECIAL, buildProgress());

    await renderTracker(SPECIAL_EMAIL);
    await clickExport();

    const filename = saveCalls[0];

    // None of the original special characters should appear in the filename body
    const body = filename.replace(/\.pdf$/, '').replace(/^recovery-progress-/, '');

    expect(body).not.toContain('.');
    expect(body).not.toContain('+');
    expect(body).not.toContain('@');

    // The sanitised body must be non-empty (email was not completely erased)
    expect(body.length).toBeGreaterThan(0);
  });

  // ── 6. Filename is lowercase ─────────────────────────────────────────────────
  it('produces a lowercase filename regardless of the email casing', async () => {
    const mixedCaseEmail = 'First.Last+TAG@Example.CO.IN';
    const storageKey = `kb_diet_progress_${mixedCaseEmail}`;
    seedLocalStorage(storageKey, buildProgress());

    // Re-stub fetch for this email
    vi.unstubAllGlobals();
    stubFetch();

    await renderTracker(mixedCaseEmail);
    await clickExport();

    const filename = saveCalls[0];
    expect(filename).toBe(filename.toLowerCase());
  });
});
