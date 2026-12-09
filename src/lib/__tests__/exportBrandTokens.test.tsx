// @vitest-environment jsdom
/**
 * Brand-palette guard for the documents a patient keeps.
 *
 * The tracker PDF, the simulation report PDF and the printable diet chart all
 * name the palette literally (a PDF has no stylesheet; a standalone HTML file
 * has no Tailwind build), so `src/lib/pdfBrand.ts` is the only place those
 * literals are allowed to live. Every other PDF test stubs `setTextColor` /
 * `setFont` out entirely, which means a hand-edited `doc.setFillColor(255, 0,
 * 0)` or a `color:#ff0000` slipped into the print HTML would pass the whole
 * suite and only be noticed by a patient looking at the file.
 *
 * This suite records the styling calls each export actually makes and scans
 * the generated print HTML, then fails naming the offending value:
 *
 *   1. Every jsPDF colour (setTextColor / setFillColor / setDrawColor) must be
 *      a three-channel RGB triple present in `PDF_COLOR`.
 *   2. Every jsPDF font face (setFont) must be one of `PDF_FONT`.
 *   3. The printable diet chart may only use hexes from `PRINT_COLOR` and font
 *      stacks from `PRINT_FONT` — no stray hex literal, rgb()/hsl() call, or
 *      named CSS colour.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { PDF_COLOR, PDF_FONT, PRINT_COLOR, PRINT_FONT, type Rgb } from '../pdfBrand';
import type { Finding, AnalysisResults } from '../../components/LandingPage';
import type { OntologyResult, SimResult, SimReport } from '../../types/simulation';

// ─── Recorded styling calls ───────────────────────────────────────────────────
// Populated by the jsPDF mock below. `currentDoc` labels which export is being
// generated, so a failure says *which* document drifted.

type StyleCall = { doc: string; method: string; args: unknown[] };

let styleCalls: StyleCall[] = [];
let saveCalls: string[] = [];
let currentDoc = 'PDF export';

vi.mock('jspdf', () => {
  function MockJsPDF() {
    /* constructor body intentionally empty */
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const proto = MockJsPDF.prototype as any;

  const record = (method: string) =>
    function (this: unknown, ...args: unknown[]) {
      styleCalls.push({ doc: currentDoc, method, args });
      return this;
    };

  // The three calls this suite is about — recorded, never stubbed away.
  proto.setFillColor = record('setFillColor');
  proto.setDrawColor = record('setDrawColor');
  proto.setTextColor = record('setTextColor');
  proto.setFont = record('setFont');

  proto.internal = {
    pageSize: { getWidth: () => 210, getHeight: () => 297 },
    getNumberOfPages: () => 2,
  };
  proto.getNumberOfPages = function () { return 2; };
  proto.setFontSize = function () { return this; };
  proto.setPage = function () { return this; };
  proto.addPage = function () { return this; };
  proto.rect = function () { return this; };
  proto.roundedRect = function () { return this; };
  proto.line = function () { return this; };
  proto.getTextWidth = function (t: string) { return String(t).length; };
  proto.splitTextToSize = function (text: string) { return [String(text)]; };
  proto.text = function () { return this; };
  proto.save = function (filename: string) { saveCalls.push(String(filename)); };
  proto.output = function () { return '%PDF-1.4\n%%EOF'; };

  return { jsPDF: MockJsPDF };
});

// ─── Allowed token sets, derived from pdfBrand.ts (never hardcoded here) ──────

const rgbKey = (r: number, g: number, b: number) => `${r},${g},${b}`;

/** rgb key -> the token name(s) that carry it, so a pass is explainable. */
const ALLOWED_PDF_RGB = new Map<string, string>();
for (const [name, rgb] of Object.entries(PDF_COLOR) as Array<[string, Rgb]>) {
  const key = rgbKey(rgb[0], rgb[1], rgb[2]);
  ALLOWED_PDF_RGB.set(key, ALLOWED_PDF_RGB.has(key) ? `${ALLOWED_PDF_RGB.get(key)}/${name}` : name);
}

const ALLOWED_PDF_FONTS = new Map(
  (Object.entries(PDF_FONT) as Array<[string, string]>).map(([name, face]) => [face.toLowerCase(), name]),
);

const ALLOWED_PRINT_HEX = new Map(
  (Object.entries(PRINT_COLOR) as Array<[string, string]>).map(([name, hex]) => [hex.toUpperCase(), name]),
);

const normaliseStack = (stack: string) => stack.trim().replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ');

const ALLOWED_PRINT_STACKS = new Map(
  (Object.entries(PRINT_FONT) as Array<[string, string]>).map(([name, stack]) => [normaliseStack(stack), name]),
);

const tokenList = (names: Iterable<string>) => [...names].sort().join(', ');

// ─── Violation finders (pure — also unit-tested at the bottom of this file) ───

/**
 * Every recorded colour call must be exactly three numeric channels matching a
 * `PDF_COLOR` token. A single argument is a greyscale/CSS-string shortcut and
 * four are read by jsPDF as CMYK (which is how the header pills once came out
 * a muddy unbranded tone) — both are drift, so both are named.
 */
export function pdfColorViolations(calls: StyleCall[]): string[] {
  const out: string[] = [];
  for (const call of calls) {
    if (call.method === 'setFont') continue;
    const args = call.args;
    const allNumeric = args.every((a) => typeof a === 'number' && Number.isFinite(a));
    if (args.length === 3 && allNumeric) {
      const [r, g, b] = args as number[];
      if (!ALLOWED_PDF_RGB.has(rgbKey(r, g, b))) {
        out.push(
          `${call.doc}: ${call.method}(${r}, ${g}, ${b}) — rgb(${r}, ${g}, ${b}) is not a PDF_COLOR token. ` +
          `Use one of src/lib/pdfBrand.ts PDF_COLOR: ${tokenList(Object.keys(PDF_COLOR))}`,
        );
      }
      continue;
    }
    const shown = args.map((a) => (typeof a === 'string' ? JSON.stringify(a) : String(a))).join(', ');
    const why = args.length === 1
      ? 'a single argument is a greyscale/CSS-string shortcut, not a brand token'
      : args.length === 4 && allNumeric
        ? 'four channels are read by jsPDF as CMYK, which renders off-brand'
        : 'a colour must be exactly three numeric RGB channels';
    out.push(
      `${call.doc}: ${call.method}(${shown}) — ${why}. ` +
      `Spread a PDF_COLOR token instead, e.g. ${call.method}(...PDF_COLOR.primary)`,
    );
  }
  return [...new Set(out)];
}

/** Every `setFont` face must be one of the three brand registers. */
export function pdfFontViolations(calls: StyleCall[]): string[] {
  const out: string[] = [];
  for (const call of calls) {
    if (call.method !== 'setFont') continue;
    const face = call.args[0];
    if (typeof face !== 'string' || !ALLOWED_PDF_FONTS.has(face.toLowerCase())) {
      out.push(
        `${call.doc}: setFont(${typeof face === 'string' ? JSON.stringify(face) : String(face)}) — ` +
        `not a PDF_FONT face. Use PDF_FONT.display / PDF_FONT.body / PDF_FONT.mono ` +
        `(${tokenList(Object.values(PDF_FONT))})`,
      );
    }
  }
  return [...new Set(out)];
}

const NAMED_CSS_COLORS =
  /:\s*(white|black|red|blue|green|orange|yellow|purple|pink|gr[ae]y|silver|navy|teal|maroon|olive|lime|aqua|fuchsia|crimson|gold|beige|ivory|tan|indigo|violet|salmon)\b/gi;

/** Any colour literal in the print HTML that is not a `PRINT_COLOR` value. */
export function printColorViolations(html: string): string[] {
  const out: string[] = [];
  const near = (index: number) => html.slice(Math.max(0, index - 45), index + 25).replace(/\s+/g, ' ').trim();

  for (const match of html.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
    const hex = match[0].toUpperCase();
    if (!ALLOWED_PRINT_HEX.has(hex)) {
      out.push(
        `stray hex literal ${match[0]} near "…${near(match.index ?? 0)}…" — ` +
        `not a PRINT_COLOR token (${tokenList(Object.keys(PRINT_COLOR))})`,
      );
    }
  }
  for (const match of html.matchAll(/\b(rgba?|hsla?)\s*\(/gi)) {
    out.push(
      `${match[1]}() colour near "…${near(match.index ?? 0)}…" — the printable document must ` +
      'name a PRINT_COLOR hex from src/lib/pdfBrand.ts',
    );
  }
  for (const match of html.matchAll(NAMED_CSS_COLORS)) {
    out.push(
      `named CSS colour "${match[1]}" near "…${near(match.index ?? 0)}…" — use a PRINT_COLOR token instead`,
    );
  }
  return [...new Set(out)];
}

/** Every `font-family` in the print HTML must be a whole `PRINT_FONT` stack. */
export function printFontViolations(html: string): string[] {
  const out: string[] = [];
  // A stack can contain quoted families ("Times New Roman"), so quoted runs are
  // matched whole rather than treated as the end of the declaration.
  for (const match of html.matchAll(/font-family\s*:\s*((?:[^;}"']|"[^"]*"|'[^']*')+)/g)) {
    const stack = normaliseStack(match[1]);
    if (!ALLOWED_PRINT_STACKS.has(stack)) {
      out.push(
        `off-brand font stack "${stack}" — not a PRINT_FONT stack. Use PRINT_FONT.display / ` +
        'PRINT_FONT.body / PRINT_FONT.mono from src/lib/pdfBrand.ts',
      );
    }
  }
  return [...new Set(out)];
}

/** Assert an export stayed inside the token set, naming anything that did not. */
function expectOnBrandPdf(label: string) {
  const calls = styleCalls.filter((c) => c.doc === label);
  expect(calls.length, `${label} recorded no styling calls — the export never ran`).toBeGreaterThan(0);
  expect(
    pdfColorViolations(calls),
    `${label} uses colours outside src/lib/pdfBrand.ts PDF_COLOR`,
  ).toEqual([]);
  expect(
    pdfFontViolations(calls),
    `${label} uses font faces outside src/lib/pdfBrand.ts PDF_FONT`,
  ).toEqual([]);
}

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const PATIENT_EMAIL = 'brand-guard@example.com';
const PROGRESS_KEY = `kb_diet_progress_${PATIENT_EMAIL}`;
const TIMELINE_KEY = `kb_diet_recovery_timeline_${PATIENT_EMAIL}`;

const finding = (over: Partial<Finding>): Finding => ({
  id: 'f', parameter: 'P', value: '1', normalRange: '0-1', status: 'warning',
  explanation: '', precautions: [], diet: [], risks: [], futureAnalysis: '', ...over,
});

/** One of each zone the tracker table colours differently. */
const TRACKER_FINDINGS: Finding[] = [
  finding({ id: 'f1', parameter: 'LDL Cholesterol', value: '180 mg/dL', normalRange: '< 100 mg/dL', status: 'warning' }),
  finding({ id: 'f2', parameter: 'Creatinine', value: '3.4 mg/dL', normalRange: '0.6-1.2 mg/dL', status: 'critical' }),
  finding({ id: 'f3', parameter: 'Vitamin D', value: '12 ng/mL', normalRange: '', status: 'warning' }),
];

const RECOVERY_TIMELINE = {
  week1: 'Swap fried snacks for roasted chana.',
  weeks2to4: 'Add a 30-minute walk after dinner.',
  months2to3: 'Repeat the lipid panel with your doctor.',
  longTerm: 'Keep LDL under 100 mg/dL for good.',
};

function stubTrackerFetch() {
  vi.stubGlobal('fetch', vi.fn((url: string, opts?: RequestInit) => {
    const u = String(url);
    const method = opts?.method?.toUpperCase() ?? 'GET';
    if (u.includes('/api/diet-progress') && method === 'GET') {
      return Promise.resolve(new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }));
    }
    return Promise.resolve(new Response(JSON.stringify({ updated_at: new Date().toISOString() }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }));
  }));
}

/** Render the tracker, click Export Progress, and wait for the PDF to be saved. */
async function exportTrackerPdf(abnormalFindings: Finding[], abnormalCount = abnormalFindings.length) {
  const { DietProgressTracker } = await import('../../pages/Dashboard');
  await act(async () => {
    render(
      <DietProgressTracker
        email={PATIENT_EMAIL}
        abnormalCount={abnormalCount}
        abnormalFindings={abnormalFindings}
      />,
    );
  });
  const btn = await screen.findByTestId('button-export-progress');
  await act(async () => { fireEvent.click(btn); });
  await waitFor(() => expect(saveCalls.length).toBeGreaterThan(0), { timeout: 5000 });
}

const ontologyResult: OntologyResult = {
  cell_types: [], molecular_actors: [], environmental_factors: [], motives: [], factual_anchors: [],
  disease_focus: 'Test Disease', severity_score: 5,
};

const simResult: SimResult = {
  population: [], keyEvents: [], channelNames: ['Tumor Core', 'Invasive Front'],
  totalRounds: 12, degradedRounds: [4, 9],
};

/** Exercises every branch that picks its own colour in the simulation export. */
const simReport: SimReport = {
  executive_summary: 'Summary text.',
  turning_points: [
    { round: 3, title: 'Immune escape', biological_explanation: 'Explanation.', intervention: 'Start therapy.' },
  ],
  risk_assessment: [
    { label: 'High risk item', probability: 82, confidence: 71 },
    { label: 'Medium risk item', probability: 45, confidence: 60 },
    { label: 'Low risk item', probability: 12, confidence: 55 },
  ],
  treatment_recommendations: [
    { rank: 1, name: 'Therapy A', rationale: 'Rationale.', predicted_impact: 'Slows growth.', evidence_level: 'high' },
  ],
  confidence_signals: [
    { finding: 'Stable finding', stability: 'stable', assumption: 'Assumes steady dosing.' },
    { finding: 'Variable finding', stability: 'variable' },
  ],
  parallel_runs_note: 'Three parallel runs agreed on the trend.',
};

const DIET_RESULTS: AnalysisResults = {
  reportType: 'Lipid Panel',
  patientName: 'Test Patient',
  findings: [TRACKER_FINDINGS[0]],
};

const DIET_CHART = {
  allNormal: false,
  targetedConditions: ['High LDL Cholesterol'],
  overview: 'A focused recovery diet to lower LDL cholesterol.',
  duration: '12 weeks',
  dailyCalories: '1800 kcal',
  waterIntake: '2.5 L/day',
  meals: {
    breakfast: { time: '8:00-9:00 AM', foods: ['Oatmeal with flaxseeds'], notes: 'Avoid sugar' },
    lunch: { time: '1:00-2:00 PM', foods: ['Brown rice', 'Dal'] },
  },
  foodBenefits: [
    { food: 'Oatmeal', targetedCondition: 'High LDL', scienceBehind: 'Beta-glucan reduces LDL.', timelineToEffect: '4-6 weeks' },
  ],
  recoveryTimeline: RECOVERY_TIMELINE,
  avoidFoods: ['Fried foods'],
  supplements: ['Omega-3 (1g/day)'],
  specialNotes: ['Avoid skipping meals'],
};

/** Render the diet chart modal, generate the chart, and capture the print HTML. */
async function buildDietChartPrintHtml(): Promise<string> {
  const DietChartModal = (await import('../../components/DietChartModal')).default;
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(
    new Response(JSON.stringify(DIET_CHART), { status: 200, headers: { 'Content-Type': 'application/json' } }),
  )));

  let printed = '';
  vi.stubGlobal('open', vi.fn(() => ({
    document: { write: (html: string) => { printed += html; }, close: () => {} },
  })));

  render(<DietChartModal results={DIET_RESULTS} onClose={() => {}} reportId="report-1" />);
  fireEvent.click(await screen.findByTestId('button-generate-diet'));
  fireEvent.click(await screen.findByTestId('button-print-diet-chart'));

  expect(printed, 'the printable diet chart produced no HTML').not.toBe('');
  return printed;
}

// ─── Setup / teardown ─────────────────────────────────────────────────────────

beforeEach(() => {
  localStorage.clear();
  styleCalls = [];
  saveCalls = [];
  currentDoc = 'PDF export';
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── The guard ────────────────────────────────────────────────────────────────

describe('exported documents stay on the brand palette', () => {
  it('the tracker PDF only uses PDF_COLOR colours and PDF_FONT faces', async () => {
    localStorage.setItem(TIMELINE_KEY, JSON.stringify(RECOVERY_TIMELINE));
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      startDate: '2026-01-01',
      milestones: {
        // Completed, in-progress and pending milestones each take a different
        // accent, so all three branches get recorded in one export.
        week1: { completed: true, completedAt: '2026-02-01', note: 'Feeling better already.' },
        weeks2to4: { completed: false, completedAt: null, note: 'Walking daily now.' },
        months2to3: { completed: false, completedAt: null, note: '' },
        longTerm: { completed: false, completedAt: null, note: '' },
      },
    }));
    stubTrackerFetch();

    currentDoc = 'Tracker PDF (Dashboard exportProgressReport)';
    await exportTrackerPdf(TRACKER_FINDINGS);

    expectOnBrandPdf(currentDoc);
  });

  it('the tracker PDF stays on-brand with no abnormal parameters and no recovery tips', async () => {
    stubTrackerFetch();

    currentDoc = 'Tracker PDF (empty state)';
    // The tracker only renders when something needs recovery, so the count
    // stays non-zero while the findings list this export prints is empty.
    await exportTrackerPdf([], 1);

    expectOnBrandPdf(currentDoc);
  });

  it('the simulation report PDF only uses PDF_COLOR colours and PDF_FONT faces', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');

    // Each severity band picks its own headline colour, so all three run here.
    for (const severityScore of [9, 5, 2]) {
      currentDoc = `Simulation report PDF (severity ${severityScore})`;
      exportSimulationReportToPdf({
        disease: 'Test Disease', generatedAt: '1 January 2026', severityScore,
        ontologyResult, simResult, report: simReport,
        reportId: 'abcd1234-ef00-4000-8000-000000000000',
        patientName: 'Aarav Mehta', patientAge: '34 years', patientSex: 'Male',
        sourceReportFileName: 'ct-chest.pdf',
        sourceReportRawText: 'Final diagnosis: Stage II disease confirmed on biopsy.',
      });
      expectOnBrandPdf(currentDoc);
    }
  });

  it('the simulation report PDF stays on-brand without staging, severity or degraded rounds', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');

    currentDoc = 'Simulation report PDF (minimal)';
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026',
      ontologyResult,
      simResult: { population: [], keyEvents: [], channelNames: ['Tumor Core'], totalRounds: 8 },
      report: { ...simReport, parallel_runs_note: undefined },
    });

    expectOnBrandPdf(currentDoc);
  });

  it('the printable diet chart only uses PRINT_COLOR hexes and PRINT_FONT stacks', async () => {
    const html = await buildDietChartPrintHtml();

    expect(
      printColorViolations(html),
      'the printable diet chart uses colours outside src/lib/pdfBrand.ts PRINT_COLOR',
    ).toEqual([]);
    expect(
      printFontViolations(html),
      'the printable diet chart uses font stacks outside src/lib/pdfBrand.ts PRINT_FONT',
    ).toEqual([]);
    // Guard the guard: if the document ever stopped naming colours inline, the
    // scan above would pass vacuously.
    expect(html).toContain(PRINT_COLOR.navy);
    expect(html).toContain(PRINT_FONT.body);
  });
});

// ─── The guard must fail loudly, naming the offending value ───────────────────

describe('the brand guard names the offending value when it fails', () => {
  const call = (method: string, ...args: unknown[]): StyleCall => ({ doc: 'Tracker PDF', method, args });

  it('names an off-palette RGB triple and the document it came from', () => {
    const [violation, ...rest] = pdfColorViolations([
      call('setFillColor', ...PDF_COLOR.primary),
      call('setTextColor', 255, 0, 0),
    ]);
    expect(rest).toEqual([]);
    expect(violation).toContain('Tracker PDF');
    expect(violation).toContain('setTextColor(255, 0, 0)');
    expect(violation).toContain('not a PDF_COLOR token');
  });

  it('names a raw hex string or greyscale shortcut passed to a colour setter', () => {
    const violations = pdfColorViolations([call('setFillColor', '#FF00AA'), call('setDrawColor', 128)]);
    expect(violations[0]).toContain('"#FF00AA"');
    expect(violations[1]).toContain('setDrawColor(128)');
  });

  it('names a four-channel (CMYK) colour, which renders off-brand', () => {
    const [violation] = pdfColorViolations([call('setFillColor', 255, 255, 255, 0.2)]);
    expect(violation).toContain('CMYK');
  });

  it('names an off-brand PDF font face', () => {
    const violations = pdfFontViolations([
      call('setFont', PDF_FONT.display, 'bold'),
      call('setFont', 'ComicSans', 'normal'),
    ]);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('"ComicSans"');
    expect(violations[0]).toContain('PDF_FONT');
  });

  it('names a stray hex literal in the print HTML, with the markup around it', () => {
    const violations = printColorViolations(
      `<div style="background:${PRINT_COLOR.bg};color:#ff0000;">Daily Calories</div>`,
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('#ff0000');
    expect(violations[0]).toContain('Daily Calories');
  });

  it('names rgb()/hsl() colours and named CSS colours in the print HTML', () => {
    const violations = printColorViolations('<p style="color:rgb(1,2,3);border-color:white;">x</p>');
    expect(violations.some((v) => v.includes('rgb('))).toBe(true);
    expect(violations.some((v) => v.includes('"white"'))).toBe(true);
  });

  it('names an off-brand font stack in the print HTML', () => {
    const violations = printFontViolations(
      `body{font-family:${PRINT_FONT.body};}h1{font-family:Arial, sans-serif;}`,
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('Arial, sans-serif');
    expect(violations[0]).toContain('PRINT_FONT');
  });
});
