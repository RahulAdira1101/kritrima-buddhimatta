// categorical — text descriptions, not numbers (imaging findings, "Positive/
// Negative", urine colour). Reuses the existing plain-language FindingCard
// rather than a new component — it already covers this shape — and carries
// the exact same "Show More" precautions/diet/risks/outlook detail the
// numeric findings get in the Detailed Analysis list, via renderToggle /
// renderExpanded, so nothing is lost by rendering this finding here instead
// of there.
import type { ShapeProps } from '../types';
import FindingCard from '../../findings/FindingCard';

export default function CategoricalPanel({ markers, renderActions, renderToggle, renderExpanded }: ShapeProps) {
  if (markers.length === 0) return null;
  return (
    <div className="space-y-4">
      {markers.map((m) => (
        <div key={m.id} className="rounded-xl shadow-[0_2px_10px_rgba(31,42,35,0.06)] border border-clinical-border bg-clinical-surface p-6">
          <div className="flex items-start justify-between gap-4">
            <FindingCard
              location={m.sourceFinding.parameter}
              plainHeadline={m.sourceFinding.plainHeadline || m.sourceFinding.parameter}
              plainExplanation={m.sourceFinding.explanation}
              band={m.band}
              technicalFinding={m.sourceFinding.value}
              technicalReference={m.sourceFinding.normalRange}
              actions={renderActions(m.sourceFinding)}
            />
            {renderToggle && (
              <div className="ml-4 flex-shrink-0">{renderToggle(m.sourceFinding)}</div>
            )}
          </div>
          {renderExpanded && renderExpanded(m.sourceFinding)}
        </div>
      ))}
    </div>
  );
}
