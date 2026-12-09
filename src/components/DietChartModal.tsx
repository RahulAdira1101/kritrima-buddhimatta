import { useState } from 'react';
import { sensitiveSessionStorage as localStorage } from '../privacy/storage';
import { privacyFetch as fetch } from '../privacy/client';
import { createPortal } from 'react-dom';
import { X, Loader2, Utensils, Clock, AlertCircle, Pill, Star, ChefHat, Download, CheckCircle, FlaskConical, Timer, TrendingUp, Printer, Share2, Check, Mail } from 'lucide-react';
import { AnalysisResults } from './LandingPage';
import ReadAloudButton from './ReadAloudButton';
import { buildDietChartScript } from '../narration/dietChartScript';
import { useNarrationPlayer } from '../narration/useNarrationPlayer';
import { isNarrationSupported } from '../narration/support';
import { PRINT_COLOR, PRINT_FONT, PRINT_FONT_LINK } from '../lib/pdfBrand';
import { trackEvent } from '../lib/analytics';

interface DietChartModalProps {
  results: AnalysisResults;
  userEmail?: string;
  onClose: () => void;
  reportId?: string;
  /** A plan already generated earlier in this session (kept by the parent
   *  across modal open/close, since this component unmounts on close) —
   *  when present, skip both the "Generate" prompt and any AI call and show
   *  it immediately. */
  cachedChart?: DietChart | null;
  /** Called once a plan is available (freshly generated, or loaded from the
   *  server's saved copy) so the parent can cache it for next time. */
  onGenerated?: (chart: DietChart) => void;
}

interface FoodBenefit {
  food: string;
  targetedCondition: string;
  scienceBehind: string;
  timelineToEffect: string;
}

interface RecoveryTimeline {
  week1: string;
  weeks2to4: string;
  months2to3: string;
  longTerm: string;
}

interface MealSlot {
  time: string;
  foods: string[];
  notes?: string;
}

export interface DietChart {
  allNormal?: boolean;
  source?: 'ai_generated' | 'static_fallback';
  targetedConditions: string[];
  overview: string;
  duration: string;
  dailyCalories: string;
  waterIntake: string;
  meals: {
    earlyMorning?: MealSlot;
    breakfast?: MealSlot;
    midMorning?: MealSlot;
    lunch?: MealSlot;
    eveningSnack?: MealSlot;
    dinner?: MealSlot;
  };
  foodBenefits: FoodBenefit[];
  recoveryTimeline: RecoveryTimeline;
  avoidFoods: string[];
  supplements: string[];
  specialNotes: string[];
}

const MEAL_CONFIG: { key: keyof DietChart['meals']; label: string; icon: string; color: string }[] = [
  { key: 'earlyMorning', label: 'Early Morning', icon: '🌅', color: 'from-clinical-monitor/10 to-clinical-monitor/20 border-clinical-monitor/20' },
  { key: 'breakfast', label: 'Breakfast', icon: '🍳', color: 'from-clinical-primary/10 to-clinical-primary/20 border-clinical-primary/20' },
  { key: 'midMorning', label: 'Mid-Morning Snack', icon: '🍎', color: 'from-clinical-normal/10 to-clinical-normal/20 border-clinical-normal/20' },
  { key: 'lunch', label: 'Lunch', icon: '🥗', color: 'from-clinical-teal/10 to-clinical-normal/10 border-clinical-teal/20' },
  { key: 'eveningSnack', label: 'Evening Snack', icon: '☕', color: 'from-clinical-monitor/10 to-clinical-discuss/10 border-clinical-monitor/20' },
  { key: 'dinner', label: 'Dinner', icon: '🌙', color: 'from-brand-violet/10 to-brand-violet/20 border-brand-violet/20' },
];

const TIMELINE_STEPS = [
  { key: 'week1' as keyof RecoveryTimeline, label: 'Week 1', icon: '🌱', color: 'bg-clinical-normal/10 border-clinical-normal/20 text-clinical-normal-deep' },
  { key: 'weeks2to4' as keyof RecoveryTimeline, label: 'Weeks 2–4', icon: '📈', color: 'bg-clinical-teal/10 border-clinical-teal/20 text-clinical-teal-deep' },
  { key: 'months2to3' as keyof RecoveryTimeline, label: 'Months 2–3', icon: '🔬', color: 'bg-brand-violet/10 border-brand-violet/20 text-brand-violet' },
  { key: 'longTerm' as keyof RecoveryTimeline, label: '6+ Months', icon: '🏆', color: 'bg-clinical-monitor/10 border-clinical-monitor/20 text-clinical-monitor-deep' },
];

export default function DietChartModal({ results, userEmail, onClose, reportId, cachedChart, onGenerated }: DietChartModalProps) {
  const [dietChart, setDietChart] = useState<DietChart | null>(cachedChart ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timelineSaveFailed, setTimelineSaveFailed] = useState(false);
  const [generated, setGenerated] = useState(!!cachedChart);
  const [downloading, setDownloading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState(false);
  const [emailPromptOpen, setEmailPromptOpen] = useState(false);
  const resolvePatientEmail = () => {
    if (userEmail?.trim()) return userEmail.trim();
    try { return localStorage.getItem('kb_user_email')?.trim() || ''; } catch { return ''; }
  };
  const [emailAddress, setEmailAddress] = useState(() => {
    return resolvePatientEmail();
  });
  const [emailSending, setEmailSending] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  const abnormalCount = results.findings.filter(f => f.status === 'warning' || f.status === 'critical').length;

  // Read-aloud narration for the generated plan (additive) — empty until a
  // chart exists, rebuilt whenever a fresh plan is generated.
  const narrationSegments = dietChart && !dietChart.allNormal ? buildDietChartScript(dietChart) : [];
  const narrationPlayer = useNarrationPlayer(narrationSegments, 'en');
  const handleClose = () => { narrationPlayer.stop(); onClose(); };

  const generateDietChart = async () => {
    setLoading(true);
    setError(null);
    setTimelineSaveFailed(false);
    try {
      const res = await fetch('/api/diet-chart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          findings: results.findings,
          patientName: results.patientName,
          patientAge: results.patientAge,
          reportType: results.reportType,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to generate diet chart');
      }
      const data: DietChart = await res.json();
      setDietChart(data);
      setGenerated(true);
      onGenerated?.(data);
      const email = resolvePatientEmail();
      // Persist the recovery timeline so the Dashboard progress tracker can show personalised tips
      if (data.recoveryTimeline && !data.allNormal) {
        try {
          if (!email) throw new Error('No patient email available');
          const key = `kb_diet_recovery_timeline_${email}`;
          const timeline = JSON.stringify(data.recoveryTimeline);
          localStorage.setItem(key, timeline);
          // The privacy storage wrapper intentionally swallows browser errors.
          // Verify the write before telling the tracker to refresh.
          if (localStorage.getItem(key) !== timeline) throw new Error('Timeline was not saved');
          window.dispatchEvent(new CustomEvent('kb-recovery-timeline-updated', { detail: { email } }));
        } catch { setTimelineSaveFailed(true); }
      }
      // Save the diet chart to the database if we have a reportId
      if (reportId && !data.allNormal) {
        try {
          await fetch('/api/diet-charts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              reportId,
              chartData: data,
              patientName: results.patientName,
              patientEmail: email || undefined,
            }),
          });
        } catch { /* non-critical — chart still shown */ }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to generate diet chart. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const buildHtmlContent = (autoPrint = false) => {
    if (!dietChart || dietChart.allNormal) return '';
    const patientLabel = results.patientName || 'Patient';

    const mealRows = MEAL_CONFIG.map(({ key, label, icon }) => {
      const meal = dietChart.meals[key];
      if (!meal) return '';
      return `
        <div class="card" style="margin-bottom:14px;padding:14px 16px;border-radius:10px;background:${PRINT_COLOR.bg};border:1px solid ${PRINT_COLOR.border};">
          <div class="slot-head">${icon} ${label} <span class="slot-time">${meal.time}</span></div>
          ${meal.foods.map(f => `<div style="padding:2px 0;color:${PRINT_COLOR.ink};font-size:13px;">• ${f}</div>`).join('')}
          ${meal.notes ? `<div style="margin-top:6px;font-size:11px;color:${PRINT_COLOR.muted};font-style:italic;">💡 ${meal.notes}</div>` : ''}
        </div>`;
    }).join('');

    const conditionBadges = (dietChart.targetedConditions || []).map(c =>
      `<span style="display:inline-block;background:${PRINT_COLOR.urgentDeep};color:${PRINT_COLOR.surface};padding:3px 10px;border-radius:20px;font-size:12px;font-weight:600;margin:2px;">${c}</span>`
    ).join('');

    const foodBenefitRows = (dietChart.foodBenefits || []).map(fb => `
      <div class="card" style="margin-bottom:12px;padding:14px;border-radius:10px;background:${PRINT_COLOR.bg};border:1px solid ${PRINT_COLOR.border};border-left:4px solid ${PRINT_COLOR.primary};">
        <div class="card-head" style="color:${PRINT_COLOR.primaryDeep};font-size:14px;">🍃 ${fb.food}</div>
        <div style="font-size:12px;color:${PRINT_COLOR.muted};margin:2px 0 6px;">Addresses: <strong>${fb.targetedCondition}</strong></div>
        <div style="font-size:13px;color:${PRINT_COLOR.ink};line-height:1.6;">${fb.scienceBehind}</div>
        <div style="margin-top:6px;font-size:12px;color:${PRINT_COLOR.primaryDeep};font-weight:600;">⏱ Expected improvement: <span class="mono">${fb.timelineToEffect}</span></div>
      </div>`
    ).join('');

    const timelineRows = TIMELINE_STEPS.map(step => {
      const text = dietChart.recoveryTimeline?.[step.key] || '';
      if (!text) return '';
      return `
        <div class="card" style="margin-bottom:10px;padding:12px 14px;border-radius:10px;background:${PRINT_COLOR.bg};border-left:4px solid ${PRINT_COLOR.teal};">
          <div class="card-head" style="font-size:13px;color:${PRINT_COLOR.tealDeep};margin-bottom:4px;">${step.icon} ${step.label}</div>
          <div style="font-size:13px;color:${PRINT_COLOR.muted};line-height:1.6;">${text}</div>
        </div>`;
    }).join('');

    return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<title>Therapeutic Diet Chart – ${patientLabel}</title>
${PRINT_FONT_LINK}
<style>
/* Three faces, three jobs — the same split the app uses: a serif display
   voice for headings, Calibri for body copy, and the mono face for anything
   numeric (calories, water, timelines). Each stack names the brand face
   first and its metric-compatible open substitute second, and the substitutes
   are linked above, so a machine with none of the three still prints the same
   shapes and line breaks. */
body{font-family:${PRINT_FONT.body};margin:0;padding:32px;background:${PRINT_COLOR.surface};color:${PRINT_COLOR.ink};max-width:820px;margin:0 auto;}
h1,h2,.card-head,.slot-head{font-family:${PRINT_FONT.display};}
.mono,.metric-val,.slot-time,footer .doc-id{font-family:${PRINT_FONT.mono};}
h1{font-size:24px;font-weight:700;margin:0 0 4px;}
h2{font-size:16px;font-weight:700;margin:20px 0 10px;color:${PRINT_COLOR.ink};padding-bottom:6px;border-bottom:2px solid ${PRINT_COLOR.border};}
.eyebrow{font-family:${PRINT_FONT.mono};font-size:10px;letter-spacing:0.08em;text-transform:uppercase;}
.slot-head{font-weight:700;color:${PRINT_COLOR.ink};margin-bottom:6px;}
.slot-time{font-weight:400;color:${PRINT_COLOR.muted};font-size:12px;}
.card-head{font-weight:700;}
.grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:18px;}
/* Daily targets are numbers to follow, not a verdict on a result — cobalt,
   never Emerald: the four zone colours mean one clinical thing each. */
.metric{text-align:center;padding:14px;background:${PRINT_COLOR.bg};border-radius:10px;border:1px solid ${PRINT_COLOR.border};border-top:3px solid ${PRINT_COLOR.primary};}
.metric-val{font-size:14px;font-weight:700;color:${PRINT_COLOR.primaryDeep};line-height:1.4;}
.metric-lbl{font-size:11px;color:${PRINT_COLOR.muted};margin-top:3px;}
.avoid-list li{color:${PRINT_COLOR.urgentDeep};padding:2px 0;font-size:13px;}
footer{margin-top:28px;padding-top:14px;border-top:1px solid ${PRINT_COLOR.border};font-size:11px;color:${PRINT_COLOR.muted};text-align:center;}
@media print{body{padding:16px;}h2{page-break-after:avoid;}
  /* A diet chart is nearly always several pages, and a card split across the
     fold loses the tinted background that groups it — keep each one whole. */
  .card,.metric{break-inside:avoid;page-break-inside:avoid;}}
</style></head>
<body>
<div style="padding:20px 24px;background:${PRINT_COLOR.navy};border-radius:14px;margin-bottom:24px;border-bottom:4px solid ${PRINT_COLOR.primary};-webkit-print-color-adjust:exact;print-color-adjust:exact;">
  <div class="eyebrow" style="color:${PRINT_COLOR.slate};margin-bottom:6px;">Kritrima Buddhimattā — Targeted Therapeutic Diet Plan</div>
  <h1 style="color:${PRINT_COLOR.surface};margin-bottom:4px;">Recovery Diet Chart</h1>
  <div style="color:${PRINT_COLOR.border};font-size:13px;">For ${patientLabel} · ${results.reportType}</div>
</div>

<h2>⚠️ Parameters Requiring Dietary Intervention</h2>
<div style="margin-bottom:16px;">${conditionBadges}</div>

<p style="color:${PRINT_COLOR.muted};font-size:14px;line-height:1.75;margin-bottom:20px;">${dietChart.overview}</p>

<div class="grid">
  <div class="metric"><div class="metric-val">${dietChart.dailyCalories}</div><div class="metric-lbl">Daily Calories</div></div>
  <div class="metric"><div class="metric-val">${dietChart.duration}</div><div class="metric-lbl">Plan Duration</div></div>
  <div class="metric"><div class="metric-val">${dietChart.waterIntake}</div><div class="metric-lbl">Daily Water</div></div>
</div>

<h2>🍽️ Daily Meal Plan</h2>${mealRows}

${foodBenefitRows ? `<h2>🔬 Why These Foods Work</h2>${foodBenefitRows}` : ''}

${timelineRows ? `<h2>📅 Your Recovery Timeline</h2>${timelineRows}` : ''}

${(dietChart.avoidFoods || []).length ? `<h2 style="color:${PRINT_COLOR.urgentDeep};">⚠️ Foods to Strictly Avoid</h2><ul class="avoid-list">${dietChart.avoidFoods.map(f => `<li>${f}</li>`).join('')}</ul>` : ''}
${(dietChart.supplements || []).length ? `<h2 style="color:${PRINT_COLOR.violet};">💊 Recommended Supplements</h2><ul>${dietChart.supplements.map(s => `<li style="padding:2px 0;font-size:13px;">${s}</li>`).join('')}</ul>` : ''}
${(dietChart.specialNotes || []).length ? `<h2 style="color:${PRINT_COLOR.monitorDeep};">★ Important Notes</h2><ul>${dietChart.specialNotes.map(n => `<li style="padding:2px 0;font-size:13px;">${n}</li>`).join('')}</ul>` : ''}

<footer>Generated by Kritrima Buddhimattā · AI-Powered Medical Analysis · Made in India<br/>
<em>Disclaimer: This therapeutic diet chart is AI-generated and for guidance only. Consult your doctor or certified dietitian before making dietary changes.</em></footer>
${autoPrint ? '<script>window.onload=function(){window.print();}</script>' : ''}
</body></html>`;
  };

  const downloadDietChart = () => {
    if (!dietChart || dietChart.allNormal) return;
    trackEvent('diet_chart_downloaded');
    setDownloading(true);
    const patientLabel = results.patientName || 'Patient';
    const html = buildHtmlContent(true);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recovery-diet-chart-${patientLabel.replace(/\s+/g, '-').toLowerCase()}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setDownloading(false);
  };

  const printDietChart = () => {
    if (!dietChart || dietChart.allNormal) return;
    trackEvent('diet_chart_printed');
    setPrinting(true);
    const html = buildHtmlContent(true);
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(html);
      printWindow.document.close();
    }
    setPrinting(false);
  };

  const shareDietChart = async () => {
    if (!dietChart || dietChart.allNormal) return;
    trackEvent('diet_chart_shared');
    const patientLabel = results.patientName || 'Patient';
    const conditions = (dietChart.targetedConditions || []).join(', ');
    const mealSummary = MEAL_CONFIG.map(({ key, label }) => {
      const meal = dietChart.meals[key];
      if (!meal) return '';
      return `${label} (${meal.time}): ${meal.foods.slice(0, 3).join(', ')}`;
    }).filter(Boolean).join('\n');

    const shareText = `Recovery Diet Plan for ${patientLabel}
Report: ${results.reportType}
Targeted conditions: ${conditions}

Daily targets: ${dietChart.dailyCalories} cal · ${dietChart.waterIntake} water · Duration: ${dietChart.duration}

Meal Plan:
${mealSummary}

Generated by Kritrima Buddhimattā — AI-Powered Medical Analysis`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Recovery Diet Plan — ${patientLabel}`,
          text: shareText,
        });
      } catch {
      }
    } else {
      try {
        await navigator.clipboard.writeText(shareText);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        setShareError(true);
        setTimeout(() => setShareError(false), 2500);
      }
    }
  };

  const sendEmailDietChart = async () => {
    if (!dietChart || dietChart.allNormal || !reportId) return;
    if (emailSending) return;
    const trimmed = emailAddress.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError('Please enter a valid email address.');
      return;
    }
    setEmailSending(true);
    setEmailError(null);
    try {
      const res = await fetch('/api/diet-chart/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportId, email: trimmed }),
      });
      trackEvent('diet_chart_emailed');
      if (!res.ok) {
        const err = await res.json();
        if (err.code === 'EMAIL_SERVICE_UNAVAILABLE') {
          setEmailError('Email sending is not available right now — please download your plan instead.');
          return;
        }
        throw new Error(err.error || 'Failed to send email');
      }
      setEmailSent(true);
      setTimeout(() => {
        setEmailSent(false);
        setEmailPromptOpen(false);
      }, 3000);
    } catch (e) {
      setEmailError(e instanceof Error ? e.message : 'Failed to send email. Please try again.');
    } finally {
      setEmailSending(false);
    }
  };

  return createPortal(
    <div className="clinical-modal clinical-modal-backdrop fixed inset-0 z-[9999] flex items-center justify-center p-3">
      <div className="clinical-modal-panel w-full max-w-3xl max-h-[93vh] flex flex-col">

        {/* Header */}
        <div className="modal-header flex items-center justify-between p-5 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 border border-clinical-ink bg-clinical-monitor flex items-center justify-center">
              <ChefHat className="w-5 h-5 text-clinical-normal-deep" />
            </div>
            <div>
              <h2 className="modal-title text-lg">Targeted Recovery Diet Chart</h2>
              <p className="modal-kicker">
                {results.patientName || 'Patient'} · {results.reportType}
                {abnormalCount > 0 && <span className="ml-2 text-clinical-urgent-deep font-medium">{abnormalCount} parameter{abnormalCount > 1 ? 's' : ''} need attention</span>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {isNarrationSupported && narrationSegments.length > 0 && (
              <ReadAloudButton player={narrationPlayer} segments={narrationSegments} />
            )}
            <button onClick={handleClose} className="modal-close p-2 transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1 p-5">

          {/* Initial state */}
          {!generated && !loading && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              {abnormalCount === 0 ? (
                <>
                  <div className="w-20 h-20 bg-clinical-normal/10 rounded-full flex items-center justify-center mb-5">
                    <CheckCircle className="w-10 h-10 text-clinical-normal-deep" />
                  </div>
                  <h3 className="text-xl font-semibold text-clinical-ink mb-2">All Parameters Normal!</h3>
                  <p className="text-clinical-muted text-sm max-w-sm mb-2">
                    Great news — all your medical findings are within the healthy range. No targeted therapeutic diet is needed at this time.
                  </p>
                  <p className="text-xs text-clinical-muted mb-6">Continue maintaining a balanced, wholesome diet and stay hydrated.</p>
                  <div className="flex flex-wrap justify-center gap-2 mb-6">
                    {['Eat a balanced diet', 'Stay hydrated (2-3L water)', 'Exercise regularly', 'Sleep 7-8 hours'].map(tip => (
                      <span key={tip} className="text-xs bg-clinical-normal/10 border border-clinical-normal/20 text-clinical-normal-deep px-3 py-1.5 rounded-full">{tip}</span>
                    ))}
                  </div>
                  <button onClick={onClose} className="modal-primary px-6 py-2.5 text-sm transition-colors">
                    Close
                  </button>
                </>
              ) : (
                <>
                   <div className="w-20 h-20 bg-clinical-urgent/10 rounded-full flex items-center justify-center mb-5">
                     <Utensils className="w-10 h-10 text-clinical-urgent-deep" />
                  </div>
                   <h3 className="text-xl font-semibold text-clinical-ink mb-2">Therapeutic Diet Plan</h3>
                   <p className="text-clinical-muted text-sm max-w-sm mb-1">
                     <span className="text-clinical-urgent-deep font-semibold">{abnormalCount} parameter{abnormalCount > 1 ? 's are' : ' is'} outside the healthy range.</span> Our AI nutritionist will create a focused recovery diet addressing only these abnormal findings.
                  </p>
                   <p className="text-xs text-clinical-muted mb-2">Includes food science explanations — why each food helps, and when you'll see results.</p>
                  <div className="flex flex-wrap justify-center gap-2 mb-6 text-xs">
                    {['Food science explanations', 'Recovery timeline', 'Foods to avoid', 'Indian food options', 'Supplement guidance'].map(tag => (
                       <span key={tag} className="bg-clinical-urgent/10 border border-clinical-urgent/20 text-clinical-urgent-deep px-2.5 py-1 rounded-full">{tag}</span>
                    ))}
                  </div>
                  <button
                    data-testid="button-generate-diet"
                    onClick={generateDietChart}
                     className="px-8 py-3 rounded-xl font-semibold text-white bg-clinical-normal-deep hover:bg-clinical-teal-deep transition-colors flex items-center gap-2"
                  >
                    <ChefHat className="w-5 h-5" />
                    Generate Recovery Diet Plan
                  </button>
                </>
              )}
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="flex flex-col items-center justify-center py-20 text-center">
               <Loader2 className="w-10 h-10 text-clinical-primary animate-spin mb-4" />
               <p className="text-clinical-muted font-medium">Generating your targeted recovery diet plan...</p>
               <p className="text-clinical-muted text-sm mt-1">Analysing {abnormalCount} abnormal finding{abnormalCount > 1 ? 's' : ''} with our AI nutritionist</p>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="modal-danger flex items-center gap-3 p-4 mb-4">
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              <div>
                 <p className="text-clinical-urgent-deep text-sm font-medium">{error}</p>
                 <button onClick={generateDietChart} className="text-clinical-urgent-deep underline text-xs mt-1">Try again</button>
              </div>
            </div>
          )}

          {/* Diet Chart content */}
          {dietChart && !dietChart.allNormal && (
            <div className="space-y-6">

              {timelineSaveFailed && (
                <div role="status" className="bg-clinical-monitor/10 border border-clinical-monitor/20 rounded-xl p-3">
                  <p className="text-sm text-clinical-monitor-deep">
                    Your diet plan is ready, but we couldn't save its personalised tips to the Dashboard on this browser. You can still read or download the plan here.
                  </p>
                </div>
              )}

              {dietChart.source === 'static_fallback' && (
                 <div className="bg-clinical-monitor/10 border border-clinical-monitor/20 rounded-xl p-3 flex items-start gap-2">
                   <AlertCircle className="w-4 h-4 text-clinical-monitor-deep mt-0.5 flex-shrink-0" />
                   <p className="text-xs text-clinical-monitor-deep leading-relaxed">
                    We couldn't generate a plan tailored to your report right now, so this is a general dietary guide instead. Please try again shortly for a personalized plan.
                  </p>
                </div>
              )}

              {/* Targeted Conditions */}
              {(dietChart.targetedConditions || []).length > 0 && (
                 <div className="bg-clinical-urgent/10 border border-clinical-urgent/20 rounded-xl p-4">
                   <h3 className="text-sm font-bold text-clinical-urgent-deep mb-2 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" /> Parameters This Plan Addresses
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {dietChart.targetedConditions.map((c, i) => (
                       <span key={i} className="text-xs bg-clinical-urgent/10 border border-clinical-urgent/20 text-clinical-urgent-deep px-3 py-1 rounded-full font-medium">{c}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Overview & metrics */}
               <div className="bg-gradient-to-r from-clinical-bg to-clinical-surface rounded-xl p-4 border border-clinical-border">
                <div className="grid grid-cols-3 gap-4 mb-3">
                  <div className="text-center">
                     <p className="text-xs text-clinical-muted mb-1">Daily Calories</p>
                     <p className="font-bold font-mono text-clinical-ink text-sm leading-snug">{dietChart.dailyCalories}</p>
                  </div>
                   <div className="text-center border-x border-clinical-border">
                     <p className="text-xs text-clinical-muted mb-1">Plan Duration</p>
                     <p className="font-bold font-mono text-clinical-ink text-sm leading-snug">{dietChart.duration}</p>
                  </div>
                  <div className="text-center">
                     <p className="text-xs text-clinical-muted mb-1">Daily Water</p>
                     <p className="font-bold font-mono text-clinical-ink text-sm leading-snug">{dietChart.waterIntake}</p>
                  </div>
                </div>
                 <p className="text-sm text-clinical-muted leading-relaxed">{dietChart.overview}</p>
              </div>

              {/* Meal plan */}
              <div>
                 <h3 className="text-base font-bold text-clinical-ink mb-3 flex items-center gap-2">
                   <Clock className="w-4 h-4 text-clinical-primary" /> Daily Meal Plan
                </h3>
                <div className="space-y-3">
                  {MEAL_CONFIG.map(({ key, label, icon, color }) => {
                    const meal = dietChart.meals[key];
                    if (!meal) return null;
                    return (
                      <div key={key} className={`rounded-xl border bg-gradient-to-r ${color} p-4`}>
                        <div className="flex items-start gap-3">
                          <span className="text-xl flex-shrink-0">{icon}</span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-2">
                               <h4 className="font-semibold text-clinical-ink text-sm">{label}</h4>
                               <span className="text-xs text-clinical-muted bg-clinical-surface/70 px-2 py-0.5 rounded-full">{meal.time}</span>
                            </div>
                            <ul className="space-y-1">
                              {meal.foods.map((food, idx) => (
                                 <li key={idx} className="text-sm text-clinical-muted flex items-start gap-1.5">
                                   <span className="text-clinical-normal-deep mt-0.5 flex-shrink-0">•</span>
                                  {food}
                                </li>
                              ))}
                            </ul>
                            {meal.notes && (
                               <p className="text-xs text-clinical-muted mt-2 italic border-t border-clinical-surface/50 pt-1.5">💡 {meal.notes}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Food Benefits — Why These Foods Work */}
              {(dietChart.foodBenefits || []).length > 0 && (
                <div>
                   <h3 className="text-base font-bold text-clinical-ink mb-3 flex items-center gap-2">
                     <FlaskConical className="w-4 h-4 text-brand-violet" /> Why These Foods Work
                  </h3>
                  <div className="space-y-3">
                    {dietChart.foodBenefits.map((fb, idx) => (
                       <div key={idx} className="rounded-xl border border-brand-violet/20 bg-brand-violet/10 p-4">
                        <div className="flex items-start justify-between gap-3 mb-1.5">
                          <div>
                             <span className="font-semibold text-clinical-ink text-sm">🍃 {fb.food}</span>
                             <span className="ml-2 text-xs bg-brand-violet/10 border border-brand-violet/20 text-brand-violet px-2 py-0.5 rounded-full">{fb.targetedCondition}</span>
                          </div>
                           <div className="flex items-center gap-1 text-xs text-clinical-teal-deep bg-clinical-teal/10 border border-clinical-teal/20 px-2 py-1 rounded-full whitespace-nowrap">
                            <Timer className="w-3 h-3" />
                            {fb.timelineToEffect}
                          </div>
                        </div>
                         <p className="text-sm text-clinical-muted leading-relaxed">{fb.scienceBehind}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recovery Timeline */}
              {dietChart.recoveryTimeline && (
                <div>
                   <h3 className="text-base font-bold text-clinical-ink mb-3 flex items-center gap-2">
                     <TrendingUp className="w-4 h-4 text-clinical-normal-deep" /> Your Recovery Timeline
                  </h3>
                  <div className="relative">
                     <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-clinical-border" />
                    <div className="space-y-3">
                      {TIMELINE_STEPS.map((step) => {
                        const text = dietChart.recoveryTimeline[step.key];
                        if (!text) return null;
                        return (
                          <div key={step.key} className="flex items-start gap-4">
                            <div className={`w-10 h-10 rounded-full flex items-center justify-center text-lg flex-shrink-0 border z-10 ${step.color}`}>
                              {step.icon}
                            </div>
                            <div className={`flex-1 rounded-xl border p-3.5 ${step.color}`}>
                              <p className="text-xs font-bold uppercase tracking-wide mb-1 opacity-70">{step.label}</p>
                              <p className="text-sm leading-relaxed">{text}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Avoid Foods */}
              {(dietChart.avoidFoods || []).length > 0 && (
                 <div className="bg-clinical-urgent/10 border border-clinical-urgent/20 rounded-xl p-4">
                   <h3 className="text-sm font-bold text-clinical-urgent-deep mb-3 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" /> Foods to Strictly Avoid
                  </h3>
                  <ul className="space-y-1.5">
                    {dietChart.avoidFoods.map((food, idx) => (
                       <li key={idx} className="text-sm text-clinical-urgent-deep flex items-start gap-2">
                        <span className="mt-0.5 flex-shrink-0">✗</span>
                        {food}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Supplements */}
              {(dietChart.supplements || []).length > 0 && (
                 <div className="bg-brand-violet/10 border border-brand-violet/20 rounded-xl p-4">
                   <h3 className="text-sm font-bold text-brand-violet mb-3 flex items-center gap-2">
                    <Pill className="w-4 h-4" /> Recommended Supplements
                  </h3>
                  <ul className="space-y-1.5">
                    {dietChart.supplements.map((sup, idx) => (
                       <li key={idx} className="text-sm text-clinical-muted flex items-start gap-2">
                        <span className="mt-0.5 flex-shrink-0">💊</span>
                        {sup}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Special Notes */}
              {(dietChart.specialNotes || []).length > 0 && (
                 <div className="bg-clinical-monitor/10 border border-clinical-monitor/20 rounded-xl p-4">
                   <h3 className="text-sm font-bold text-clinical-monitor-deep mb-3 flex items-center gap-2">
                    <Star className="w-4 h-4" /> Important Notes
                  </h3>
                  <ul className="space-y-1.5">
                    {dietChart.specialNotes.map((note, idx) => (
                       <li key={idx} className="text-sm text-clinical-monitor-deep flex items-start gap-2">
                        <span className="mt-0.5 flex-shrink-0">★</span>
                        {note}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

               <div className="bg-clinical-bg border border-clinical-border rounded-xl p-3">
                 <p className="text-xs text-clinical-muted text-center">
                  <strong>Disclaimer:</strong> This therapeutic diet chart is AI-generated based on your abnormal medical findings and is for guidance only. Always consult your doctor or certified dietitian before making significant dietary changes.
                </p>
              </div>
            </div>
          )}

          {/* All Normal returned from server */}
          {dietChart?.allNormal && (
            <div className="flex flex-col items-center justify-center py-14 text-center">
               <div className="w-20 h-20 bg-clinical-normal/10 rounded-full flex items-center justify-center mb-5">
                 <CheckCircle className="w-10 h-10 text-clinical-normal-deep" />
              </div>
               <h3 className="text-xl font-semibold text-clinical-ink mb-2">All Parameters are Normal!</h3>
               <p className="text-clinical-muted text-sm max-w-sm mb-6">No therapeutic dietary intervention is needed. Continue with a balanced, wholesome diet and stay hydrated.</p>
               <button onClick={onClose} className="px-6 py-2.5 bg-clinical-normal-deep hover:bg-clinical-teal-deep text-white rounded-xl font-semibold transition-colors text-sm">Close</button>
            </div>
          )}
        </div>

        {/* Footer actions */}
        {dietChart && !dietChart.allNormal && (
           <div className="border-t border-clinical-border flex-shrink-0">
            {/* Email prompt */}
            {emailPromptOpen && (
               <div className="px-4 pt-3 pb-2 bg-clinical-primary/10 border-b border-clinical-primary/20">
                 <p className="text-xs font-semibold text-clinical-primary-deep mb-2 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5" /> Send diet plan to email
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    value={emailAddress}
                    onChange={e => { setEmailAddress(e.target.value); setEmailError(null); }}
                    placeholder="patient@example.com"
                     className="flex-1 text-sm border border-clinical-border-strong rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-clinical-primary bg-clinical-surface"
                  />
                  <button
                    data-testid="button-send-email-confirm"
                    onClick={sendEmailDietChart}
                    disabled={emailSending || emailSent}
                     className="flex items-center gap-1.5 px-4 py-2 bg-clinical-primary-deep hover:bg-clinical-primary text-white rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {emailSent ? <><Check className="w-3.5 h-3.5" /> Sent!</> : emailSending ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Sending…</> : 'Send'}
                  </button>
                  <button
                    onClick={() => { setEmailPromptOpen(false); setEmailError(null); }}
                     className="p-2 text-clinical-muted hover:text-clinical-muted rounded-lg transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                 {emailError && <p className="text-xs text-clinical-urgent-deep mt-1.5">{emailError}</p>}
                 {emailSent && <p className="text-xs text-clinical-normal-deep mt-1.5">✓ Diet plan sent successfully! Check your inbox.</p>}
              </div>
            )}
            <div className="p-4 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  data-testid="button-download-diet-chart"
                  onClick={downloadDietChart}
                  disabled={downloading}
                   className="flex items-center gap-2 px-4 py-2.5 bg-clinical-primary-deep hover:bg-clinical-primary text-white rounded-xl font-semibold text-sm transition-colors disabled:opacity-60 shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  {downloading ? 'Preparing…' : 'Download'}
                </button>
                <button
                  data-testid="button-print-diet-chart"
                  onClick={printDietChart}
                  disabled={printing}
                   className="flex items-center gap-2 px-4 py-2.5 bg-clinical-ink hover:bg-brand-indigo text-white rounded-xl font-semibold text-sm transition-colors disabled:opacity-60 shadow-sm"
                >
                  <Printer className="w-4 h-4" />
                  {printing ? 'Opening…' : 'Print'}
                </button>
                <button
                  data-testid="button-share-diet-chart"
                  onClick={shareDietChart}
                   className={`flex items-center gap-2 px-4 py-2.5 border rounded-xl font-semibold text-sm transition-colors shadow-sm ${shareError ? 'border-clinical-urgent text-clinical-urgent-deep bg-clinical-urgent/10' : 'border-clinical-border-strong hover:bg-clinical-bg text-clinical-muted'}`}
                >
                   {copied ? <Check className="w-4 h-4 text-clinical-normal-deep" /> : <Share2 className="w-4 h-4" />}
                  {copied ? 'Copied!' : shareError ? 'Copy failed' : 'Share'}
                </button>
                {reportId && (
                  <button
                    data-testid="button-email-diet-chart"
                    onClick={() => { setEmailPromptOpen(p => !p); setEmailError(null); setEmailSent(false); }}
                     className={`flex items-center gap-2 px-4 py-2.5 border rounded-xl font-semibold text-sm transition-colors shadow-sm ${emailPromptOpen ? 'border-clinical-primary bg-clinical-primary/10 text-clinical-primary-deep' : 'border-clinical-border-strong hover:bg-clinical-bg text-clinical-muted'}`}
                  >
                    <Mail className="w-4 h-4" />
                    Send to Email
                  </button>
                )}
              </div>
              <button
                onClick={handleClose}
                 className="px-5 py-2.5 border border-clinical-border hover:bg-clinical-bg text-clinical-muted rounded-xl font-medium text-sm transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
