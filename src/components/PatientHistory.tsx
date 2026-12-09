import { useState, useEffect } from 'react';
import { privacyFetch as fetch } from '../privacy/client';
import { createPortal } from 'react-dom';
import { Clock, FileText, X, History, Utensils, Loader2, Dna } from 'lucide-react';
import { AnalysisResults } from './LandingPage';
import { STATUS_LABEL } from '../utils/statusCopy';
import ReadAloudButton from './ReadAloudButton';
import CardSpeakerButton from './CardSpeakerButton';
import { buildNarrationScript } from '../narration/scriptBuilder';
import { useNarrationPlayer } from '../narration/useNarrationPlayer';
import { isNarrationSupported } from '../narration/support';

interface PatientHistoryProps {
  userEmail: string;
  /** Opens the Disease Simulation Framework against this specific report. */
  onSimulate?: (report: HistoryReport) => void;
}

type SimulationStatus = 'not_started' | 'in_progress' | 'complete';

interface HistoryReport {
  id: string;
  report_type: string;
  file_name: string;
  analysis_data: AnalysisResults;
  created_at: string;
  // Joined in by GET /api/reports — see server/routes.ts. Optional because
  // older cached responses (or other callers of the same type) may omit it.
  simulationStatus?: SimulationStatus;
  simulationCurrentStage?: number | null;
}

const SIMULATION_STAGE_LABELS: Record<number, string> = {
  1: 'Ontology Generation',
  2: 'Graph Construction',
  3: 'Simulation Engine',
  4: 'Report Generation',
  5: 'Interrogate AI',
};

const SIMULATION_BUTTON_LABEL: Record<SimulationStatus, string> = {
  not_started: 'Generate Simulation',
  in_progress: 'Resume Simulation',
  complete: 'View Simulation',
};

interface SavedDietChart {
  id: string;
  chart_data: Record<string, unknown>;
  created_at: string;
}

export default function PatientHistory({ userEmail, onSimulate }: PatientHistoryProps) {
  const [reports, setReports] = useState<HistoryReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedReport, setSelectedReport] = useState<HistoryReport | null>(null);
  const [dietChart, setDietChart] = useState<SavedDietChart | null>(null);
  const [dietChartLoading, setDietChartLoading] = useState(false);
  const [showDietPlan, setShowDietPlan] = useState(false);

  // Read-aloud narration for the report detail modal (additive) — segments
  // rebuild whenever a different report is opened; empty array when closed.
  const narrationSegments = selectedReport ? buildNarrationScript(selectedReport.analysis_data?.findings || []) : [];
  const narrationPlayer = useNarrationPlayer(narrationSegments, 'en');

  const closeReport = () => {
    narrationPlayer.stop();
    setSelectedReport(null);
  };

  useEffect(() => {
    const fetchReports = async () => {
      try {
        // Identity comes from the session server-side — an email query param
        // would be ignored anyway, so it's not sent (see explain-condition
        // graceful-degradation pass, Aug 2026).
        const res = await fetch(`/api/reports`);
        if (res.ok) setReports(await res.json());
      } catch {
      } finally {
        setLoading(false);
      }
    };
    if (userEmail) fetchReports();
  }, [userEmail]);

  const openReport = async (report: HistoryReport) => {
    setSelectedReport(report);
    setDietChart(null);
    setShowDietPlan(false);
    setDietChartLoading(true);
    try {
      const res = await fetch(`/api/diet-charts/${report.id}`);
      if (res.ok) {
        setDietChart(await res.json());
      }
    } catch {
      /* no chart saved */
    } finally {
      setDietChartLoading(false);
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
    } catch { return dateStr; }
  };

  const getCounts = (report: HistoryReport) => {
    const findings = report.analysis_data?.findings || [];
    return {
      normal: findings.filter(f => f.status === 'normal').length,
      warning: findings.filter(f => f.status === 'warning').length,
      critical: findings.filter(f => f.status === 'critical').length,
    };
  };

  return (
    <aside className="clinical-modal flex flex-col h-full bg-clinical-surface border-r border-clinical-border shadow-[2px_0_8px] shadow-clinical-ink/10">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-clinical-border">
        <div className="flex items-center gap-2">
          <History className="w-3.5 h-3.5 text-clinical-muted" />
          <h2 className="text-[11px] font-semibold tracking-wide uppercase text-clinical-muted">Patient History</h2>
        </div>
        {reports.length > 0 && (
          <span className="text-[10px] font-semibold text-clinical-normal-deep bg-clinical-normal/15 px-2 py-0.5 rounded-full">
            {reports.length}
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5">
        {loading && (
          <div className="flex items-center gap-2 text-clinical-muted p-2">
            <Clock className="w-4 h-4 animate-pulse" />
            <span className="text-xs">Loading...</span>
          </div>
        )}

        {!loading && reports.length === 0 && (
          <div className="text-center py-8 text-clinical-muted">
            <FileText className="w-7 h-7 mx-auto mb-2 opacity-40" />
            <p className="text-xs">No reports yet</p>
          </div>
        )}

        {reports.map((report, idx) => {
          const counts = getCounts(report);
          const isLatest = idx === 0;
          return (
            <button
              key={report.id}
              data-testid={`card-history-${report.id}`}
              onClick={() => openReport(report)}
              className={`w-full text-left rounded-r-lg border-l-[3px] px-3 py-2.5 transition-colors ${
                isLatest
                  ? 'bg-clinical-normal/10 border-clinical-primary'
                  : 'border-transparent hover:bg-clinical-bg'
              }`}
            >
              <div className="flex items-start justify-between gap-1 mb-1">
                <p className="text-[11.5px] font-semibold text-clinical-ink leading-tight line-clamp-2">
                  {report.report_type}
                </p>
              </div>
              <p className="text-[9.5px] text-clinical-muted mb-1.5 flex items-center gap-1">
                {formatDate(report.created_at)}{isLatest ? ' · latest' : ''}
              </p>
              <div className="flex items-center gap-2.5">
                {counts.critical > 0 && (
                  <span className="text-[9px] font-semibold text-clinical-urgent-deep">● {counts.critical}</span>
                )}
                {counts.warning > 0 && (
                  <span className="text-[9px] font-semibold text-clinical-discuss-deep">● {counts.warning}</span>
                )}
                {counts.normal > 0 && (
                  <span className="text-[9px] font-semibold text-clinical-normal-deep">● {counts.normal}</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {selectedReport && createPortal(
        <div className="clinical-modal clinical-modal-backdrop fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div className="clinical-modal-panel w-full max-w-xl max-h-[85vh] flex flex-col">
            <div className="modal-header flex items-center justify-between gap-3 p-5">
              <div>
                <h3 className="modal-title text-base">{selectedReport.report_type}</h3>
                <p className="modal-kicker mt-0.5">{formatDate(selectedReport.created_at)} · {selectedReport.file_name}</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {isNarrationSupported && narrationSegments.length > 0 && (
                  <ReadAloudButton player={narrationPlayer} segments={narrationSegments} />
                )}
                <button
                  onClick={closeReport}
                  className="modal-close p-2 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="overflow-y-auto flex-1 p-5">
              {(() => { const c = getCounts(selectedReport); return (
                <div className="grid grid-cols-3 gap-3 mb-5">
                  <div className="bg-clinical-normal/10 rounded-lg p-3 text-center border border-clinical-normal/30">
                    <p className="text-2xl font-bold text-clinical-normal-deep">{c.normal}</p>
                    <p className="text-xs text-clinical-normal-deep mt-0.5">Normal</p>
                  </div>
                  <div className="bg-clinical-discuss/10 rounded-lg p-3 text-center border border-clinical-discuss/30">
                    <p className="text-2xl font-bold text-clinical-discuss-deep">{c.warning}</p>
                    <p className="text-xs text-clinical-discuss-deep mt-0.5">Worth discussing</p>
                  </div>
                  <div className="bg-clinical-urgent/10 rounded-lg p-3 text-center border border-clinical-urgent/30">
                    <p className="text-2xl font-bold text-clinical-urgent-deep">{c.critical}</p>
                    <p className="text-xs text-clinical-urgent-deep mt-0.5">Care needed soon</p>
                  </div>
                </div>
              ); })()}

              {/* Disease Simulation entry point — status-aware so it's clear
                  before clicking whether this generates fresh, resumes, or
                  just opens the finished run. */}
              {onSimulate && (
                <button
                  data-testid={`button-simulate-${selectedReport.id}`}
                  onClick={() => {
                    const report = selectedReport;
                    closeReport();
                    onSimulate(report);
                  }}
                  className="mb-4 w-full flex items-center justify-center gap-2 rounded-lg bg-clinical-ink text-white text-sm font-semibold py-2.5 hover:opacity-90 transition-opacity"
                >
                  <Dna className="w-4 h-4" />
                  {SIMULATION_BUTTON_LABEL[selectedReport.simulationStatus ?? 'not_started']}
                  {selectedReport.simulationStatus === 'in_progress' && selectedReport.simulationCurrentStage != null && (
                    <span className="text-xs font-normal opacity-80">
                      — {SIMULATION_STAGE_LABELS[selectedReport.simulationCurrentStage] ?? `Stage ${selectedReport.simulationCurrentStage}`}
                    </span>
                  )}
                </button>
              )}

              {/* Diet Plan section */}
              <div className="mb-4">
                {dietChartLoading ? (
                  <div className="flex items-center gap-2 p-3 bg-clinical-bg rounded-xl text-clinical-muted text-xs">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Checking for saved diet plan…
                  </div>
                ) : dietChart ? (
                  <div className="p-3 bg-clinical-primary/5 border border-clinical-primary/20 rounded-xl">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Utensils className="w-4 h-4 text-clinical-primary flex-shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-clinical-primary-deep">Recovery Diet Plan Saved</p>
                          <p className="text-[10px] text-clinical-muted mt-0.5">Generated {formatDate(dietChart.created_at)}</p>
                        </div>
                      </div>
                      <button
                        data-testid="button-view-diet-plan"
                        onClick={() => setShowDietPlan(true)}
                        className="px-3 py-1.5 bg-clinical-primary hover:bg-clinical-primary-deep text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                      >
                        View Diet Plan
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2">
                {(selectedReport.analysis_data?.findings || []).map((finding, idx) => {
                  const segmentIndex = narrationSegments.findIndex(s => s.findingId === finding.id);
                  return (
                  <div key={idx} className={`p-3 rounded-lg border-l-4 ${
                    finding.status === 'critical' ? 'border-clinical-urgent bg-clinical-urgent/5' :
                    finding.status === 'warning' ? 'border-clinical-discuss bg-clinical-discuss/5' :
                    'border-clinical-normal bg-clinical-normal/5'
                  }`}>
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <p className="font-semibold text-clinical-ink text-sm flex-1">{finding.parameter}</p>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {isNarrationSupported && segmentIndex !== -1 && (
                          <CardSpeakerButton player={narrationPlayer} index={segmentIndex} />
                        )}
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${
                          finding.status === 'critical' ? 'bg-clinical-urgent/10 text-clinical-urgent-deep' :
                          finding.status === 'warning' ? 'bg-clinical-discuss/10 text-clinical-discuss-deep' :
                          'bg-clinical-normal/10 text-clinical-normal-deep'
                        }`}>{STATUS_LABEL[finding.status as 'normal' | 'warning' | 'critical']}</span>
                      </div>
                    </div>
                    <p className="text-xs text-clinical-muted">Value: <strong>{finding.value}</strong> · Expected: {finding.normalRange}</p>
                    {finding.explanation && <p className="text-xs text-clinical-muted mt-1 line-clamp-2">{finding.explanation}</p>}
                  </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Diet Plan viewer modal */}
      {showDietPlan && dietChart && createPortal(
        <DietPlanViewer
          chartData={dietChart.chart_data}
          onClose={() => setShowDietPlan(false)}
        />,
        document.body
      )}
    </aside>
  );
}

// ── Inline diet plan viewer ─────────────────────────────────────────────────

interface DietPlanViewerProps {
  chartData: Record<string, unknown>;
  onClose: () => void;
}

const MEAL_LABELS: Record<string, string> = {
  earlyMorning: '🌅 Early Morning',
  breakfast: '🍳 Breakfast',
  midMorning: '🍎 Mid-Morning Snack',
  lunch: '🥗 Lunch',
  eveningSnack: '☕ Evening Snack',
  dinner: '🌙 Dinner',
};

const TIMELINE_STEPS = [
  { key: 'week1', label: 'Week 1', icon: '🌱' },
  { key: 'weeks2to4', label: 'Weeks 2–4', icon: '📈' },
  { key: 'months2to3', label: 'Months 2–3', icon: '🔬' },
  { key: 'longTerm', label: '6+ Months', icon: '🏆' },
];

function DietPlanViewer({ chartData, onClose }: DietPlanViewerProps) {
  const chart = chartData as Record<string, any>;

  return (
    <div className="clinical-modal clinical-modal-backdrop fixed inset-0 z-[10000] flex items-center justify-center p-4">
      <div className="clinical-modal-panel w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="modal-header flex items-center justify-between p-5 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 border border-clinical-ink bg-clinical-monitor flex items-center justify-center">
              <Utensils className="w-4 h-4 text-clinical-ink" />
            </div>
            <div>
              <h3 className="modal-title text-base">Saved Recovery Diet Plan</h3>
              <p className="modal-kicker">{chart.duration || ''}</p>
            </div>
          </div>
          <button onClick={onClose} className="modal-close p-2 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-5 space-y-5">
          {/* Targeted conditions */}
          {Array.isArray(chart.targetedConditions) && chart.targetedConditions.length > 0 && (
            <div className="bg-clinical-discuss/10 border border-clinical-discuss/30 rounded-xl p-4">
              <p className="text-xs font-bold text-clinical-discuss-deep mb-2">Parameters This Plan Addresses</p>
              <div className="flex flex-wrap gap-2">
                {chart.targetedConditions.map((c: string, i: number) => (
                  <span key={i} className="text-xs bg-clinical-discuss/10 border border-clinical-discuss/30 text-clinical-discuss-deep px-3 py-1 rounded-full font-medium">{c}</span>
                ))}
              </div>
            </div>
          )}

          {/* Overview metrics */}
          <div className="bg-clinical-bg rounded-xl p-4 border border-clinical-border">
            <div className="grid grid-cols-3 gap-4 mb-3">
              <div className="text-center">
                <p className="text-xs text-clinical-muted mb-1">Daily Calories</p>
                <p className="font-bold text-clinical-ink text-sm">{chart.dailyCalories}</p>
              </div>
              <div className="text-center border-x border-clinical-border">
                <p className="text-xs text-clinical-muted mb-1">Plan Duration</p>
                <p className="font-bold text-clinical-ink text-sm">{chart.duration}</p>
              </div>
              <div className="text-center">
                <p className="text-xs text-clinical-muted mb-1">Daily Water</p>
                <p className="font-bold text-clinical-ink text-sm">{chart.waterIntake}</p>
              </div>
            </div>
            {chart.overview && <p className="text-sm text-clinical-muted leading-relaxed">{chart.overview}</p>}
          </div>

          {/* Meal plan */}
          {chart.meals && typeof chart.meals === 'object' && (
            <div>
              <h4 className="text-sm font-bold text-clinical-ink mb-3">🍽️ Daily Meal Plan</h4>
              <div className="space-y-2">
                {Object.entries(MEAL_LABELS).map(([key, label]) => {
                  const meal = (chart.meals as Record<string, any>)[key];
                  if (!meal) return null;
                  return (
                    <div key={key} className="rounded-xl border border-clinical-border bg-clinical-bg p-3">
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="text-sm font-semibold text-clinical-ink">{label}</span>
                        {meal.time && <span className="text-xs text-clinical-muted bg-clinical-surface px-2 py-0.5 rounded-full border border-clinical-border">{meal.time}</span>}
                      </div>
                      <ul className="space-y-1">
                        {(meal.foods || []).map((food: string, idx: number) => (
                          <li key={idx} className="text-xs text-clinical-muted flex items-start gap-1.5">
                            <span className="text-clinical-normal-deep flex-shrink-0">•</span>{food}
                          </li>
                        ))}
                      </ul>
                      {meal.notes && <p className="text-xs text-clinical-muted italic mt-1.5">💡 {meal.notes}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Recovery timeline */}
          {chart.recoveryTimeline && typeof chart.recoveryTimeline === 'object' && (
            <div>
              <h4 className="text-sm font-bold text-clinical-ink mb-3">📅 Recovery Timeline</h4>
              <div className="space-y-2">
                {TIMELINE_STEPS.map(step => {
                  const text = (chart.recoveryTimeline as Record<string, string>)[step.key];
                  if (!text) return null;
                  return (
                    <div key={step.key} className="p-3 bg-clinical-bg border border-clinical-border rounded-xl">
                      <p className="text-xs font-bold text-clinical-muted mb-1">{step.icon} {step.label}</p>
                      <p className="text-xs text-clinical-muted leading-relaxed">{text}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Avoid foods */}
          {Array.isArray(chart.avoidFoods) && chart.avoidFoods.length > 0 && (
            <div className="bg-clinical-urgent/10 border border-clinical-urgent/30 rounded-xl p-4">
              <h4 className="text-xs font-bold text-clinical-urgent-deep mb-2">⚠️ Foods to Strictly Avoid</h4>
              <ul className="space-y-1">
                {chart.avoidFoods.map((food: string, idx: number) => (
                  <li key={idx} className="text-xs text-clinical-urgent-deep flex items-start gap-2">
                    <span className="flex-shrink-0">✗</span>{food}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Supplements */}
          {Array.isArray(chart.supplements) && chart.supplements.length > 0 && (
            <div className="bg-brand-violet/10 border border-brand-violet/30 rounded-xl p-4">
              <h4 className="text-xs font-bold text-brand-violet mb-2">💊 Recommended Supplements</h4>
              <ul className="space-y-1">
                {chart.supplements.map((s: string, idx: number) => (
                  <li key={idx} className="text-xs text-brand-violet flex items-start gap-2">
                    <span className="flex-shrink-0">•</span>{s}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="bg-clinical-bg border border-clinical-border rounded-xl p-3">
            <p className="text-xs text-clinical-muted text-center">
              <strong>Disclaimer:</strong> This therapeutic diet chart is AI-generated and is for guidance only. Always consult your doctor or certified dietitian before making significant dietary changes.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
