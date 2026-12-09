// composition — parts of a whole that sum to ~100% (WBC differential, lipid
// fractions). Rendered as a proportional stacked bar plus per-part bands.
import PanelCard from '../PanelCard';
import { BAND_CLASSES, BAND_HEX, BAND_LABEL } from '../bandStyles';
import type { ShapeProps } from '../types';

export default function CompositionPanel({ definition, markers, renderActions }: ShapeProps) {
  const roles = (definition.options?.roles as Record<string, string>) || {};
  const numeric = markers.filter((m) => m.value != null);
  if (numeric.length === 0) return null;
  const total = numeric.reduce((sum, m) => sum + (m.value as number), 0) || 1;

  return (
    <PanelCard title={definition.title} subtitle={definition.subtitle}>
      <div
        className="flex h-8 rounded-xl overflow-hidden border border-clinical-ink"
        role="img"
        aria-label={numeric.map((m) => `${m.label} ${m.value}${m.unit ?? ''}`).join(', ')}
      >
        {numeric.map((m) => (
          <span
            key={m.id}
            style={{ width: `${((m.value as number) / total) * 100}%`, backgroundColor: BAND_HEX[m.band] }}
            title={`${m.label}: ${m.value}${m.unit ?? ''}`}
          />
        ))}
      </div>

      <div className="grid sm:grid-cols-2 gap-3 mt-4">
        {numeric.map((m) => {
          const bandClasses = BAND_CLASSES[m.band];
          return (
            <div key={m.id} className={`p-3 rounded-xl border ${bandClasses.border} ${bandClasses.bg}`}>
              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <p className="text-sm font-semibold text-clinical-ink">
                  {m.label} {roles[m.key] && <span className="font-normal text-clinical-muted">{roles[m.key]}</span>}
                </p>
                <p className={`text-sm font-bold ${bandClasses.text}`}>{m.value}{m.unit ? ` ${m.unit}` : ''}</p>
              </div>
              <p className={`text-[11px] font-medium mt-1 ${bandClasses.text}`}>{BAND_LABEL[m.band]}</p>
              <div className="mt-1.5">{renderActions(m.sourceFinding)}</div>
            </div>
          );
        })}
      </div>
    </PanelCard>
  );
}
