// @vitest-environment jsdom
/**
 * Tests: exportSimulationReportToPdf — patient identity + upgraded
 * simulation disclosure (see attached_assets/REPORT-HEADER-FIX_*.md).
 *
 * Confirms the exported PDF actually carries:
 *  1. The patient's name, or an explicit placeholder when missing — never blank.
 *  2. A stable Report ID, deterministic from the report id (same id -> same ID
 *     across repeated exports of the same run).
 *  3. A prominent top-of-page disclosure naming round count, channels, and
 *     the source report filename — not just a generic footer line.
 *  4. The identity + a disclaimer repeated in the footer of every page.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { OntologyResult, SimResult, SimReport } from '../../types/simulation';

// ─── jsPDF mock — captures every doc.text() call so we can assert on content ──

type TextCall = { text: string; x: number; y: number; lines: number; page: number };
let textCalls: TextCall[] = [];
let rectCalls: number[][] = [];
let pageCount = 1;
let currentPage = 1;

vi.mock('jspdf', () => {
  function MockJsPDF() { pageCount = 1; currentPage = 1; }
  const proto = MockJsPDF.prototype as any;
  proto.setFillColor = function () { return this; };
  proto.setDrawColor = function () { return this; };
  proto.setTextColor = function () { return this; };
  proto.setFont = function () { return this; };
  proto.setFontSize = function () { return this; };
  proto.setPage = function (p: number) { currentPage = p; return this; };
  proto.getNumberOfPages = function () { return pageCount; };
  proto.addPage = function () { pageCount += 1; currentPage = pageCount; return this; };
  proto.getTextWidth = function (t: string) { return String(t).length; };
  // Greedy word wrap at `width` characters, consistent with getTextWidth above
  // (1mm == 1 character here). Re-joining the result with a single space
  // reproduces the input exactly, so content assertions are unaffected — but
  // multi-line blocks now really are multi-line, which is what exercises the
  // page-break logic.
  proto.splitTextToSize = function (text: string, width: number) {
    const limit = Math.max(1, Math.floor(width));
    const lines: string[] = [];
    let line = '';
    for (const word of String(text).split(' ')) {
      if (!line) { line = word; continue; }
      if (line.length + 1 + word.length <= limit) { line += ` ${word}`; } else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  };
  proto.line = function () { return this; };
  proto.rect = function (x: number, y: number, w: number, h: number) { rectCalls.push([x, y, w, h]); return this; };
  proto.text = function (text: string | string[], x: number, y: number) {
    const flat = Array.isArray(text) ? text.join(' ') : text;
    textCalls.push({ text: flat, x, y, lines: Array.isArray(text) ? text.length : 1, page: currentPage });
    return this;
  };
  proto.save = function () {};
  return { jsPDF: MockJsPDF };
});

const ontologyResult: OntologyResult = {
  cell_types: [], molecular_actors: [], environmental_factors: [], motives: [], factual_anchors: [],
  disease_focus: 'Test Disease', severity_score: 5,
};

const simResult: SimResult = {
  population: [], keyEvents: [], channelNames: ['Tumor Core', 'Invasive Front'], totalRounds: 12,
};

const report: SimReport = {
  executive_summary: 'Summary text.',
  turning_points: [],
  risk_assessment: [],
  treatment_recommendations: [],
  confidence_signals: [],
} as unknown as SimReport;

function allText(): string {
  return textCalls.map((c) => c.text).join('\n');
}

beforeEach(() => {
  textCalls = [];
  rectCalls = [];
  vi.resetModules();
});

describe('exportSimulationReportToPdf — patient identity and disclosure', () => {
  it('prints the real patient name and a Report ID derived from the report id', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
      reportId: 'abcd1234-ef00-4000-8000-000000000000',
      patientName: 'Aarav Mehta', patientAge: '34 years', patientSex: 'Male',
      sourceReportFileName: 'ct-chest.pdf',
    });
    expect(allText()).toMatch(/Patient: Aarav Mehta/);
    expect(allText()).toMatch(/Age: 34 years/);
    expect(allText()).toMatch(/Sex: Male/);
    expect(allText()).toMatch(/Report ID: KB-SIM-ABCD1234/);
    expect(allText()).toMatch(/Based on: ct-chest\.pdf/);
  });

  it('never leaves the name blank — shows an explicit placeholder when missing', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
    });
    expect(allText()).toMatch(/Patient: Patient name not provided/);
    // And that placeholder must also appear in the footer identity line —
    // never a blank space where a name should be.
    expect(allText()).not.toMatch(/Patient:\s*—/);
  });

  it('produces the same Report ID for the same report id across repeated exports (deterministic, not random per download)', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    const runOnce = () => {
      textCalls = [];
      exportSimulationReportToPdf({
        disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
        reportId: 'same-report-id-000',
      });
      return allText().match(/Report ID: (\S+)/)?.[1];
    };
    const first = runOnce();
    const second = runOnce();
    expect(first).toBeDefined();
    expect(first).toBe(second);
  });

  it('states round count, channels, and source filename prominently near the top, not just in a footer', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
      reportId: 'r1', sourceReportFileName: 'lab-report.pdf',
    });
    const disclosure = textCalls.find((c) => /AI simulation, not a diagnostic test/.test(c.text));
    expect(disclosure).toBeDefined();
    expect(disclosure!.text).toMatch(/12-round simulation/);
    expect(disclosure!.text).toMatch(/Tumor Core, Invasive Front/);
    expect(disclosure!.text).toMatch(/based on lab-report\.pdf/);
    // It must render inside a highlighted block (a filled rect was drawn
    // before this text), not as plain unstyled text.
    expect(rectCalls.length).toBeGreaterThan(0);
  });

  it('repeats identity and a disclaimer in the footer of every page', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
      reportId: 'abcd1234-ef00-4000-8000-000000000000', patientName: 'Aarav Mehta',
    });
    expect(allText()).toMatch(/Aarav Mehta — KB-SIM-ABCD1234/);
    expect(allText()).toMatch(/AI-generated simulation — not a substitute for clinical judgment/);
  });
});

describe('exportSimulationReportToPdf — Cancer Stage section (real data only, never simulated)', () => {
  it('prints a stage found in the source report text, with its exact quote and filename', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
      sourceReportFileName: 'pathology.pdf',
      sourceReportRawText: 'Final diagnosis: invasive carcinoma. Stage II disease confirmed on biopsy. Follow-up advised.',
    });
    expect(allText()).toMatch(/Cancer Stage/);
    expect(allText()).toMatch(/Stage II/);
    expect(allText()).toMatch(/As stated in pathology\.pdf: "Stage II disease confirmed on biopsy\."/);
    expect(allText()).toMatch(/not something this simulation calculated/);
    // Must never fall through to the "no stage" simulated-extent copy at the same time.
    expect(allText()).not.toMatch(/this simulation does not\s*\n?\s*calculate one/);
  });

  it('never shows a stage when the source text has none — shows the simulated-extent disclosure instead', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
      sourceReportRawText: 'CBC shows mild anemia. Hemoglobin 10.2 g/dL. No malignancy staging noted.',
    });
    expect(allText()).toMatch(/does not state a formal cancer stage/);
    expect(allText()).toMatch(/ask your oncologist what stage applies/);
    // No *specific* stage value (e.g. "Stage II") is ever printed — only the
    // generic "Stage I-IV" range mentioned inside the explanatory copy.
    expect(allText()).not.toMatch(/Stage\s+(0|I{1,3}V?|IV)(?!-IV)/);
  });

  it('shows the simulated-extent disclosure when no source text is available at all', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
    });
    expect(allText()).toMatch(/does not state a formal cancer stage/);
  });

  it('does not false-positive on unrelated "stage"/"M<n>" text in the source report', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
      sourceReportRawText: 'This is stage 1 of treatment. Section M1: patient history.',
    });
    expect(allText()).toMatch(/does not state a formal cancer stage/);
  });
});

describe('exportSimulationReportToPdf — page geometry and font encoding', () => {
  const RIGHT_EDGE = 195; // PAGE_WIDTH 210 - MARGIN 15

  // The mock's getTextWidth is the string's character count, so a right-aligned
  // item must be drawn at RIGHT_EDGE - text.length. Hardcoded offsets (which is
  // what these assertions replace) left the severity badge, the risk
  // percentages and the page number each stopping at a different x.
  const endsAtRightEdge = (match: RegExp) => {
    const call = textCalls.find((c) => match.test(c.text));
    expect(call, `no text matching ${match}`).toBeDefined();
    return call!.x + call!.text.length;
  };

  it('aligns the severity badge, every risk percentage and the page number flush to the same right edge', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult,
      reportId: 'r1',
      report: {
        ...report,
        risk_assessment: [
          { label: 'Short', probability: 8, confidence: 50 },
          { label: 'Long label here', probability: 100, confidence: 90 },
        ],
      } as unknown as SimReport,
      severityScore: 7,
    });
    expect(endsAtRightEdge(/^Severity 7\/10$/)).toBeCloseTo(RIGHT_EDGE, 5);
    // Both a 1-digit and a 3-digit percentage must land on the same edge.
    expect(endsAtRightEdge(/^8%$/)).toBeCloseTo(RIGHT_EDGE, 5);
    expect(endsAtRightEdge(/^100%$/)).toBeCloseTo(RIGHT_EDGE, 5);
    expect(endsAtRightEdge(/^Page 1 of 1$/)).toBeCloseTo(RIGHT_EDGE, 5);
  });

  it('keeps the footer disclaimer clear of a long patient name instead of overlapping it', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
      reportId: 'abcd1234-ef00-4000-8000-000000000000',
      patientName: 'Bartholomew Fitzwilliam Ashgrove-Pemberton the Third',
    });
    const identity = textCalls.find((c) => /Bartholomew .* — KB-SIM-ABCD1234/.test(c.text))!;
    const disclaimer = textCalls.find((c) => /AI-generated simulation/.test(c.text))!;
    expect(identity).toBeDefined();
    expect(disclaimer).toBeDefined();
    const identityEnd = identity.x + identity.text.length;
    // Either it clears the name horizontally, or it has been moved to its own
    // line above the footer — never printed on top of the name.
    const clearsHorizontally = disclaimer.x >= identityEnd && disclaimer.y === identity.y;
    const movedToOwnLine = disclaimer.y < identity.y;
    expect(clearsHorizontally || movedToOwnLine).toBe(true);
    // And it must stay inside the page in either case.
    expect(disclaimer.x + disclaimer.text.length).toBeLessThanOrEqual(RIGHT_EDGE + 0.001);
    expect(disclaimer.x).toBeGreaterThanOrEqual(15);
  });

  it('renders a name the built-in PDF fonts cannot encode instead of dropping it silently', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
      reportId: 'r1', patientName: 'Ānanda Śrīvāstava',
    });
    // Diacritics are folded to their base letters — not stripped to nothing,
    // and not left as the mojibake the standard-14 fonts would emit.
    expect(allText()).toMatch(/Patient: Ananda Srivastava/);
  });

  it('falls back to the placeholder when a name has no encodable characters at all', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
      reportId: 'r1', patientName: 'आनंद',
    });
    // Says why the name is absent rather than claiming none was given.
    expect(allText()).toMatch(/Patient: Patient name not shown \(unsupported script\)/);
    expect(allText()).not.toMatch(/Patient:\s*$/m);
  });

  it('never prints only the Latin half of a mixed-script name', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult, report,
      reportId: 'r1', patientName: 'Ananda आनंद',
    });
    // Half a name identifies the wrong person on a medical document.
    expect(allText()).not.toMatch(/Patient: Ananda\s*$/m);
    expect(allText()).toMatch(/Patient: Patient name not shown \(unsupported script\)/);
  });

  it('keeps clinical notation meaningful instead of deleting the characters it cannot encode', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult,
      reportId: 'r1',
      report: {
        ...report,
        executive_summary: 'WBC 11.2 ×10⁹/L on a β-blocker; α-fetoprotein raised.',
      } as unknown as SimReport,
    });
    const text = allText();
    // Dropping the exponent would turn 10⁹/L into a nonsense 109/L.
    expect(text).toMatch(/10\^9\/L/);
    expect(text).not.toMatch(/109\/L/);
    expect(text).toMatch(/beta-blocker/);
    expect(text).toMatch(/alpha-fetoprotein/);
  });

  it('converts symbols the standard-14 fonts would garble into readable words', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult,
      reportId: 'r1',
      report: {
        ...report,
        executive_summary: 'Diseased cells ↑7% while healthy cells ↓3%.',
      } as unknown as SimReport,
    });
    // "↑" rendered as "H" in a real export — the arrow is not in cp1252.
    expect(allText()).toMatch(/up 7% while healthy cells down 3%/);
  });
});

describe('exportSimulationReportToPdf — pagination', () => {
  const FOOTER_Y = 287;
  const CONTENT_BOTTOM = FOOTER_Y - 5;

  const longParagraph = (sentences: number) =>
    Array.from({ length: sentences }, (_, i) =>
      `Sentence ${i + 1} describes a further detail of the simulated disease trajectory in some depth.`,
    ).join(' ');

  it('breaks a long block across pages instead of writing it through the footer', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult,
      reportId: 'r1',
      report: { ...report, executive_summary: longParagraph(300) } as unknown as SimReport,
    });
    // jsPDF does not paginate a text(string[]) call on its own, so an
    // unbroken block would run straight off the bottom of the sheet.
    expect(pageCount).toBeGreaterThan(1);
    const body = textCalls.filter((c) => c.y < FOOTER_Y);
    for (const call of body) {
      const blockBottom = call.y + (call.lines - 1) * 4.1; // 10pt at 1.15 ≈ 4.06mm
      expect(blockBottom, `"${call.text.slice(0, 40)}…" overruns the footer`)
        .toBeLessThanOrEqual(CONTENT_BOTTOM + 0.5);
    }
  });

  it('never leaves a section heading stranded at the foot of a page', async () => {
    const { exportSimulationReportToPdf } = await import('../exportSimulationReport');
    exportSimulationReportToPdf({
      disease: 'Test Disease', generatedAt: '1 January 2026', ontologyResult, simResult,
      reportId: 'r1',
      report: {
        ...report,
        // Tuned so a section boundary lands near the bottom of a page.
        executive_summary: longParagraph(28),
        turning_points: [
          { round: 1, title: 'First turning point', biological_explanation: longParagraph(4), intervention: longParagraph(2) },
          { round: 2, title: 'Second turning point', biological_explanation: longParagraph(4), intervention: longParagraph(2) },
        ],
        treatment_recommendations: [
          { rank: 1, name: 'Therapy A', evidence_level: 'High', rationale: longParagraph(4), predicted_impact: longParagraph(2) },
        ],
        confidence_signals: [
          { stability: 'stable', finding: longParagraph(2), assumption: longParagraph(2) },
        ],
      } as unknown as SimReport,
    });
    const headings = textCalls.filter((c) => /^\d+b?\. /.test(c.text));
    expect(headings.length).toBeGreaterThan(3);
    for (const heading of headings) {
      const following = textCalls.filter(
        (c) => c.page === heading.page && c.y > heading.y && c.y < FOOTER_Y,
      );
      expect(following.length, `"${heading.text}" has no body on its own page`).toBeGreaterThan(0);
    }
  });
});
