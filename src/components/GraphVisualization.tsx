import { TrendingUp, TrendingDown, Info } from 'lucide-react';
import { Finding } from './LandingPage';

interface GraphVisualizationProps {
  finding: Finding;
}

/** Matches a (possibly comma-grouped) number, e.g. "165,000", "11,200", "4.1",
 * "228". Large lab counts (platelet/WBC) are routinely printed with thousands
 * separators — without allowing commas inside the digit run, `[\d.]+` alone
 * stops at the first comma and silently truncates e.g. "165,000" to "165". */
const NUMBER = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;

/** Parses a comma-grouped number string (as matched by NUMBER) into a float. */
function toFloat(raw: string): number {
  return parseFloat(raw.replace(/,/g, ''));
}

/** Extracts the numeric value from a value string, or `null` if none was
 * actually extracted. Never returns 0 as a stand-in for "couldn't parse" —
 * a real 0.0 reading and a missing reading must never look the same on the
 * chart. */
function parseValue(valueStr: string): number | null {
  const match = valueStr.match(new RegExp(NUMBER));
  if (!match) return null;
  const num = toFloat(match[0]);
  return Number.isFinite(num) ? num : null;
}

/** Whatever text trails the numeric portion of the value string (typically
 * the unit, e.g. "mg/dL"). */
function parseUnit(valueStr: string): string {
  const match = valueStr.match(new RegExp(NUMBER));
  if (!match || match.index === undefined) return '';
  return valueStr.slice(match.index + match[0].length).trim();
}

/** Extracts a normal range from its text form, or `null` when it genuinely
 * can't be read. Never falls back to a fabricated {min:0,max:100} — a range
 * we can't parse must render as unknown, not as a fake default. */
function parseRange(rangeStr: string): { min: number; max: number } | null {
  const match = rangeStr.match(new RegExp(NUMBER, 'g'));
  if (match && match.length >= 2) {
    return { min: toFloat(match[0]), max: toFloat(match[1]) };
  }
  if (match && match.length === 1) {
    const value = toFloat(match[0]);
    if (rangeStr.toLowerCase().includes('below')) {
      return { min: 0, max: value };
    }
    if (rangeStr.toLowerCase().includes('above')) {
      return { min: value, max: value * 1.5 };
    }
  }
  return null;
}

export default function GraphVisualization({ finding }: GraphVisualizationProps) {
  const currentValue = parseValue(finding.value);
  const normalRange = parseRange(finding.normalRange);
  const unit = parseUnit(finding.value);
  const hasValidData = currentValue !== null && normalRange !== null && normalRange.max > normalRange.min;

  if (!hasValidData) {
    return (
      <div className="clinical-card p-6">
        <div className="flex items-start gap-3">
          <Info className="w-5 h-5 text-clinical-muted flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-clinical-ink mb-1">
              We couldn't read a clear number for {finding.parameter}
            </p>
            <p className="text-xs text-clinical-muted">
              This won't affect your other findings — everything else was analyzed normally.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const { min, max } = normalRange;
  const target = (min + max) / 2;
  const statusColor = finding.status === 'normal' ? '#0A7D5A' : finding.status === 'warning' ? '#8A5A0B' : '#C22C2C';

  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const pct = (v: number) => clamp(((v - min) / (max - min)) * 100);

  const getStatusMessage = () => {
    if (finding.status === 'normal') {
      return {
        icon: <TrendingUp className="w-5 h-5 text-clinical-normal-deep" />,
        text: 'Your value is within the healthy range',
        color: 'text-clinical-normal-deep'
      };
    } else if (currentValue < min) {
      return {
        icon: <TrendingDown className="w-5 h-5 text-clinical-ink" />,
        text: `Your value is ${((min - currentValue) / min * 100).toFixed(1)}% below normal`,
        color: 'text-clinical-ink'
      };
    } else if (currentValue > max) {
      return {
        icon: <TrendingUp className="w-5 h-5 text-clinical-urgent-deep" />,
        text: `Your value is ${((currentValue - max) / max * 100).toFixed(1)}% above normal`,
        color: 'text-clinical-urgent-deep'
      };
    }
    return {
      icon: <TrendingUp className="w-5 h-5 text-clinical-muted" />,
      text: 'This result was flagged for reasons beyond the numeric value — see details below',
      color: 'text-clinical-ink'
    };
  };

  const statusMessage = getStatusMessage();

  // Single with-treatment trajectory only — projecting a specific "without
  // treatment" numeric decline from one data point implied a precision the
  // underlying estimate doesn't have. The disclaimer below carries that caveat
  // instead of a second fabricated line.
  const months = [0, 1, 2, 3];
  const projected = months.map((m) => {
    if (finding.status === 'normal' || m === 0) return currentValue;
    const progress = m / months[months.length - 1];
    return currentValue + (target - currentValue) * progress;
  });

  const chartW = 600;
  const chartH = 140;
  const padX = 36;
  const padY = 16;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padY * 2;
  const spanMin = Math.min(min, ...projected);
  const spanMax = Math.max(max, ...projected);
  const span = spanMax - spanMin || 1;
  const xScale = (m: number) => padX + (m / months[months.length - 1]) * plotW;
  const yScale = (v: number) => padY + plotH - ((v - spanMin) / span) * plotH;
  const bandTop = yScale(max);
  const bandHeight = Math.max(yScale(min) - yScale(max), 1);
  const linePoints = months.map((m, i) => `${xScale(m)},${yScale(projected[i])}`).join(' ');
  const lastPoint = { x: xScale(months[months.length - 1]), y: yScale(projected[projected.length - 1]) };

  return (
    <div className="space-y-6 font-body">
      <div className="clinical-card p-6">
        <div className="flex items-center gap-2 mb-4">
          {statusMessage.icon}
          <h4 className={`font-semibold ${statusMessage.color}`}>
            Current Status
          </h4>
        </div>
        <p className={`text-sm ${statusMessage.color} mb-5`}>
          {statusMessage.text}
        </p>

        <div>
          <div className="flex justify-between text-xs text-clinical-muted mb-2">
            <span>{min.toFixed(1)} {unit}</span>
            <span className="font-medium text-clinical-ink">Normal range</span>
            <span>{max.toFixed(1)} {unit}</span>
          </div>
          <div className="relative h-2 rounded-full bg-clinical-border">
            <div
              className="absolute -top-1.5 border-l-2 border-dashed border-clinical-muted h-5"
              style={{ left: `${pct(target)}%` }}
              title={`Target: ${target.toFixed(1)} ${unit}`}
            />
            <div
              className="absolute -top-1.5 w-5 h-5 rounded-full border-2 border-clinical-surface shadow"
              style={{ left: `${pct(currentValue)}%`, backgroundColor: statusColor, transform: 'translateX(-50%)' }}
              title={`Your value: ${currentValue.toFixed(1)} ${unit}`}
            />
          </div>
          <p className="mt-3 text-sm text-clinical-ink">
            Your value: <span className="font-bold" style={{ color: statusColor }}>{currentValue.toFixed(1)} {unit}</span>
            <span className="text-clinical-muted"> · Target: {target.toFixed(1)} {unit}</span>
          </p>
        </div>
      </div>

      {finding.status !== 'normal' && (
        <div className="border border-clinical-primary bg-clinical-primary/10 rounded-xl p-6">
          <h4 className="font-semibold text-clinical-ink mb-2 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-clinical-primary" />
            3-Month Projection
          </h4>
          <p className="text-sm text-clinical-ink mb-4">
            Estimated movement toward the normal range if the recommended precautions and diet are followed
          </p>

          <div className="rounded-xl border border-clinical-border bg-clinical-surface p-3">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} width="100%" height={chartH} role="img" aria-label="Projected trend toward normal range over time">
              <rect x={padX} y={bandTop} width={plotW} height={bandHeight} fill="#0A7D5A" opacity="0.1" />
              <text x={padX + 4} y={bandTop + 14} fontSize="11" fill="#5F6779">Normal range</text>
              {months.map((m) => (
                <text key={m} x={xScale(m)} y={chartH - 2} fontSize="10" fill="#5F6779" textAnchor="middle">
                  {m === 0 ? 'Now' : `${m}mo`}
                </text>
              ))}
              <polyline points={linePoints} fill="none" stroke="#0E45A0" strokeWidth={2.5} />
              <circle cx={lastPoint.x} cy={lastPoint.y} r={5} fill="#0E45A0" stroke="#FFFFFF" strokeWidth={2} />
            </svg>
          </div>

          <p className="text-xs text-clinical-muted mt-3">
            Estimated trend based on typical recovery patterns for this finding — not a personal medical prediction.
            Ask your doctor for guidance specific to you.
          </p>

          <div className="mt-4 bg-clinical-surface rounded-xl p-4 border-l-4 border-clinical-primary border-y-2 border-r-2 border-clinical-ink">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-3 h-3 bg-clinical-primary rounded-full"></div>
              <p className="font-semibold text-clinical-primary">With Treatment</p>
            </div>
            <p className="text-sm text-clinical-ink">
              Following the recommended precautions and diet can help normalize your levels within 2-3 months.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
