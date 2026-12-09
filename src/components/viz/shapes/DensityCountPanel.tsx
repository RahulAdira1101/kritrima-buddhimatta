// density_count — counts per field of view (urine microscopy etc). Caps the
// drawn dots so a count of 101 never renders 101 circles or implies the app
// counted them individually. See UNIVERSAL-VIZ-SYSTEM_1787465850242.md §4.3.
import PanelCard from '../PanelCard';
import { BAND_HEX, BAND_LABEL } from '../bandStyles';
import type { ShapeProps } from '../types';

const MAX_DOTS = 40;

export default function DensityCountPanel({ definition, markers, renderActions }: ShapeProps) {
  const unit = (definition.options?.unit as string) || '';
  return (
    <PanelCard title={definition.title} subtitle={definition.subtitle}>
      <div className="space-y-5">
        {markers.map((m) => {
          if (m.value == null) return null;
          const dots = Math.min(MAX_DOTS, Math.max(0, Math.round(m.value)));
          const capped = m.value > MAX_DOTS;
          return (
            <div key={m.id} className="pb-4 border-b border-clinical-ink/10 last:border-0 last:pb-0">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
                <span className="font-semibold text-clinical-ink text-sm">{m.label}</span>
                <span className="text-sm font-bold text-clinical-ink">
                  {m.value} {unit}
                </span>
              </div>
              <svg viewBox="0 0 300 60" className="w-full h-12" aria-hidden="true">
                {Array.from({ length: dots }, (_, i) => (
                  <circle
                    key={i}
                    r={3.5}
                    fill={BAND_HEX[m.band]}
                    opacity={0.75}
                    cx={12 + (i % 20) * 14.5}
                    cy={16 + Math.floor(i / 20) * 16}
                  />
                ))}
              </svg>
              {capped && (
                <p className="text-xs text-clinical-muted mt-1">
                  Showing {MAX_DOTS} of {m.value} — too many to draw individually.
                </p>
              )}
              <p className="text-xs font-medium mt-1" style={{ color: BAND_HEX[m.band] }}>{BAND_LABEL[m.band]}</p>
              <div className="mt-2">{renderActions(m.sourceFinding)}</div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-clinical-muted mt-4 italic">
        A diagram based on the counts in your report — not an image of your actual sample.
      </p>
    </PanelCard>
  );
}
