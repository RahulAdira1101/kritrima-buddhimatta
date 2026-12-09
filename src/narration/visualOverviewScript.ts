// Read-aloud narration — Visual Overview section. Unlike the shorter
// "Detailed Analysis" script, this one is meant to be a full walkthrough of
// every chart/diagram on the page: what the finding is, what the chart shape
// is showing (bar/gauge vs. diagram), the actual value and range, the
// explanation, precautions, and (if unlocked) the cause — read out loud in
// the same severity-first order the visual cards render in.
import type { Finding } from '../components/LandingPage';
import { bandFromFinding, type SeverityBand } from '../components/findings/FindingCard';
import { applyPronunciationOverrides } from './pronunciationDictionary';
import type { NarrationSegment } from './scriptBuilder';

const SEVERITY_ORDER: SeverityBand[] = ['urgent', 'discuss', 'monitor', 'normal'];

const BAND_LABEL: Record<SeverityBand, string> = {
  urgent: 'needs care soon',
  discuss: 'worth discussing with your doctor',
  monitor: 'worth keeping an eye on',
  normal: 'within the normal range',
};

export function buildVisualOverviewScript(findings: Finding[]): NarrationSegment[] {
  const ordered = [...findings].sort(
    (a, b) => SEVERITY_ORDER.indexOf(bandFromFinding(a)) - SEVERITY_ORDER.indexOf(bandFromFinding(b)),
  );

  if (ordered.length === 0) return [];

  const intro: NarrationSegment = {
    findingId: 'visual-overview-intro',
    title: 'Visual Overview',
    text: applyPronunciationOverrides(
      `This section shows ${ordered.length} result${ordered.length === 1 ? '' : 's'} from your report as charts and diagrams. I'll go through each one in detail, including what its chart is showing.`,
    ),
  };

  const body = ordered.map((f) => {
    const band = bandFromFinding(f);
    const hasNumericChart = !!(f.value && f.normalRange);
    const chartLine = hasNumericChart
      ? `This is charted above — your value is ${f.value}, against a normal range of ${f.normalRange}.`
      : `This one is shown above as a diagram rather than a number chart, since it's a descriptive finding rather than a measurement.`;
    const parts = [
      `${f.parameter} is ${BAND_LABEL[band]}.`,
      chartLine,
      f.explanation,
      ...(f.precautions ?? []),
    ];
    // Same rule as the other narration scripts: a locked finding's cause is
    // simply left out, never mentioned or flagged as locked.
    if (!f.locked && f.cause) parts.push(f.cause);
    return {
      findingId: `viz-overview-${f.id}`,
      title: f.plainHeadline || f.parameter,
      text: applyPronunciationOverrides(parts.filter(Boolean).join('. ')),
    };
  });

  return [intro, ...body];
}
