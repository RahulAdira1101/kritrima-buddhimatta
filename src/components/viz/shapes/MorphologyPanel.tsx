// morphology — indices that literally describe physical appearance (MCV/MCH/RDW
// for red cells, platelet count/MPV/PDW for platelets), drawn as a small
// stylized cell diagram rather than a bar. See spec §1, §4.
import PanelCard from '../PanelCard';
import { BAND_CLASSES, BAND_HEX, BAND_LABEL } from '../bandStyles';
import type { Marker, ShapeProps } from '../types';

/** Maps a value's position within its reference band (0 = low edge, 1 = high
 * edge, can go outside [0,1] when out of range) onto a drawing parameter,
 * clamped to a sane visual range. Missing range data falls back to the
 * mid-point rather than guessing a direction. */
function normalized(m: Marker): number {
  if (m.value == null) return 0.5;
  if (m.refLow == null || m.refHigh == null) return 0.5;
  const span = m.refHigh - m.refLow || 1;
  return (m.value - m.refLow) / span;
}

function CellCluster({ sizeMarker, colorMarker, spreadMarker, cellType, primaryBand }: {
  sizeMarker?: Marker; colorMarker?: Marker; spreadMarker?: Marker; cellType: string; primaryBand: Marker['band'];
}) {
  const sizeNorm = sizeMarker ? Math.max(-0.6, Math.min(1.6, normalized(sizeMarker))) : 0.5;
  const baseRadius = cellType === 'platelet' ? 6 : 10;
  const radius = baseRadius * (0.7 + sizeNorm * 0.5);

  const colorNorm = colorMarker ? Math.max(0, Math.min(1, normalized(colorMarker))) : 0.5;
  const fillOpacity = cellType === 'erythrocyte' ? 0.35 + colorNorm * 0.55 : 0.6;

  const spreadNorm = spreadMarker ? Math.max(0, Math.min(1.5, normalized(spreadMarker))) : 0.3;
  const jitter = 6 + spreadNorm * 14; // wider RDW/PDW → more size variation across the drawn cells

  const cells = Array.from({ length: 7 }, (_, i) => {
    const variance = ((i % 3) - 1) * (jitter / 7);
    return { cx: 20 + i * 24, cy: 32 + ((i % 2) * 4), r: Math.max(2.5, radius + variance) };
  });

  return (
    <svg viewBox="0 0 180 64" className="w-full h-16" role="img" aria-label={`Diagram of your ${cellType === 'platelet' ? 'platelets' : 'red blood cells'}`}>
      {cells.map((c, i) => (
        <circle
          key={i}
          cx={c.cx}
          cy={c.cy}
          r={c.r}
          fill={BAND_HEX[primaryBand]}
          fillOpacity={fillOpacity}
          stroke={BAND_HEX[primaryBand]}
          strokeWidth={1}
        />
      ))}
    </svg>
  );
}

export default function MorphologyPanel({ definition, markers, renderActions }: ShapeProps) {
  const cellType = (definition.options?.cellType as string) || 'erythrocyte';
  const byKey = new Map(markers.map((m) => [m.key, m]));

  const primaryKey = (definition.options?.primaryMarker as string) || (cellType === 'erythrocyte' ? 'mcv' : 'platelet_count');
  const primary = byKey.get(primaryKey) ?? markers[0];
  if (!primary) return null;

  const sizeMarker = cellType === 'erythrocyte' ? byKey.get('mcv') : byKey.get('platelet_count');
  const colorMarker = cellType === 'erythrocyte' ? byKey.get('mch') : undefined;
  const spreadMarker = cellType === 'erythrocyte' ? byKey.get('rdw') : (byKey.get('pdw') ?? byKey.get('mpv'));

  return (
    <PanelCard title={definition.title} subtitle={definition.subtitle}>
      <CellCluster
        sizeMarker={sizeMarker}
        colorMarker={colorMarker}
        spreadMarker={spreadMarker}
        cellType={cellType}
        primaryBand={primary.band}
      />
      <div className="grid sm:grid-cols-3 gap-3 mt-4">
        {markers.map((m) => {
          const bandClasses = BAND_CLASSES[m.band];
          return (
            <div key={m.id} className={`p-3 rounded-xl border ${bandClasses.border} ${bandClasses.bg}`}>
              <p className="text-xs text-clinical-muted">{m.label}</p>
              <p className={`text-lg font-bold ${bandClasses.text}`}>
                {m.value != null ? `${m.value}${m.unit ? ` ${m.unit}` : ''}` : m.rawValue}
              </p>
              <p className={`text-[11px] font-medium ${bandClasses.text}`}>{BAND_LABEL[m.band]}</p>
              <div className="mt-1.5">{renderActions(m.sourceFinding)}</div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-clinical-muted mt-4 italic">
        A diagram illustrating what these indices describe — not an image of your actual cells.
      </p>
    </PanelCard>
  );
}
