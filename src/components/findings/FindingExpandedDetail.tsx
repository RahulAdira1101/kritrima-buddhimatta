// The "Show More" detail block (precautions / diet / risks +
// visual graph) shared by every finding — numeric findings in the Detailed
// Analysis list and categorical findings rendered through the Universal
// Visualisation System's CategoricalPanel. Extracted so both call sites stay
// pixel-identical instead of drifting apart.
import { BarChart3, ChefHat } from 'lucide-react';
import type { Finding } from '../LandingPage';
import GraphVisualization from '../GraphVisualization';
import LockedSection from '../credits/LockedSection';

interface FindingExpandedDetailProps {
  finding: Finding;
  onOpenDietChart: () => void;
  u: (key: string, fallback: string) => string;
  /** Report id + unlock cost/handlers — omitted when the caller has no report
   * context (e.g. a demo/no-account preview) or the finding was never locked. */
  reportId?: string;
  unlockCost?: number;
  onUnlocked?: (updatedReport: any) => void;
  onNeedCredits?: () => void;
}

export default function FindingExpandedDetail({
  finding, onOpenDietChart, u, reportId, unlockCost = 0.5, onUnlocked, onNeedCredits,
}: FindingExpandedDetailProps) {
  const locked = !!finding.locked && !!reportId;
  return (
    <div className="mt-6 space-y-6 border-t-2 border-clinical-ink pt-6">
      <div>
        <h4 className="font-semibold text-clinical-ink mb-4 flex items-center gap-2">
          <span className="w-8 h-8 bg-clinical-primary/10 border border-clinical-ink rounded-full flex items-center justify-center text-clinical-primary text-sm">
            <BarChart3 className="w-4 h-4" />
          </span>
          {u('visualAnalysis', 'Visual Analysis')}
        </h4>
        <GraphVisualization finding={finding} />
      </div>

      <div>
        <h4 className="font-semibold text-clinical-ink mb-3 flex items-center gap-2">
          <span className="w-8 h-8 bg-clinical-primary/10 border border-clinical-ink rounded-full flex items-center justify-center text-clinical-primary text-sm">
            1
          </span>
          {u('precautions', 'Precautions to Take')}
        </h4>
        <ul className="space-y-2 ml-10">
          {(finding.precautions ?? []).map((precaution, idx) => (
            <li key={idx} className="flex items-start gap-2 text-clinical-ink">
              <span className="text-clinical-primary mt-1">•</span>
              <span>{precaution}</span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h4 className="font-semibold text-clinical-ink flex items-center gap-2">
            <span className="w-8 h-8 bg-clinical-normal/10 border border-clinical-ink rounded-full flex items-center justify-center text-clinical-normal-deep text-sm">
              2
            </span>
            {u('dietary', 'Dietary Recommendations')}
          </h4>
          <button
            data-testid="button-open-diet-chart"
            onClick={onOpenDietChart}
            className="flex items-center gap-1.5 text-xs font-semibold text-white bg-clinical-primary hover:bg-clinical-primary-deep border border-clinical-ink px-3 py-1.5 rounded-xl transition-colors shadow-sm"
          >
            <ChefHat className="w-3.5 h-3.5" />
            {u('fullDietChart', 'Full Diet Chart')}
          </button>
        </div>
        <LockedSection
          locked={locked}
          cost={unlockCost}
          reportId={reportId ?? ''}
          label="Diet plan is part of Premium Insights"
          onUnlocked={(r) => onUnlocked?.(r)}
          onNeedCredits={() => onNeedCredits?.()}
        >
          <ul className="space-y-2 ml-10">
            {(finding.diet ?? []).map((item, idx) => (
              <li key={idx} className="flex items-start gap-2 text-clinical-ink">
                <span className="text-clinical-normal-deep mt-1">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </LockedSection>
      </div>

      <div>
        <h4 className="font-semibold text-clinical-ink mb-3 flex items-center gap-2">
          <span className="w-8 h-8 bg-clinical-urgent/10 border border-clinical-ink rounded-full flex items-center justify-center text-clinical-urgent-deep text-sm">
            3
          </span>
          {u('risks', 'Potential Risks if Untreated')}
        </h4>
        <LockedSection
          locked={locked}
          cost={unlockCost}
          reportId={reportId ?? ''}
          label="Risk details are part of Premium Insights"
          onUnlocked={(r) => onUnlocked?.(r)}
          onNeedCredits={() => onNeedCredits?.()}
        >
          <ul className="space-y-2 ml-10">
            {(finding.risks ?? []).map((risk, idx) => (
              <li key={idx} className="flex items-start gap-2 text-clinical-ink">
                <span className="text-clinical-urgent-deep mt-1">•</span>
                <span>{risk}</span>
              </li>
            ))}
          </ul>
        </LockedSection>
      </div>
    </div>
  );
}
