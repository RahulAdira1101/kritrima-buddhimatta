// Shared range-vs-value gauge — the single implementation of "one number
// plotted against a reference band" used both by RangeScalarPanel (Visual
// Overview) and ResultsPage's Detailed Analysis list, so the two sections
// never drift into two competing gauge designs again.
import { BAND_CLASSES } from './bandStyles';
import type { SeverityBand } from '../findings/FindingCard';

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

interface RangeGaugeBarProps {
  label: string;
  value: number;
  unit?: string;
  /** Raw reference-range text as printed in the report, shown when no upper
   * bound could be parsed (e.g. a ">" only range). */
  rawRange: string;
  refLow?: number;
  refHigh?: number;
  band: SeverityBand;
}

export default function RangeGaugeBar({ label, value, unit, rawRange, refLow, refHigh, band }: RangeGaugeBarProps) {
  const bandClasses = BAND_CLASSES[band];
  const lo = refLow ?? 0;
  const hi = refHigh ?? value * 1.5;
  const span = hi - lo || 1;
  const axisMin = lo - span * 0.7;
  const axisMax = hi + span * 0.7;
  const pct = (v: number) => ((v - axisMin) / (axisMax - axisMin)) * 100;
  const bandLeft = Math.max(0, Math.min(100, pct(lo)));
  const bandWidth = Math.max(0, Math.min(100, pct(hi)) - bandLeft);
  const markerLeft = Math.max(2, Math.min(98, pct(value)));

  return (
    <div>
      <div
        className="relative h-6 rounded-full bg-clinical-bg border border-clinical-ink overflow-hidden"
        role="img"
        aria-label={`${label}: ${value}${unit ?? ''}.${refHigh != null ? ` Normal range ${lo} to ${hi}.` : ''}`}
      >
        {refHigh != null && (
          <span
            className="absolute inset-y-0 bg-clinical-normal/30"
            style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
          />
        )}
        <span
          className={`absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-clinical-surface shadow ${bandClasses.dot}`}
          style={{ left: `calc(${markerLeft}% - 8px)` }}
        />
      </div>
      {refHigh != null ? (
        <div className="flex justify-between mt-1 text-xs text-clinical-muted">
          <span>{fmt(lo)}</span>
          <span className="font-medium text-clinical-normal-deep">normal</span>
          <span>{fmt(hi)}</span>
        </div>
      ) : (
        <p className="mt-1 text-xs text-clinical-muted">Reference: {rawRange}</p>
      )}
    </div>
  );
}
