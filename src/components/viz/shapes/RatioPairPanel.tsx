// ratio_pair — when the relationship between two values IS the finding
// (LDL:HDL, SGOT/SGPT, etc). See UNIVERSAL-VIZ-SYSTEM_1787465850242.md §4.2.
import PanelCard from '../PanelCard';
import { BAND_CLASSES, BAND_LABEL } from '../bandStyles';
import type { ShapeProps } from '../types';

export default function RatioPairPanel({ definition, markers, renderActions }: ShapeProps) {
  const goodKey = definition.options?.goodMarker as string | undefined;
  const good = markers.find((m) => m.key === goodKey);
  const other = markers.find((m) => m.key !== good?.key);

  // Guardrail: never draw a relationship we don't have both halves of.
  if (!good || !other || good.value == null || other.value == null) return null;

  const total = good.value + other.value || 1;
  const goodPct = (good.value / total) * 100;
  const otherPct = 100 - goodPct;

  return (
    <PanelCard title={definition.title} subtitle={definition.subtitle}>
      <div
        className="flex h-10 rounded-xl overflow-hidden border border-clinical-ink"
        role="img"
        aria-label={`${other.label} ${other.value}${other.unit ?? ''} versus ${good.label} ${good.value}${good.unit ?? ''}`}
      >
        <span
          className="flex items-center justify-center text-xs font-semibold text-white bg-clinical-monitor-deep"
          style={{ width: `${otherPct}%` }}
        >
          {otherPct > 15 && other.label}
        </span>
        <span
          className="flex items-center justify-center text-xs font-semibold text-white bg-clinical-normal-deep"
          style={{ width: `${goodPct}%` }}
        >
          {goodPct > 15 && good.label}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-4 mt-4">
        {[other, good].map((m) => {
          const bandClasses = BAND_CLASSES[m.band];
          return (
            <div key={m.id} className={`p-3 rounded-xl border ${bandClasses.border} ${bandClasses.bg}`}>
              <p className={`text-2xl font-bold ${bandClasses.text}`}>{m.value}{m.unit ? ` ${m.unit}` : ''}</p>
              <p className="text-xs text-clinical-muted mt-0.5">{m.label}</p>
              <p className={`text-xs font-medium mt-1 ${bandClasses.text}`}>{BAND_LABEL[m.band]}</p>
              <div className="mt-2">{renderActions(m.sourceFinding)}</div>
            </div>
          );
        })}
      </div>
    </PanelCard>
  );
}
