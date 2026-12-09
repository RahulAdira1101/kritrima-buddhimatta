// Universal Visualisation System — the dispatcher. Claims markers into
// registered panels by data shape, then falls anything unclaimed through the
// chain in UNIVERSAL-VIZ-SYSTEM_1787465850242.md §5 so nothing is ever
// silently dropped. Presentation only — every band comes from the severity
// engine via deriveMarkers(); this file never computes one.
import type { ComponentType } from 'react';
import type { Finding } from '../LandingPage';
import { PANEL_REGISTRY } from './registry';
import { deriveMarkers } from './deriveMarkers';
import type { DataShape, Marker, PanelDefinition, ShapeProps } from './types';
import RangeScalarPanel from './shapes/RangeScalarPanel';
import RatioPairPanel from './shapes/RatioPairPanel';
import CompositionPanel from './shapes/CompositionPanel';
import DensityCountPanel from './shapes/DensityCountPanel';
import MorphologyPanel from './shapes/MorphologyPanel';
import CategoricalPanel from './shapes/CategoricalPanel';
import AnatomyHeatMap from '../anatomy/AnatomyHeatMap';
import PanelCard from './PanelCard';

const SHAPE_RENDERERS: Record<Exclude<DataShape, 'anatomical'>, ComponentType<ShapeProps>> = {
  morphology: MorphologyPanel,
  range_scalar: RangeScalarPanel,
  composition: CompositionPanel,
  ratio_pair: RatioPairPanel,
  categorical: CategoricalPanel,
  density_count: DensityCountPanel,
};

/** A marker "has a value" for claiming purposes if it parsed to either a
 * number or is a genuinely descriptive (categorical) finding — the two cases
 * the imaging panel and the fallback chain both need to distinguish. */
function isCategorical(m: Marker): boolean {
  return m.value == null;
}

interface OtherResultsProps {
  markers: Marker[];
  renderActions: (finding: Finding) => React.ReactNode;
}

function OtherResults({ markers, renderActions }: OtherResultsProps) {
  const numeric = markers.filter((m) => m.value != null && m.refHigh != null);
  const unreadable = markers.filter((m) => m.value != null && m.refHigh == null);

  if (numeric.length === 0 && unreadable.length === 0) return null;

  const otherDefinition: PanelDefinition = { key: 'other', title: 'Other results', shape: 'range_scalar', markers: [] };

  return (
    <>
      {numeric.length > 0 && (
        <RangeScalarPanel definition={otherDefinition} markers={numeric} renderActions={renderActions} />
      )}
      {unreadable.length > 0 && (
        <PanelCard title="We couldn't read these" tone="muted">
          <p className="text-sm text-clinical-muted mb-3">
            These lines were in your report but we couldn't interpret them well enough to chart. Your doctor can.
          </p>
          <ul className="space-y-1.5">
            {unreadable.map((m) => (
              <li key={m.id} className="text-sm">
                <code className="font-mono text-xs bg-clinical-bg px-2 py-1 rounded border border-clinical-ink/20">
                  {m.label}: {m.rawValue} (ref {m.rawRange || 'n/a'})
                </code>
              </li>
            ))}
          </ul>
        </PanelCard>
      )}
    </>
  );
}

interface ReportVisualisationsProps {
  findings: Finding[];
  renderActions: (finding: Finding) => React.ReactNode;
  renderToggle: (finding: Finding) => React.ReactNode;
  renderExpanded: (finding: Finding) => React.ReactNode;
}

export function ReportVisualisations({ findings, renderActions, renderToggle, renderExpanded }: ReportVisualisationsProps) {
  const markers = deriveMarkers(findings);
  const byKey = new Map<string, Marker>();
  // A registry key can legitimately match more than one finding on a report
  // (rare) — first one wins, the rest still fall through to "Other results"
  // rather than being silently merged away.
  for (const m of markers) if (!byKey.has(m.key)) byKey.set(m.key, m);

  const claimed = new Set<string>();
  const panels = PANEL_REGISTRY.map((def) => {
    // Only a numerically-parsed marker can actually be drawn by any of these
    // shapes (a bar, a split, a dot field, a cell cluster all need a number
    // to size themselves from). A marker whose value didn't parse — even one
    // the registry recognises by name — must NOT be claimed here: claiming it
    // and then having the shape quietly render nothing/null for it would
    // drop the finding from the page entirely, since it wouldn't reach the
    // categorical fallback either. Leaving it unclaimed sends it to the
    // categorical rung instead, where it always gets a full card.
    const present = def.markers
      .map((m) => byKey.get(m.key))
      .filter((m): m is Marker => !!m && m.value != null);
    const missingRequired = def.markers.filter((m) => m.required && byKey.get(m.key)?.value == null);
    return { def, present, missingRequired };
    // a panel renders only if it has at least one usable marker AND every required one
  }).filter((p) => p.present.length > 0 && p.missingRequired.length === 0);

  for (const p of panels) for (const m of p.present) claimed.add(m.id);

  // Descriptive/imaging findings not claimed by a numbered panel — the
  // categorical shape's own fallback rung (spec §5). Each gets its full
  // plain-language finding card (with the same precautions/diet/risks/outlook
  // detail numeric findings get) right here, plus a body-location diagram
  // for the subset whose wording names a recognisable location.
  const categoricalMarkers = markers.filter((m) => isCategorical(m) && !claimed.has(m.id));
  for (const m of categoricalMarkers) claimed.add(m.id);

  const unclaimed = markers.filter((m) => !claimed.has(m.id));

  const categoricalDefinition: PanelDefinition = {
    key: 'categorical_fallback', title: 'Other findings', shape: 'categorical', markers: [],
  };

  return (
    <div className="space-y-6">
      {panels.map(({ def, present }) => {
        const Renderer = SHAPE_RENDERERS[def.shape as Exclude<DataShape, 'anatomical'>];
        return <Renderer key={def.key} definition={def} markers={present} renderActions={renderActions} />;
      })}

      {categoricalMarkers.length > 0 && (
        <>
          <CategoricalPanel
            definition={categoricalDefinition}
            markers={categoricalMarkers}
            renderActions={renderActions}
            renderToggle={renderToggle}
            renderExpanded={renderExpanded}
          />
          <AnatomyHeatMap markers={categoricalMarkers} />
        </>
      )}

      <OtherResults markers={unclaimed} renderActions={renderActions} />

      {panels.length === 0 && categoricalMarkers.length === 0 && unclaimed.length === 0 && (
        <p className="text-sm text-clinical-muted text-center py-4">No results to visualise yet.</p>
      )}
    </div>
  );
}
