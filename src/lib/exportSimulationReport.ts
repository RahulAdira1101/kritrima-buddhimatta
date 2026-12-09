// Data-based PDF export for the disease simulation report.
//
// Deliberately does NOT screenshot the rendered report (no html2canvas /
// html2pdf.js) — that walks the live DOM, and this page has backdrop-filter
// blur, live chart/CSS animations, and a <canvas> spatial view, any one of
// which can hang html2canvas indefinitely. The report is already structured
// data (SimReport + SimResult); writing it straight into the PDF with jsPDF
// is fast, cannot hang (no DOM to walk), and produces selectable/searchable
// text instead of a screenshot.
import { jsPDF } from 'jspdf';
import type { OntologyResult, SimResult, SimReport } from '../types/simulation';
import { extractStagingFromReport, type StagingInfo } from '../../shared/extractStaging';
import { PDF_COLOR, PDF_FONT, pdfSafeText, pdfSafeTextWithLoss, type Rgb } from './pdfBrand';

const MARGIN = 15;
const PAGE_WIDTH = 210; // A4 mm
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const RIGHT_EDGE = PAGE_WIDTH - MARGIN;
const FOOTER_Y = 287;
/** Bottom of the type area — nothing may be drawn below this. */
const CONTENT_BOTTOM = FOOTER_Y - 5;
const PT_TO_MM = 25.4 / 72;
/** jsPDF's own default; only used if the running build doesn't expose it. */
const DEFAULT_LINE_HEIGHT_FACTOR = 1.15;

export interface SimulationReportExportData {
  disease: string;
  generatedAt: string;
  severityScore?: number;
  ontologyResult: OntologyResult;
  simResult: SimResult;
  report: SimReport;
  /** The health report this simulation is based on — used to build a stable,
   * traceable Report ID printed on every page. See REPORT-HEADER-FIX.md. */
  reportId?: string;
  patientName?: string;
  patientAge?: string;
  patientSex?: string;
  /** Original filename of the uploaded report this simulation was run against. */
  sourceReportFileName?: string;
  /** The source report's own raw text — used only to check for a real,
   * already-stated clinical stage (extractStagingFromReport, deterministic,
   * no AI call). Never used to compute or infer a stage. See
   * attached_assets/CANCER-STAGING-SPEC.md. */
  sourceReportRawText?: string;
}

/**
 * A short, stable ID printed on every page so two people's (or two
 * sessions') reports can never be confused once printed/forwarded —
 * deterministic from the report id, so re-downloading the same run always
 * prints the same ID.
 */
function formatReportId(reportId: string | undefined): string {
  if (!reportId) return 'KB-SIM-UNSAVED';
  const compact = reportId.replace(/-/g, '').slice(0, 8).toUpperCase();
  return `KB-SIM-${compact}`;
}

export function exportSimulationReportToPdf(data: SimulationReportExportData): void {
  const {
    disease, generatedAt, severityScore, simResult, report,
    reportId, patientName, patientAge, patientSex, sourceReportFileName, sourceReportRawText,
  } = data;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = MARGIN;

  // A blank name looks like a bug on a document about someone's health — an
  // explicit, honest placeholder is printed instead of ever leaving it blank.
  // A name in a script the built-in PDF fonts cannot encode must not print as
  // an empty gap — nor as the half of it that happens to be Latin, which would
  // name the wrong person on a medical document. Both cases say so explicitly;
  // the Report ID below still identifies the record either way.
  const rawName = patientName?.trim() ?? '';
  const safeName = pdfSafeTextWithLoss(rawName);
  const displayName = !rawName
    ? 'Patient name not provided'
    : safeName.dropped || !safeName.text.trim()
      ? 'Patient name not shown (unsupported script)'
      : safeName.text;
  const displayReportId = formatReportId(reportId);
  // Deterministic, not a model call — a stage is only ever printed here when
  // it was actually stated in the source report's own text.
  const staging: StagingInfo | null = extractStagingFromReport(sourceReportRawText || '');

  // ── Layout primitives ─────────────────────────────────────────────────
  // Everything below measures rather than guesses. Hardcoded offsets were
  // what made the right-hand column ragged (a "68%" stopped 6mm short of the
  // bar it labelled) and the vertical rhythm drift (blocks advanced 4.3mm per
  // line while jsPDF rendered them 3.65mm apart), so both are derived now.

  /** Rendered leading for a point size, in mm — what jsPDF actually uses. */
  const lineHeight = (fontSizePt: number) => {
    const factor = typeof (doc as unknown as { getLineHeightFactor?: () => number }).getLineHeightFactor === 'function'
      ? (doc as unknown as { getLineHeightFactor: () => number }).getLineHeightFactor()
      : DEFAULT_LINE_HEIGHT_FACTOR;
    return fontSizePt * (factor || DEFAULT_LINE_HEIGHT_FACTOR) * PT_TO_MM;
  };

  /** Write text, guaranteeing the built-in font can encode every character. */
  const write = (text: string, x: number, yy: number) => {
    doc.text(pdfSafeText(text), x, yy);
  };

  /** Right-align in one step, so no call site can reintroduce a magic offset. */
  const writeRight = (text: string, yy: number) => {
    const safe = pdfSafeText(text);
    doc.text(safe, RIGHT_EDGE - doc.getTextWidth(safe), yy);
  };

  // jsPDF measures a string from per-glyph widths without kerning, so a long
  // line can render ~0.5% wider than it was wrapped for and overhang the
  // margin the rules and bars sit on. 1mm of optical inset absorbs that.
  const WRAP_SAFETY = 1;
  const wrap = (text: string, width = CONTENT_WIDTH): string[] =>
    doc.splitTextToSize(pdfSafeText(text), width - WRAP_SAFETY);

  /**
   * Write a wrapped block and advance past it by its true rendered height,
   * breaking the page as needed. jsPDF does not paginate a `text(string[])`
   * call — it keeps drawing past the bottom of the sheet and straight through
   * the footer — so long copy has to be split here.
   */
  const writeBlock = (lines: string[], x: number, fontSizePt: number, gapAfter: number) => {
    const lh = lineHeight(fontSizePt);
    let i = 0;
    while (i < lines.length) {
      if (y + lh > CONTENT_BOTTOM) {
        doc.addPage();
        y = MARGIN;
      }
      const roomForLines = Math.max(1, Math.floor((CONTENT_BOTTOM - y) / lh));
      const chunk = lines.slice(i, i + roomForLines);
      doc.text(chunk, x, y);
      y += chunk.length * lh;
      i += chunk.length;
    }
    y += gapAfter;
  };

  /**
   * The space a section's first entry needs, for the heading's page-break
   * check. Capped at half a page: an entry taller than that will break
   * internally anyway, so reserving its full height would only push the
   * heading onto a fresh page for nothing.
   */
  const firstBlockHeight = (blocks: { height: number }[], fallback: number) =>
    Math.min(blocks[0]?.height ?? fallback, (CONTENT_BOTTOM - MARGIN) / 2);

  const ensureSpace = (needed: number) => {
    if (y + needed > CONTENT_BOTTOM) {
      doc.addPage();
      y = MARGIN;
    }
  };

  /**
   * `minBodyHeight` is the space the section's first piece of content needs.
   * Without it a heading can land at the very bottom of a page with a single
   * orphaned row under it and the rest overleaf — which is how "3. Risk
   * Assessment" ended up split 1 row / 4 rows across the page break.
   */
  const sectionHeading = (n: string, title: string, minBodyHeight = 12) => {
    ensureSpace(9 + minBodyHeight);
    doc.setFontSize(13).setFont(PDF_FONT.display, 'bold').setTextColor(...PDF_COLOR.ink);
    write(`${n}. ${title}`, MARGIN, y);
    y += 7;
    doc.setTextColor(...PDF_COLOR.ink);
  };

  // ── Masthead ──────────────────────────────────────────────────────────
  doc.setFontSize(9).setFont(PDF_FONT.mono, 'bold').setTextColor(...PDF_COLOR.primary);
  write('KRITRIMA BUDDHIMATTĀ — DISEASE SIMULATION REPORT', MARGIN, y);
  y += 7;
  doc.setFontSize(18).setFont(PDF_FONT.display, 'bold').setTextColor(...PDF_COLOR.ink);
  write(disease, MARGIN, y);
  y += 7;
  doc.setFontSize(10).setFont(PDF_FONT.body, 'normal').setTextColor(...PDF_COLOR.muted);
  // The severity badge is measured first: the meta line has to wrap against
  // it, or a long channel list runs straight under the badge.
  const severityLabel = severityScore != null ? `Severity ${severityScore}/10` : '';
  const metaLine = `${simResult.totalRounds}-round simulation · ${simResult.channelNames.join(', ')} · ${generatedAt}`;
  let severityWidth = 0;
  if (severityLabel) {
    doc.setFont(PDF_FONT.mono, 'bold');
    severityWidth = doc.getTextWidth(pdfSafeText(severityLabel)) + 6;
    doc.setFont(PDF_FONT.body, 'normal');
  }
  const metaLines = wrap(metaLine, CONTENT_WIDTH - severityWidth);
  doc.text(metaLines, MARGIN, y);
  if (severityScore != null) {
    // The severity number is the report's headline verdict, so it takes the
    // zone colour that matches it: risk / watch / in-range.
    const severityColor: Rgb = severityScore >= 7 ? PDF_COLOR.urgentDeep
      : severityScore >= 4 ? PDF_COLOR.monitorDeep
      : PDF_COLOR.normalDeep;
    doc.setFont(PDF_FONT.mono, 'bold').setTextColor(...severityColor);
    writeRight(severityLabel, y);
  }
  doc.setTextColor(...PDF_COLOR.ink);
  y += (metaLines.length - 1) * lineHeight(10) + 8;

  // ── Patient identity + Report ID ─────────────────────────────────────
  // Every generated report must carry who it's about and a stable ID, so
  // that if it's printed, emailed, or shown alongside another family
  // member's report the two can never be confused. See REPORT-HEADER-FIX.md.
  doc.setFontSize(10).setFont(PDF_FONT.body, 'bold').setTextColor(...PDF_COLOR.ink);
  write(`Patient: ${displayName}`, MARGIN, y);
  const identityDetails = [patientAge ? `Age: ${patientAge}` : null, patientSex ? `Sex: ${patientSex}` : null]
    .filter(Boolean).join('   ');
  if (identityDetails) {
    doc.setFont(PDF_FONT.mono, 'normal').setTextColor(...PDF_COLOR.muted);
    writeRight(identityDetails, y);
  }
  y += 5;
  doc.setFontSize(9).setFont(PDF_FONT.mono, 'normal').setTextColor(...PDF_COLOR.muted);
  write(`Report ID: ${displayReportId}`, MARGIN, y);
  if (sourceReportFileName) {
    writeRight(`Based on: ${sourceReportFileName}`, y);
  }
  doc.setTextColor(...PDF_COLOR.ink);
  y += 7;

  // ── AI/simulation disclosure — prominent, at the top, not a footnote ──
  // Says what was simulated, from what input, and when — not just that it
  // is AI-generated. See REPORT-HEADER-FIX.md §5.
  const disclosureText =
    `This report was generated by an AI simulation, not a diagnostic test — a ${simResult.totalRounds}-round ` +
    `simulation across ${simResult.channelNames.join(', ')}${sourceReportFileName ? `, based on ${sourceReportFileName}` : ''}. ` +
    `Generated ${generatedAt}. It does not replace medical advice — always confirm findings with a doctor.`;
  doc.setFontSize(8.5).setFont(PDF_FONT.body, 'normal');
  const disclosureLines = wrap(disclosureText, CONTENT_WIDTH - 4);
  // Box height follows the text's real leading, so the panel hugs its copy
  // instead of leaving a band of empty fill under the last line.
  const disclosureHeight = (disclosureLines.length - 1) * lineHeight(8.5) + 7;
  ensureSpace(disclosureHeight + 4);
  doc.setFillColor(...PDF_COLOR.mist);
  doc.rect(MARGIN, y - 3.5, CONTENT_WIDTH, disclosureHeight, 'F');
  doc.setTextColor(...PDF_COLOR.indigo);
  doc.text(disclosureLines, MARGIN + 2, y, { maxWidth: CONTENT_WIDTH - 4 });
  doc.setTextColor(...PDF_COLOR.ink);
  y += disclosureHeight + 2;

  if (simResult.degradedRounds && simResult.degradedRounds.length > 0) {
    ensureSpace(8);
    doc.setFillColor(...PDF_COLOR.bg);
    doc.rect(MARGIN, y - 4, CONTENT_WIDTH, 8, 'F');
    doc.setFontSize(8.5).setFont(PDF_FONT.body, 'normal').setTextColor(...PDF_COLOR.monitorDeep);
    write(
      `Note: ${simResult.degradedRounds.length} of ${simResult.totalRounds} rounds were estimated rather than modelled.`,
      MARGIN + 2, y,
    );
    doc.setTextColor(...PDF_COLOR.ink);
    y += 9;
  }

  doc.setDrawColor(...PDF_COLOR.primary);
  doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
  y += 8;

  // ── 1. Executive Summary ─────────────────────────────────────────────
  doc.setFontSize(10).setFont(PDF_FONT.body, 'normal').setTextColor(...PDF_COLOR.ink);
  const summaryLines = wrap(report.executive_summary);
  sectionHeading('1', 'Executive Summary', Math.min(summaryLines.length, 3) * lineHeight(10));
  doc.setFontSize(10).setFont(PDF_FONT.body, 'normal').setTextColor(...PDF_COLOR.ink);
  writeBlock(summaryLines, MARGIN, 10, 8);
  doc.setTextColor(...PDF_COLOR.ink);

  // ── 1b. Cancer Stage — real data only, never simulated ───────────────
  // Same rule as the on-screen section: a stage is only ever printed when it
  // was extracted from the source report's own text; otherwise this shows
  // the simulation's own modelled extent, explicitly not a clinical stage.
  sectionHeading('1b', 'Cancer Stage', 3 * lineHeight(10));
  doc.setFontSize(10).setFont(PDF_FONT.body, 'normal').setTextColor(...PDF_COLOR.ink);
  if (staging) {
    const stageLine = `${staging.stage ?? ''} ${staging.tnm ? `(T:${staging.tnm.t} N:${staging.tnm.n} M:${staging.tnm.m})` : ''}`.trim();
    doc.setFont(PDF_FONT.mono, 'bold');
    write(stageLine, MARGIN, y);
    y += 6;
    doc.setFont(PDF_FONT.body, 'italic').setFontSize(9).setTextColor(...PDF_COLOR.muted);
    const quoteLines = wrap(`As stated in ${sourceReportFileName || 'your report'}: "${staging.sourceQuote}"`);
    writeBlock(quoteLines, MARGIN, 9, 3);
    doc.setFont(PDF_FONT.body, 'normal').setFontSize(9).setTextColor(...PDF_COLOR.muted);
    // The attribution belongs to the quote above it — reserve its line so the
    // two are never separated by a page break.
    ensureSpace(lineHeight(9));
    write("This is your doctor's own finding, not something this simulation calculated.", MARGIN, y);
    y += 8;
  } else {
    const lines = wrap(
      'Your original report does not state a formal cancer stage, and this simulation does not ' +
      'calculate one. Clinical staging (TNM / Stage I-IV) requires imaging and pathology results ' +
      "this simulation does not have access to — ask your oncologist what stage applies to your case.",
    );
    writeBlock(lines, MARGIN, 10, 8);
  }
  doc.setTextColor(...PDF_COLOR.ink);

  // ── 2. Key Turning Points ────────────────────────────────────────────
  // Each entry is measured before anything is drawn, so the heading knows how
  // much its first entry needs and never sits alone at the foot of a page.
  const turningPointBlocks = report.turning_points.map((tp) => {
    doc.setFont(PDF_FONT.body, 'normal').setFontSize(9);
    const explLines = wrap(tp.biological_explanation);
    doc.setFont(PDF_FONT.body, 'bold').setFontSize(8.5);
    const interventionLines = wrap(`Intervention: ${tp.intervention}`);
    return {
      tp,
      explLines,
      interventionLines,
      height: 5 + explLines.length * lineHeight(9) + 2 + interventionLines.length * lineHeight(8.5),
    };
  });
  sectionHeading('2', 'Key Turning Points', firstBlockHeight(turningPointBlocks, 20));
  turningPointBlocks.forEach(({ tp, explLines, interventionLines, height }) => {
    ensureSpace(height);

    doc.setFontSize(10).setFont(PDF_FONT.display, 'bold').setTextColor(...PDF_COLOR.ink);
    write(`Round ${tp.round} — ${tp.title}`, MARGIN, y);
    y += 5;
    doc.setFont(PDF_FONT.body, 'normal').setFontSize(9).setTextColor(...PDF_COLOR.muted);
    writeBlock(explLines, MARGIN, 9, 2);
    doc.setFont(PDF_FONT.body, 'bold').setFontSize(8.5).setTextColor(...PDF_COLOR.normalDeep);
    writeBlock(interventionLines, MARGIN, 8.5, 6);
    doc.setTextColor(...PDF_COLOR.ink);
  });
  y += 2;

  // ── 3. Risk Assessment (vector bars, not a chart screenshot) ─────────
  // A bar chart split 1 row / 4 rows across a page break reads as broken, so
  // the heading only commits to a page that can hold at least three rows.
  sectionHeading('3', 'Risk Assessment', Math.min(report.risk_assessment.length, 3) * 9);
  report.risk_assessment.forEach((item) => {
    ensureSpace(11);
    doc.setFontSize(9.5).setFont(PDF_FONT.body, 'normal').setTextColor(...PDF_COLOR.ink);
    write(`${item.label}  (confidence ${item.confidence}%)`, MARGIN, y);
    doc.setFont(PDF_FONT.mono, 'bold');
    // Flush with the right end of the bar below it — a fixed offset left
    // "100%" and "8%" landing in different places.
    writeRight(`${item.probability}%`, y);
    const barY = y + 1.5;
    const barWidth = CONTENT_WIDTH;
    doc.setFillColor(...PDF_COLOR.border);
    doc.rect(MARGIN, barY, barWidth, 3, 'F');
    // The bar states how likely a risk is, so it is a zone colour, not decoration.
    const riskColor: Rgb = item.probability >= 66 ? PDF_COLOR.urgent
      : item.probability >= 33 ? PDF_COLOR.monitor
      : PDF_COLOR.normal;
    doc.setFillColor(...riskColor);
    doc.rect(MARGIN, barY, barWidth * Math.min(item.probability, 100) / 100, 3, 'F');
    y += 9;
  });
  doc.setTextColor(...PDF_COLOR.ink);
  y += 4;

  // ── 4. Treatment Recommendations ─────────────────────────────────────
  const treatmentBlocks = [...report.treatment_recommendations]
    .sort((a, b) => a.rank - b.rank)
    .map((tx) => {
      doc.setFont(PDF_FONT.body, 'normal').setFontSize(9);
      const rationaleLines = wrap(tx.rationale);
      doc.setFont(PDF_FONT.body, 'bold').setFontSize(8.5);
      const impactLines = wrap(`Predicted impact: ${tx.predicted_impact}`);
      return {
        tx,
        rationaleLines,
        impactLines,
        height: 5 + rationaleLines.length * lineHeight(9) + 2 + impactLines.length * lineHeight(8.5),
      };
    });
  sectionHeading('4', 'Treatment Recommendations', firstBlockHeight(treatmentBlocks, 18));
  treatmentBlocks
    .forEach(({ tx, rationaleLines, impactLines, height }) => {
      ensureSpace(height);

      doc.setFontSize(10).setFont(PDF_FONT.display, 'bold').setTextColor(...PDF_COLOR.ink);
      write(`#${tx.rank} ${tx.name}  (${tx.evidence_level} evidence)`, MARGIN, y);
      y += 5;
      doc.setFont(PDF_FONT.body, 'normal').setFontSize(9).setTextColor(...PDF_COLOR.muted);
      writeBlock(rationaleLines, MARGIN, 9, 2);
      doc.setFont(PDF_FONT.body, 'bold').setFontSize(8.5).setTextColor(...PDF_COLOR.normalDeep);
      // Was a single unwrapped line — a long impact sentence ran off the page.
      writeBlock(impactLines, MARGIN, 8.5, 5);
      doc.setTextColor(...PDF_COLOR.ink);
    });
  y += 2;

  // ── 5. Confidence Signals ────────────────────────────────────────────
  // The stability chip sits in its own column; the finding and its assumption
  // both hang off the same indent so the block reads as one entry.
  const SIGNAL_INDENT = 22;
  const signalBlocks = report.confidence_signals.map((sig) => {
    doc.setFont(PDF_FONT.body, 'normal').setFontSize(9.5);
    const findingLines = wrap(sig.finding, CONTENT_WIDTH - SIGNAL_INDENT);
    doc.setFont(PDF_FONT.body, 'italic').setFontSize(8.5);
    const assumptionLines = sig.assumption
      ? wrap(`Assumes: ${sig.assumption}`, CONTENT_WIDTH - SIGNAL_INDENT)
      : [];
    return {
      sig,
      findingLines,
      assumptionLines,
      height: findingLines.length * lineHeight(9.5) + assumptionLines.length * lineHeight(8.5) + 3,
    };
  });
  sectionHeading('5', 'Confidence Signals', firstBlockHeight(signalBlocks, 12));
  signalBlocks.forEach(({ sig, findingLines, assumptionLines, height }) => {
    ensureSpace(height);

    doc.setFontSize(8.5).setFont(PDF_FONT.mono, 'bold');
    doc.setTextColor(...(sig.stability === 'stable' ? PDF_COLOR.normalDeep : PDF_COLOR.monitorDeep));
    write(sig.stability.toUpperCase(), MARGIN, y);
    doc.setFont(PDF_FONT.body, 'normal').setFontSize(9.5).setTextColor(...PDF_COLOR.ink);
    doc.text(findingLines, MARGIN + SIGNAL_INDENT, y);
    y += Math.max(findingLines.length * lineHeight(9.5), 4.5);
    if (assumptionLines.length) {
      doc.setFont(PDF_FONT.body, 'italic').setFontSize(8.5).setTextColor(...PDF_COLOR.muted);
      writeBlock(assumptionLines, MARGIN + SIGNAL_INDENT, 8.5, 0);
    }
    y += 3;
    doc.setTextColor(...PDF_COLOR.ink);
  });

  if (report.parallel_runs_note) {
    doc.setFontSize(8.5).setFont(PDF_FONT.body, 'italic').setTextColor(...PDF_COLOR.muted);
    const noteLines = wrap(report.parallel_runs_note);
    ensureSpace(noteLines.length * lineHeight(8.5) + 4);
    writeBlock(noteLines, MARGIN, 8.5, 0);
    doc.setTextColor(...PDF_COLOR.ink);
  }

  // ── Footer: identity + disclaimer + page numbers on every page ───────
  // Repeated on every page (not just page 1) so identity and the simulation
  // disclosure survive even if pages are separated, printed individually, or
  // only one page of a forwarded PDF is seen. See REPORT-HEADER-FIX.md §4.
  const pageCount = doc.getNumberOfPages();
  const identityLine = pdfSafeText(`${displayName} — ${displayReportId}`);
  const disclaimerLine = 'AI-generated simulation — not a substitute for clinical judgment.';
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7).setFont(PDF_FONT.mono, 'normal').setTextColor(...PDF_COLOR.slate);
    const identityWidth = doc.getTextWidth(identityLine);
    const pageLabel = `Page ${p} of ${pageCount}`;
    const pageLabelWidth = doc.getTextWidth(pageLabel);
    doc.setFont(PDF_FONT.body, 'normal');
    const disclaimerWidth = doc.getTextWidth(pdfSafeText(disclaimerLine));

    // The disclaimer used to start at a fixed x, which a long patient name
    // would run straight into. It is centred in whatever gap the measured
    // identity and page label leave, and drops to its own line when that gap
    // is too narrow — it may never be pushed off the page.
    const gapStart = MARGIN + identityWidth + 4;
    const gapEnd = RIGHT_EDGE - pageLabelWidth - 4;
    const fitsOnOneLine = disclaimerWidth <= gapEnd - gapStart;
    write(
      disclaimerLine,
      fitsOnOneLine
        ? gapStart + (gapEnd - gapStart - disclaimerWidth) / 2
        : (PAGE_WIDTH - disclaimerWidth) / 2,
      fitsOnOneLine ? FOOTER_Y : FOOTER_Y - 4,
    );

    doc.setFont(PDF_FONT.mono, 'normal');
    doc.text(identityLine, MARGIN, FOOTER_Y);
    doc.text(pageLabel, RIGHT_EDGE - pageLabelWidth, FOOTER_Y);
    doc.setTextColor(...PDF_COLOR.ink);
  }

  doc.save(`kritrima-report-${disease.replace(/\s+/g, '-').toLowerCase()}-${Date.now()}.pdf`);
}
