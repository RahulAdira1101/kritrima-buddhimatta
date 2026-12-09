// Plain-language finding card — see attached_assets/FINDING-CARD-PLAIN-LANGUAGE.md.
//
// Used only for categorical/descriptive findings (e.g. imaging results like
// "Diffuse disc bulge...") that have no numeric value to plot on a gauge.
// Numeric lab findings keep their existing gauge-based card (RangeGaugeBar
// in ResultsPage.tsx) untouched — this component does not replace that, it
// fills the same slot for the other kind of finding.
//
// Presentation only: severity (`band`) still comes entirely from
// server/lib/severity.ts. This component never decides urgency, it only
// renders it using the same normal/monitor/discuss/urgent vocabulary.
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Finding } from '../LandingPage';
import { annotateWithGlossary } from './GlossaryTerm';
import CardSpeakerButton from '../CardSpeakerButton';
import type { NarrationPlayer } from '../../narration/useNarrationPlayer';

export type SeverityBand = 'normal' | 'monitor' | 'discuss' | 'urgent';

interface BandMeta {
  label: string;
  bg: string;
  border: string;
  text: string;
  message: string;
}

export const BAND_META: Record<SeverityBand, BandMeta> = {
  normal: {
    label: 'Normal',
    bg: 'bg-clinical-normal/10',
    border: 'border-clinical-normal',
    text: 'text-clinical-normal-deep',
    message: 'Within the expected range — no action needed.',
  },
  monitor: {
    label: 'Worth watching',
    bg: 'bg-clinical-monitor/15',
    border: 'border-clinical-monitor',
    text: 'text-clinical-ink',
    message: 'Worth keeping an eye on at your next routine check-in.',
  },
  discuss: {
    label: 'Worth discussing',
    bg: 'bg-clinical-discuss/15',
    border: 'border-clinical-discuss',
    text: 'text-clinical-ink',
    message: 'Worth a proper conversation with a doctor — not an emergency tonight, but not something to leave unaddressed.',
  },
  urgent: {
    label: 'Care needed soon',
    bg: 'bg-clinical-urgent/10',
    border: 'border-clinical-urgent',
    text: 'text-clinical-urgent-deep',
    message: 'This needs prompt medical attention — please contact a doctor promptly rather than waiting for a routine visit.',
  },
};

/** Falls back to the existing status when a report predates the `band`
 * field (older cached analyses) — never blocks rendering on a missing field. */
export function bandFromFinding(finding: Pick<Finding, 'band' | 'status'>): SeverityBand {
  if (finding.band) return finding.band;
  if (finding.status === 'critical') return 'urgent';
  if (finding.status === 'warning') return 'discuss';
  return 'normal';
}

interface FindingCardProps {
  /** Short eyebrow above the headline, e.g. the finding's parameter name. */
  location: string;
  plainHeadline: string;
  plainExplanation: string;
  band: SeverityBand;
  /** The exact original wording — unchanged, just relocated behind a toggle. */
  technicalFinding: string;
  technicalReference?: string;
  /** Existing "What is this?" / "Why does this happen?" triggers — rendered
   * as-is from ResultsPage so their own state/logic is untouched. */
  actions?: React.ReactNode;
  index?: number;
  player?: NarrationPlayer;
}

export default function FindingCard({
  location, plainHeadline, plainExplanation, band,
  technicalFinding, technicalReference, actions,
  index, player,
}: FindingCardProps) {
  const [showTechnical, setShowTechnical] = useState(false);
  const meta = BAND_META[band];
  const isNarrating = player !== undefined && index !== undefined && player.activeIndex === index;

  return (
    <div className={`flex-1 ${isNarrating ? 'ring-2 ring-clinical-primary rounded-lg' : ''}`}>
      <div className="flex items-center gap-3 mb-2 flex-wrap">
        <span className="font-mono text-[11px] uppercase tracking-wide text-clinical-muted">
          {location}
        </span>
        <span className={`text-[11px] font-semibold px-2 py-0.5 border ${meta.bg} ${meta.text} ${meta.border}`}>
          {meta.label}
        </span>
        {player && index !== undefined && <CardSpeakerButton player={player} index={index} />}
        {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
      </div>

      <h3 className="font-clinical font-bold text-lg text-clinical-ink leading-snug mb-2">
        {plainHeadline}
      </h3>
      <p className="text-clinical-ink leading-relaxed mb-3">
        {plainExplanation}
      </p>

      <div className={`flex items-start gap-2 p-3 border ${meta.bg} ${meta.border} mb-3`}>
        <span className={`mt-0.5 ${meta.text}`} aria-hidden="true">●</span>
        <p className={`text-sm ${meta.text}`}>
          <strong>{meta.label}:</strong> {meta.message}
        </p>
      </div>

      <div className="border border-clinical-ink">
        <button
          type="button"
          onClick={() => setShowTechnical((v) => !v)}
          className="w-full flex items-center justify-between px-3 py-2 bg-clinical-bg text-xs font-semibold text-clinical-muted hover:bg-clinical-bg/70 transition-colors"
        >
          <span>Show the exact medical wording</span>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showTechnical ? 'rotate-180' : ''}`} />
        </button>

        {showTechnical && (
          <div className="px-3 py-3 bg-clinical-surface border-t-2 border-clinical-ink">
            <p className="text-xs text-clinical-muted font-mono leading-relaxed">
              &ldquo;{annotateWithGlossary(technicalFinding)}.&rdquo;
              {technicalReference && ` Reference: ${technicalReference}.`}
            </p>
            <p className="text-[11px] text-clinical-muted/80 mt-1.5">
              Bring this exact wording to your appointment if helpful.{' '}
              <span className="underline decoration-dotted">Underlined terms</span> can be tapped for a plain-English definition.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
