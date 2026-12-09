// Read-aloud narration — builds the ordered list of spoken segments from the
// report's findings. Reads the same locked/unlocked data the visible UI
// already uses; never changes what's locked or announces that something is.
import type { Finding } from '../components/LandingPage';
import { bandFromFinding, type SeverityBand } from '../components/findings/FindingCard';
import { applyPronunciationOverrides } from './pronunciationDictionary';

export interface NarrationSegment {
  findingId: string;
  title: string;
  text: string;
}

// Care-needed findings are read first, normal findings last — independent of
// whatever order the findings happen to render in on the page.
const SEVERITY_ORDER: SeverityBand[] = ['urgent', 'discuss', 'monitor', 'normal'];

export function buildNarrationScript(findings: Finding[]): NarrationSegment[] {
  const ordered = [...findings].sort(
    (a, b) => SEVERITY_ORDER.indexOf(bandFromFinding(a)) - SEVERITY_ORDER.indexOf(bandFromFinding(b)),
  );
  return ordered.map((f) => {
    const parts = [f.parameter, f.explanation, ...(f.precautions ?? [])];
    // A locked finding's cause is simply absent from the script — never
    // mentioned, never announced as "locked" — same rule the visible UI follows.
    if (!f.locked && f.cause) parts.push(f.cause);
    return {
      findingId: f.id,
      title: f.plainHeadline || f.parameter,
      text: applyPronunciationOverrides(parts.filter(Boolean).join('. ')),
    };
  });
}
