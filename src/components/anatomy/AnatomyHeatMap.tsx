// anatomical — findings tied to a body location (MRI spine levels, organ-system
// rollups). Overlays band-coloured markers on one of two reference body
// diagrams, positioned by matching each finding's text against a small
// location dictionary. A finding whose location can't be matched is simply
// left off the diagram — it is never lost, since it's still shown as its own
// finding card wherever the categorical panel renders it.
import PanelCard from '../viz/PanelCard';
import { BAND_HEX, BAND_LABEL } from '../viz/bandStyles';
import type { Marker } from '../viz/types';

interface LocationPoint {
  keywords: RegExp;
  x: number; // percentage across the image
  y: number; // percentage down the image
  label: string;
}

const SKELETAL_POINTS: LocationPoint[] = [
  { keywords: /cervical|neck/i, x: 50, y: 14, label: 'Neck / cervical spine' },
  { keywords: /shoulder/i, x: 30, y: 20, label: 'Shoulder' },
  { keywords: /thoracic|dorsal\s*spine/i, x: 50, y: 27, label: 'Upper spine' },
  { keywords: /wrist/i, x: 85, y: 10, label: 'Wrist' },
  { keywords: /lumbar|l[1-5]\s*-?\s*l?[1-5]?|sacral|disc|vertebra/i, x: 50, y: 40, label: 'Lower spine' },
  { keywords: /hip|pelvi/i, x: 50, y: 48, label: 'Hip' },
  { keywords: /elbow/i, x: 16, y: 68, label: 'Elbow' },
  { keywords: /\bhand\b|finger/i, x: 88, y: 48, label: 'Hand' },
  { keywords: /\bknee\b/i, x: 45, y: 68, label: 'Knee' },
  { keywords: /ankle/i, x: 45, y: 90, label: 'Ankle' },
  { keywords: /\bfoot\b|feet/i, x: 15, y: 90, label: 'Foot' },
];

const ORGAN_POINTS: LocationPoint[] = [
  { keywords: /\bbrain\b|head|skull/i, x: 50, y: 6, label: 'Head' },
  { keywords: /\blung/i, x: 35, y: 28, label: 'Lung' },
  { keywords: /\bheart|cardiac/i, x: 50, y: 32, label: 'Heart' },
  { keywords: /\bliver|hepatic/i, x: 38, y: 44, label: 'Liver' },
  { keywords: /\bspleen/i, x: 62, y: 44, label: 'Spleen' },
  { keywords: /\bkidney|renal/i, x: 30, y: 50, label: 'Kidney' },
  { keywords: /\bpancreas/i, x: 55, y: 48, label: 'Pancreas' },
  { keywords: /\b(stomach|intestin|bowel|colon|gastric)\b/i, x: 50, y: 56, label: 'Abdomen' },
  { keywords: /\bmuscle/i, x: 20, y: 65, label: 'Muscle' },
];

function locate(points: LocationPoint[], text: string): LocationPoint | undefined {
  return points.find((p) => p.keywords.test(text));
}

interface AnatomyHeatMapProps {
  markers: Marker[];
}

export default function AnatomyHeatMap({ markers }: AnatomyHeatMapProps) {
  const skeletalHits = markers
    .map((m) => ({ marker: m, point: locate(SKELETAL_POINTS, m.sourceFinding.parameter + ' ' + m.sourceFinding.explanation) }))
    .filter((h): h is { marker: Marker; point: LocationPoint } => !!h.point);

  const organHits = markers
    .map((m) => ({ marker: m, point: locate(ORGAN_POINTS, m.sourceFinding.parameter + ' ' + m.sourceFinding.explanation) }))
    .filter((h): h is { marker: Marker; point: LocationPoint } => !!h.point);

  // Guardrail: never draw a diagram for locations we couldn't identify.
  if (skeletalHits.length === 0 && organHits.length === 0) return null;

  const useSkeletal = skeletalHits.length >= organHits.length;
  const hits = useSkeletal ? skeletalHits : organHits;
  const imageSrc = useSkeletal ? '/img/skeletal-joint-pain-scan.png' : '/img/anatomy-organs-systems.png';
  const imageAlt = useSkeletal
    ? 'Reference diagram of the skeleton with joints highlighted'
    : 'Reference diagram of internal organs and body systems';

  return (
    <PanelCard title="Where this shows up on the body" subtitle="Approximate location, based on the wording in your report">
      <div className="relative mx-auto max-w-xs">
        <img src={imageSrc} alt={imageAlt} className="w-full rounded-xl border border-clinical-ink" />
        {hits.map(({ marker, point }, i) => (
          <span
            key={marker.id + i}
            className="absolute w-5 h-5 rounded-full border-2 border-white shadow-lg -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
            style={{ left: `${point.x}%`, top: `${point.y}%`, backgroundColor: BAND_HEX[marker.band] }}
            title={`${point.label}: ${marker.sourceFinding.parameter} — ${BAND_LABEL[marker.band]}`}
          />
        ))}
      </div>
      <ul className="mt-4 space-y-1.5">
        {hits.map(({ marker, point }, i) => (
          <li key={marker.id + i} className="flex items-center gap-2 text-sm text-clinical-ink">
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: BAND_HEX[marker.band] }} />
            <span className="font-medium">{point.label}:</span>
            <span className="text-clinical-muted">{marker.sourceFinding.parameter}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-clinical-muted mt-4 italic">
        A reference diagram, not an image of your own body or scan.
      </p>
    </PanelCard>
  );
}
