// range_scalar — the workhorse. One number against a reference interval,
// scaled so the healthy band sits in the middle ~55% of the track: a value
// far outside its range still renders visibly on-track instead of pinned to
// an edge. See UNIVERSAL-VIZ-SYSTEM_1787465850242.md §4.1.
import PanelCard from '../PanelCard';
import RangeGaugeBar from '../RangeGaugeBar';
import { BAND_CLASSES, BAND_LABEL } from '../bandStyles';
import type { ShapeProps } from '../types';

export default function RangeScalarPanel({ definition, markers, renderActions }: ShapeProps) {
  return (
    <PanelCard title={definition.title} subtitle={definition.subtitle}>
      <div className="space-y-5">
        {markers.map((m) => {
          const bandClasses = BAND_CLASSES[m.band];
          // Missing data never gets a default — a marker with no numeric value
          // (unparseable/categorical) is shown as text only, no fabricated bar.
          if (m.value == null) {
            return (
              <div key={m.id} className="pb-4 border-b border-clinical-ink/10 last:border-0 last:pb-0">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <span className="font-semibold text-clinical-ink text-sm">{m.label}</span>
                  <span className="text-sm text-clinical-muted">{m.rawValue}</span>
                </div>
                <div className="mt-2">{renderActions(m.sourceFinding)}</div>
              </div>
            );
          }

          return (
            <div key={m.id} className="pb-4 border-b border-clinical-ink/10 last:border-0 last:pb-0">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
                <span className="font-semibold text-clinical-ink text-sm">{m.label}</span>
                <span className={`text-sm font-bold px-2 py-0.5 rounded-full ${bandClasses.bg} ${bandClasses.text}`}>
                  {m.value}{m.unit ? ` ${m.unit}` : ''}
                </span>
              </div>
              <RangeGaugeBar
                label={m.label}
                value={m.value}
                unit={m.unit}
                rawRange={m.rawRange}
                refLow={m.refLow}
                refHigh={m.refHigh}
                band={m.band}
              />
              <p className={`mt-1.5 text-xs font-medium ${bandClasses.text}`}>{BAND_LABEL[m.band]}</p>
              <div className="mt-2">{renderActions(m.sourceFinding)}</div>
            </div>
          );
        })}
      </div>
    </PanelCard>
  );
}
