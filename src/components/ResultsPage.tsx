import '../styles/clinical-font.css';
import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { AlertTriangle, CheckCircle, AlertCircle, Building2, User, Sparkles, Loader2, BarChart3, Calendar, FileText, UserCheck, TrendingUp, HelpCircle, X, ChefHat, Globe, ChevronDown, ArrowUp, ArrowDown, Minus, GitCompare } from 'lucide-react';
import TopBanner from './TopBanner';
import { AnalysisResults, Finding } from './LandingPage';
import { trackEvent } from '../lib/analytics';
import DoctorRecommendations from './DoctorRecommendations';
import PatientHistory from './PatientHistory';
import GraphVisualization from './GraphVisualization';
import Badge from './Badge';
import RangeGaugeBar from './viz/RangeGaugeBar';
import { deriveMarker } from './viz/deriveMarkers';
import FindingCard, { bandFromFinding } from './findings/FindingCard';
import { ReportVisualisations } from './viz/PanelRenderer';
import FindingExpandedDetail from './findings/FindingExpandedDetail';
import Footer from './Footer';
import SummaryBanner from './SummaryBanner';
import SafetyCheckNote from './SafetyCheckNote';
import { SeverityTag } from '../services/reportService';
import { useCredits } from '../hooks/useCredits';
import CreditBalanceBadge from './credits/CreditBalanceBadge';
import LockedSection from './credits/LockedSection';
import { CREDITS_ENABLED } from '../lib/featureFlags';
import type { ExplainerData } from './ConditionExplainerModal';
import type { DietChart } from './DietChartModal';

// These are all conditionally-mounted modals/overlays (upload flow, disease
// simulation, diet chart, condition explainer, buy-credits) — none of them
// are needed for the initial results view, so they're code-split out of the
// main ResultsPage bundle instead of adding their parse/eval cost (and, for
// DiseaseSimulationFramework especially, several thousand lines) to every
// report load. Each is only fetched the first time its `show*` state flips
// true.
const UploadNewReportModal = lazy(() => import('./UploadNewReportModal'));
const DiseaseSimulationFramework = lazy(() => import('./DiseaseSimulationFramework'));
const DietChartModal = lazy(() => import('./DietChartModal'));
const ConditionExplainerModal = lazy(() => import('./ConditionExplainerModal'));
const BuyCreditsModal = lazy(() => import('./credits/BuyCreditsModal'));
import ReadAloudButton from './ReadAloudButton';
import { buildNarrationScript } from '../narration/scriptBuilder';
import { buildVisualOverviewScript } from '../narration/visualOverviewScript';
import AskReportMic, { type AskReportMicHandle } from './AskReportMic';
import { resolveLanguage } from '../narration/languageCodes';
import { useNarrationPlayer } from '../narration/useNarrationPlayer';
import { isNarrationSupported } from '../narration/support';
import { useReportTranslation, type TranslatedUI } from '../hooks/useReportTranslation';

// A finding is "categorical" (descriptive text, e.g. an imaging finding like
// "Diffuse disc bulge indenting anterior thecal sac...") rather than a lab
// value on a numeric scale when it can't be parsed into a value + range pair
// — the same condition deriveMarkers.ts's `isNumericShaped` checks before
// handing a finding to the shared RangeGaugeBar. Duplicated here (rather
// than importing) so this file's branch and deriveMarkers' branch can't
// drift out of sync silently — see attached_assets/FINDING-CARD-PLAIN-LANGUAGE.md.
function isCategoricalFinding(value: string, normalRange: string): boolean {
  const hasNumericValue = /([\d.]+)\s*([a-zA-Z/%]*)/.test(value);
  const hasNumericRange = /([\d.]+)\s*-\s*([\d.]+)/.test(normalRange)
    || /[<>]\s*([\d.]+)/.test(normalRange);
  return !hasNumericValue || !hasNumericRange;
}

const INDIAN_LANGUAGES = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు' },
  { code: 'mr', label: 'Marathi', native: 'मराठी' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം' },
  { code: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  { code: 'or', label: 'Odia', native: 'ଓଡ଼ିଆ' },
  { code: 'ur', label: 'Urdu', native: 'اردو' },
  { code: 'as', label: 'Assamese', native: 'অসমীয়া' },
];

const INDIA_WISDOM_FACTS = [
  {
    emoji: '🏺',
    title: 'Earthen Pots (Mitti ka Matka)',
    fact: 'Ancient Indians cooked and stored water in clay pots. The alkaline nature of clay neutralises acidity in food and water, aids digestion, and slowly releases trace minerals like calcium, magnesium, and iron into every meal.',
  },
  {
    emoji: '🍳',
    title: 'Iron Kadai',
    fact: 'Every Indian kitchen had an iron kadai (wok). As food cooked, tiny amounts of iron naturally leached into the dish — silently supplementing the family\'s iron intake. This was the original remedy for anaemia, centuries before iron tablets.',
  },
  {
    emoji: '🥛',
    title: 'Copper Vessels for Water (Tamra Jal)',
    fact: 'Storing water overnight in a copper vessel is called "Tamra Jal" in Ayurveda. Copper ions kill bacteria and viruses, balance all three doshas, and add trace copper essential for red blood cell formation — nature\'s water purifier.',
  },
  {
    emoji: '🍽️',
    title: 'Kansa (Bronze) Thali',
    fact: 'Ancient Indians ate on Kansa (bronze/bell-metal) plates. Kansa is antimicrobial, increases haemoglobin, and balances the body\'s pH. Research now confirms that eating from these plates reduced pathogenic bacteria in food by up to 97%.',
  },
  {
    emoji: '🌿',
    title: 'Banana Leaf Dining',
    fact: 'Serving food on banana leaves was science, not ritual. When warm food contacts a banana leaf, it absorbs polyphenols, antioxidants, and antimicrobial compounds from the leaf — making every meal naturally enriched.',
  },
  {
    emoji: '🔶',
    title: 'Turmeric + Black Pepper',
    fact: 'Haldi (turmeric) has been used medicinally in India for 4,000 years. Ancient cooks always paired it with black pepper. Modern science revealed why: piperine in pepper increases curcumin absorption by 2,000%, unlocking turmeric\'s full healing power.',
  },
  {
    emoji: '🌱',
    title: 'Tulsi in Every Home',
    fact: 'Tulsi (holy basil) was planted at every home\'s entrance — partly devotional, mostly medicinal. It is a proven adaptogen that lowers cortisol, fights respiratory infections, and was India\'s original immunity booster long before supplements existed.',
  },
  {
    emoji: '🪨',
    title: 'Sil-Batta (Stone Grinder)',
    fact: 'Grinding spices on a granite sil-batta (stone mortar) preserves the essential oils and phytonutrients that are destroyed by the heat of electric blenders. It also adds micro-traces of silicon from the stone — a mineral that strengthens bones and hair.',
  },
  {
    emoji: '☀️',
    title: 'Ritucharya — Seasonal Eating',
    fact: 'Ayurveda prescribed "Ritucharya" — a different diet for each of the six Indian seasons. Eat cooling foods in summer, warming in winter, light foods during monsoon. This wasn\'t superstition — it aligned with how our gut microbiome naturally shifts through the year.',
  },
  {
    emoji: '🫚',
    title: 'Sesame Oil (Til Tel)',
    fact: 'South Indian cooking has used sesame oil for millennia. It contains sesamin and sesamolin — unique lignans that lower LDL cholesterol and prevent arterial plaque. It has a near-perfect natural balance of omega-3 and omega-6 fatty acids.',
  },
  {
    emoji: '🥛',
    title: 'Haldi Doodh (Golden Milk)',
    fact: 'Turmeric milk before bed was given to Indian children for centuries. Curcumin crosses the blood-brain barrier, reducing neuroinflammation and improving memory. Today, Western countries market it as "Golden Latte" — India was drinking it 3,000 years ago.',
  },
  {
    emoji: '🍃',
    title: 'Neem Datun (Teeth Cleaning)',
    fact: 'Long before toothpaste, Indians chewed neem twigs (datun). Neem contains nimbin, nimbidin and gedunin — powerful antimicrobials that kill oral bacteria. Modern dental research confirms neem extracts are as effective as chlorhexidine mouthwash.',
  },
  {
    emoji: '🌾',
    title: 'Fermented Foods (Idli, Dosa, Kanji)',
    fact: 'South Indian breakfast staples — idli, dosa, kanji — are fermented overnight before cooking. Fermentation produces natural probiotics and multiplies vitamin B12 content by 100x. These weren\'t just breakfast foods; they were a daily gut health prescription.',
  },
  {
    emoji: '🫙',
    title: 'Ghee — Liquid Gold',
    fact: 'Ghee (clarified butter) has been used in Indian cooking and Ayurveda for 5,000 years. It contains conjugated linoleic acid (CLA) that fights inflammation, butyrate that heals the gut lining, and fat-soluble vitamins A, D, E, K. Our ancestors called it "liquid gold" for good reason.',
  },
  {
    emoji: '🤲',
    title: 'Eating with Hands',
    fact: 'Ancient Indian tradition of eating with hands was medically intentional. The nerve endings in the fingertips send signals to the stomach to release digestive enzymes before food even enters the mouth. Ayurveda called this "stimulating the digestive fire" — modern neuroscience calls it the gut-brain axis.',
  },
  {
    emoji: '🌙',
    title: 'Intermittent Fasting (Upvas)',
    fact: 'Indians fasted regularly — on Ekadashi, Mondays, Navratri — long before "intermittent fasting" became a global health trend. Periodic fasting triggers autophagy (cellular self-cleaning), reduces inflammation, and resets gut bacteria — effects confirmed by Nobel Prize-winning research in 2016.',
  },
  {
    emoji: '🫘',
    title: 'Methi (Fenugreek) for Blood Sugar',
    fact: 'Ancient Ayurvedic texts prescribed methi seeds for "Prameha" (diabetes-like conditions). They contain galactomannan, a soluble fibre that slows glucose absorption in the gut. Modern clinical trials confirm methi seeds reduce fasting blood sugar by up to 25%.',
  },
  {
    emoji: '🏺',
    title: 'Brass Tumblers for Milk',
    fact: 'Traditional Indian homes stored milk in brass containers. Brass releases zinc and copper ions that inhibit bacterial growth — keeping milk fresh without refrigeration. These trace minerals also support immunity, thyroid health, and wound healing.',
  },
  {
    emoji: '🌶️',
    title: 'Kadha — Herbal Decoction',
    fact: 'Before antibiotics, every Indian home made kadha: ginger, tulsi, black pepper, cinnamon, clove boiled together. This combination is scientifically proven to inhibit rhinovirus (common cold), influenza, and boost innate immunity. India\'s original antiviral medicine.',
  },
  {
    emoji: '🌻',
    title: 'Mustard Oil (Sarson ka Tel)',
    fact: 'North Indians have used mustard oil for 5,000 years. It has the most heart-healthy fatty acid profile of any cooking oil — rich in ALA (omega-3), monounsaturated fats, and glucosinolates. Studies show mustard-oil-using populations have 70% lower rates of heart disease.',
  },
  {
    emoji: '🟡',
    title: 'Til-Gur (Sesame-Jaggery) in Winter',
    fact: 'Makar Sankranti\'s til-gur (sesame-jaggery sweets) wasn\'t just a festival food. Sesame seeds are thermogenic (heat-producing) and jaggery cleanses the liver. Together they were prescribed every winter to boost immunity, iron stores, and keep the body warm.',
  },
  {
    emoji: '🍋',
    title: 'Amla — 20× More Vitamin C than Orange',
    fact: 'One fresh amla (Indian gooseberry) contains more Vitamin C than 20 oranges — and unlike synthetic supplements, amla\'s Vitamin C is bound with tannins that prevent oxidation. Ayurveda used amla to treat liver disease, anaemia, hair loss, and cognitive decline.',
  },
];


interface UserInfo {
  firstName: string;
  lastName: string;
  email: string;
  /** Language chosen at signup — report content is already generated in it;
   *  used to default read-aloud voice and "Ask a question" answer language. */
  language?: string;
}

// ─── Compare with Previous Report ────────────────────────────────────────────

const STATUS_SCORE: Record<string, number> = { normal: 0, warning: 1, critical: 2 };

function statusBadge(status: string) {
  if (status === 'normal')   return 'bg-clinical-normal/10 text-clinical-normal-deep border-clinical-normal';
  if (status === 'warning')  return 'bg-clinical-monitor/40 text-clinical-ink border-clinical-ink';
  if (status === 'critical') return 'bg-clinical-urgent/10 text-clinical-urgent-deep border-clinical-urgent';
  return 'bg-clinical-bg text-clinical-muted border-clinical-ink';
}

interface CompareRow {
  parameter: string;
  prevValue: string;
  prevStatus: string;
  currValue: string | null;
  currStatus: string | null;
  change: 'recovered' | 'improved' | 'worsened' | 'unchanged' | 'missing';
}

function buildCompareRows(prevFindings: Finding[], currFindings: Finding[]): CompareRow[] {
  const abnormalPrev = prevFindings.filter(f => f.status !== 'normal');
  return abnormalPrev.map(prev => {
    const curr = currFindings.find(c => c.parameter.toLowerCase() === prev.parameter.toLowerCase());
    if (!curr) {
      return { parameter: prev.parameter, prevValue: prev.value, prevStatus: prev.status, currValue: null, currStatus: null, change: 'missing' as const };
    }
    const prevScore = STATUS_SCORE[prev.status] ?? 1;
    const currScore = STATUS_SCORE[curr.status] ?? 1;
    let change: CompareRow['change'];
    if (curr.status === 'normal')       change = 'recovered';
    else if (currScore < prevScore)     change = 'improved';
    else if (currScore > prevScore)     change = 'worsened';
    else                                change = 'unchanged';
    return { parameter: prev.parameter, prevValue: prev.value, prevStatus: prev.status, currValue: curr.value, currStatus: curr.status, change };
  });
}

interface ReportSnapshot {
  findings: Finding[];
  date: string;
}

function formatReportLabel(date: string, index: number, total: number): string {
  try {
    const formatted = new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    if (index === 0) return `Latest — ${formatted}`;
    if (index === total - 1) return `Oldest — ${formatted}`;
    return formatted;
  } catch {
    return date;
  }
}

function CompareWithPrevious({ prevFindings, currFindings, prevDate, allReports, onOpenDietChart }: {
  prevFindings: Finding[];
  currFindings: Finding[];
  prevDate: string;
  allReports?: ReportSnapshot[];
  onOpenDietChart?: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [expandedDietRow, setExpandedDietRow] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const hasMultiple = allReports && allReports.length >= 2;
  const [selectedAIdx, setSelectedAIdx] = useState(0);
  const [selectedBIdx, setSelectedBIdx] = useState(1);

  const activeFindings = showHistory && hasMultiple
    ? { prev: allReports[selectedBIdx].findings, curr: allReports[selectedAIdx].findings, prevDate: allReports[selectedBIdx].date }
    : { prev: prevFindings, curr: currFindings, prevDate };

  const rows = buildCompareRows(activeFindings.prev, activeFindings.curr);

  // Quick lookup: parameter (lowercase) → previous Finding (for diet tips).
  // Built from activeFindings.prev so it always reflects the selected "older" report.
  const prevMap = new Map(activeFindings.prev.map(f => [f.parameter.toLowerCase(), f]));

  const newIssues = activeFindings.curr.filter(c =>
    c.status !== 'normal' && !activeFindings.prev.find(p => p.parameter.toLowerCase() === c.parameter.toLowerCase())
  );

  const recovered  = rows.filter(r => r.change === 'recovered').length;
  const improved   = rows.filter(r => r.change === 'improved').length;
  const worsened   = rows.filter(r => r.change === 'worsened').length;
  const unchanged  = rows.filter(r => r.change === 'unchanged' || r.change === 'missing').length;

  const defaultRows = buildCompareRows(prevFindings, currFindings);
  if (!showHistory && defaultRows.length === 0) return null;

  const formattedPrevDate = (() => {
    try { return new Date(activeFindings.prevDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch { return activeFindings.prevDate; }
  })();

  /* "Recovered" (back inside the reference range) and "Improving" (moving the
   * right way but still out of range) are different answers to "am I OK?", so
   * they must not share a colour. Emerald stays the in-range zone; Improving
   * takes Teal, the neutral/informational zone. */
  const CHANGE_CONFIG = {
    recovered: { icon: <CheckCircle className="w-4 h-4 text-clinical-normal-deep" />, label: 'Recovered', cls: 'text-clinical-normal-deep bg-clinical-normal/10 border-clinical-normal' },
    improved:  { icon: <ArrowUp    className="w-4 h-4 text-clinical-teal-deep" />, label: 'Improving', cls: 'text-clinical-teal-deep bg-clinical-teal/10 border-clinical-teal' },
    worsened:  { icon: <ArrowDown  className="w-4 h-4 text-clinical-urgent-deep" />, label: 'Worsened',  cls: 'text-clinical-urgent-deep bg-clinical-urgent/10 border-clinical-urgent' },
    unchanged: { icon: <Minus      className="w-4 h-4 text-clinical-muted" />, label: 'Unchanged', cls: 'text-clinical-muted bg-clinical-bg border-clinical-ink' },
    missing:   { icon: <Minus      className="w-4 h-4 text-clinical-muted" />, label: 'Not tested', cls: 'text-clinical-muted bg-clinical-bg border-clinical-ink' },
  };

  return (
    <div className="bg-clinical-surface rounded-xl shadow-[0_2px_10px_rgba(31,42,35,0.06)] p-6 mb-6 border border-clinical-border">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2 flex-wrap">
          <GitCompare className="w-5 h-5 text-clinical-primary" />
          <h2 className="font-clinical font-bold text-lg text-clinical-ink">Compare with Previous Report</h2>
          {!showHistory && (
            <span className="text-xs font-mono text-clinical-muted bg-clinical-bg px-2 py-0.5 border border-clinical-ink">{formattedPrevDate}</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {hasMultiple && (
            <button
              data-testid="button-toggle-history"
              onClick={() => {
                setShowHistory(v => !v);
                setSelectedAIdx(0);
                setSelectedBIdx(1);
              }}
              className={`text-xs font-semibold px-3 py-1 rounded-xl border transition-colors ${
                showHistory
                  ? 'bg-[#1153C0] text-white border-[#1153C0] hover:bg-[#0E45A0]'
                  : 'bg-[#1153C0] text-white border-[#1153C0] hover:bg-[#0E45A0]'
              }`}
            >
              {showHistory ? 'Default View' : 'View Full History'}
            </button>
          )}
          <button
            data-testid="button-toggle-compare"
            onClick={() => setCollapsed(v => !v)}
            className="text-sm text-clinical-primary hover:opacity-80 font-semibold"
          >
            {collapsed ? 'Show' : 'Hide'}
          </button>
        </div>
      </div>

      {/* History report selectors */}
      {showHistory && hasMultiple && (
        <div className="flex flex-wrap items-center gap-3 mb-4 p-3 bg-clinical-primary/10 border border-clinical-border shadow-[0_2px_8px_rgba(31,42,35,0.04)]">
          <span className="text-xs font-semibold text-clinical-primary whitespace-nowrap">Compare:</span>
          <select
            data-testid="select-report-a"
            value={selectedAIdx}
            onChange={e => {
              const val = Number(e.target.value);
              setSelectedAIdx(val);
              if (val === selectedBIdx) setSelectedBIdx(val === 0 ? 1 : 0);
            }}
            className="flex-1 min-w-[160px] text-sm border border-clinical-ink rounded-xl px-2 py-1.5 bg-clinical-surface text-clinical-ink focus:outline-none focus:ring-2 focus:ring-clinical-primary"
          >
            {allReports!.map((r, i) => (
              <option key={i} value={i} disabled={i === selectedBIdx}>
                {formatReportLabel(r.date, i, allReports!.length)}
              </option>
            ))}
          </select>
          <span className="text-xs font-semibold text-clinical-primary whitespace-nowrap">with:</span>
          <select
            data-testid="select-report-b"
            value={selectedBIdx}
            onChange={e => {
              const val = Number(e.target.value);
              setSelectedBIdx(val);
              if (val === selectedAIdx) setSelectedAIdx(val === 0 ? 1 : 0);
            }}
            className="flex-1 min-w-[160px] text-sm border border-clinical-ink rounded-xl px-2 py-1.5 bg-clinical-surface text-clinical-ink focus:outline-none focus:ring-2 focus:ring-clinical-primary"
          >
            {allReports!.map((r, i) => (
              <option key={i} value={i} disabled={i === selectedAIdx}>
                {formatReportLabel(r.date, i, allReports!.length)}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Summary pills */}
      <div className="flex flex-wrap gap-2 mb-4">
        {recovered > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-clinical-normal/10 border border-clinical-normal rounded-xl text-xs font-semibold text-clinical-normal-deep">
            <CheckCircle className="w-3.5 h-3.5" /> {recovered} recovered
          </div>
        )}
        {improved > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-clinical-normal/10 border border-clinical-normal rounded-xl text-xs font-semibold text-clinical-normal-deep">
            <ArrowUp className="w-3.5 h-3.5" /> {improved} improving
          </div>
        )}
        {worsened > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-clinical-urgent/10 border border-clinical-urgent rounded-xl text-xs font-semibold text-clinical-urgent-deep">
            <ArrowDown className="w-3.5 h-3.5" /> {worsened} worsened
          </div>
        )}
        {unchanged > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-clinical-bg border border-clinical-ink rounded-xl text-xs font-semibold text-clinical-muted">
            <Minus className="w-3.5 h-3.5" /> {unchanged} unchanged
          </div>
        )}
        {newIssues.length > 0 && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-clinical-monitor/40 border border-clinical-ink rounded-xl text-xs font-semibold text-clinical-ink">
            <AlertCircle className="w-3.5 h-3.5" /> {newIssues.length} new
          </div>
        )}
        {rows.length === 0 && newIssues.length === 0 && (
          <div className="text-xs text-clinical-muted italic">No abnormal parameters to compare between these two reports.</div>
        )}
      </div>

      {!collapsed && (
        <>
          {rows.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-clinical-border shadow-[0_2px_8px_rgba(31,42,35,0.04)]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-clinical-bg text-xs text-clinical-muted uppercase tracking-wide font-mono">
                    <th className="text-left px-4 py-2.5 font-semibold">Parameter</th>
                    <th className="text-center px-4 py-2.5 font-semibold">Previous</th>
                    <th className="text-center px-3 py-2.5 font-semibold">Change</th>
                    <th className="text-center px-4 py-2.5 font-semibold">Current</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-clinical-ink/10">
                  {rows.flatMap((row, i) => {
                    const cfg = CHANGE_CONFIG[row.change];
                    const showDietToggle = row.change === 'recovered' || row.change === 'improved';
                    const prevFinding = prevMap.get(row.parameter.toLowerCase());
                    const dietTips = prevFinding?.diet ?? [];
                    const isExpanded = expandedDietRow === row.parameter;

                    const mainRow = (
                      <tr key={`row-${i}`} className="hover:bg-clinical-bg/40 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-1">
                            <span className="font-medium text-clinical-ink">{row.parameter}</span>
                            {showDietToggle && dietTips.length > 0 && (
                              <button
                                data-testid={`button-diet-note-${row.parameter.replace(/\s+/g, '-').toLowerCase()}`}
                                onClick={() => setExpandedDietRow(isExpanded ? null : row.parameter)}
                                className="flex items-center gap-1 text-xs font-semibold text-clinical-normal-deep hover:opacity-80 transition-colors w-fit"
                              >
                                <ChefHat className="w-3 h-3" />
                                {row.change === 'recovered' ? 'Diet helped — see tips' : 'Progress — see diet tips'}
                                <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-block px-2.5 py-1 rounded-xl text-xs font-semibold border ${statusBadge(row.prevStatus)}`}>
                            {row.prevValue}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xl text-xs font-semibold border ${cfg.cls}`}>
                            {cfg.icon} {cfg.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          {row.currValue && row.currStatus ? (
                            <span className={`inline-block px-2.5 py-1 rounded-xl text-xs font-semibold border ${statusBadge(row.currStatus)}`}>
                              {row.currValue}
                            </span>
                          ) : (
                            <span className="text-xs text-clinical-muted italic">Not measured</span>
                          )}
                        </td>
                      </tr>
                    );

                    if (!showDietToggle || !isExpanded || dietTips.length === 0) return [mainRow];

                    const dietRow = (
                      <tr key={`diet-${i}`}>
                        <td colSpan={4} className="px-4 pb-3 pt-0 bg-clinical-normal/5">
                          <div className="rounded-xl border border-clinical-normal bg-clinical-surface p-3 shadow-sm">
                            <p className="text-xs font-semibold text-clinical-normal-deep mb-2">
                              {row.change === 'recovered'
                                ? '🎉 This recovery is likely due to your dietary changes — keep it up!'
                                : '📈 Great progress! Your dietary changes are working — keep following these tips:'}
                            </p>
                            <ul className="space-y-1.5 mb-3">
                              {dietTips.map((tip, j) => (
                                <li key={j} className="flex items-start gap-2 text-xs text-clinical-normal-deep">
                                  <CheckCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-clinical-normal-deep" />
                                  {tip}
                                </li>
                              ))}
                            </ul>
                            {onOpenDietChart && (
                              <button
                                data-testid={`button-open-diet-chart-from-compare-${row.parameter.replace(/\s+/g, '-').toLowerCase()}`}
                                onClick={onOpenDietChart}
                                className="flex items-center gap-1.5 text-xs font-semibold text-clinical-normal-deep hover:opacity-80 underline underline-offset-2 transition-colors"
                              >
                                <ChefHat className="w-3.5 h-3.5" />
                                View your full personalised diet chart →
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );

                    return [mainRow, dietRow];
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* New issues section */}
          {newIssues.length > 0 && (
            <div className="mt-4 p-4 bg-clinical-monitor/30 border border-clinical-border rounded-xl shadow-[0_2px_8px_rgba(31,42,35,0.04)]">
              <div className="flex items-center gap-2 mb-2">
                <AlertCircle className="w-4 h-4 text-clinical-ink" />
                <p className="text-sm font-semibold text-clinical-ink">New issues found (not in previous report)</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {newIssues.map((f, i) => (
                  <span key={i} className={`inline-block px-2.5 py-1 rounded-xl text-xs font-semibold border ${statusBadge(f.status)}`}>
                    {f.parameter}: {f.value}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Celebratory message if everything recovered */}
          {rows.length > 0 && recovered === rows.length && newIssues.length === 0 && (
            <div className="mt-4 flex items-center gap-3 p-4 bg-clinical-normal/10 border border-clinical-normal rounded-xl">
              <span className="text-3xl">🎉</span>
              <div>
                <p className="font-bold text-clinical-normal-deep text-sm">Outstanding progress!</p>
                <p className="text-xs text-clinical-normal-deep/80 mt-0.5">All previously abnormal parameters are now back in the normal range. Keep up the great work!</p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── ResultsPage Props ────────────────────────────────────────────────────────

interface ResultsPageProps {
  onUploadNew: () => void;
  onNewAnalysisComplete: (results: AnalysisResults) => void;
  results: AnalysisResults;
  user: UserInfo;
  onSignOut: () => void;
  onViewDashboard: () => void;
  uploadVersion?: number;
}

export default function ResultsPage({ results, user, onSignOut, onViewDashboard, onNewAnalysisComplete, uploadVersion = 0 }: ResultsPageProps) {
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showSimulation, setShowSimulation] = useState(false);
  // Overrides currentReportId when Patient History's "Resume/View Simulation"
  // button is used to open a specific past report instead of the most recent
  // upload. Cleared when the simulation framework closes so the default
  // "Disease Simulation" button reverts to "current report".
  const [simulationReportId, setSimulationReportId] = useState<string | null>(null);
  // The selected past report's own findings — Stage 1 (Ontology Generation)
  // reads from `findings`, so picking a different report must feed it that
  // report's findings, not whatever is currently displayed on the page.
  const [simulationFindings, setSimulationFindings] = useState<Finding[] | null>(null);
  const [expandedFinding, setExpandedFinding] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string | null>(null);
  const [openCauseId, setOpenCauseId] = useState<string | null>(null);
  const [showDietChart, setShowDietChart] = useState(false);
  // Stores only the id, not a snapshot of the Finding — the actual displayed
  // finding is recomputed from results.findings + getTranslatedFinding()
  // below, on every render, the same way the cause popover does. Storing a
  // snapshot instead (the earlier bug) froze `locked: true` on the modal
  // forever, even after handleReportUnlocked() updated unlockedById.
  const [explainerFindingId, setExplainerFindingId] = useState<string | null>(null);
  // Explanations already generated this session, keyed by finding id, so
  // reopening the "What is this?" modal for a finding the patient already
  // looked at reuses the answer instead of spending another AI call.
  const [explainerCache, setExplainerCache] = useState<Record<string, ExplainerData>>({});
  // The diet chart generated this session (if any) — kept here so closing
  // and reopening the diet chart modal doesn't lose it and re-trigger
  // generation. DietChartModal also checks the server's saved copy on first
  // open when this is empty (e.g. generated in an earlier visit).
  const [dietChartCache, setDietChartCache] = useState<DietChart | null>(null);
  // Report content is already generated in whatever language the patient
  // picked at signup (server bakes it into findings text at creation time),
  // so default read-aloud/ask-a-question to that same language rather than
  // 'en' — otherwise the voice would mismatch the text until the patient
  // manually touched the translate dropdown below.
  const {
    selectedLang,
    translatedContent,
    isTranslating,
    translateError,
    translateReport: translateReportBase,
  } = useReportTranslation(resolveLanguage(user.language).code);
  const [showLangDropdown, setShowLangDropdown] = useState(false);
  const [factIndex, setFactIndex] = useState(() => Math.floor(Math.random() * INDIA_WISDOM_FACTS.length));
  const [factVisible, setFactVisible] = useState(true);
  const [prevReport, setPrevReport] = useState<{ findings: Finding[]; date: string } | null>(null);
  const [allReports, setAllReports] = useState<ReportSnapshot[]>([]);
  const [currentReportId, setCurrentReportId] = useState<string | null>(null);
  // Pay-per-use credits: findings unlocked this session via LockedSection,
  // keyed by finding id, overlaid on top of whatever the server sent so the
  // UI updates immediately without a full report refetch.
  const [unlockedById, setUnlockedById] = useState<Record<string, Finding>>({});
  const [showBuyCredits, setShowBuyCredits] = useState(false);
  const credits = useCredits();
  const causePopoverRef = useRef<HTMLDivElement>(null);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  // Re-fetch the previous report every time a new analysis is loaded.
  // `uploadVersion` is a monotonic counter incremented by App.tsx on every upload/sign-in,
  // so this re-runs reliably regardless of whether the findings content looks identical.
  useEffect(() => {
    if (!user.email) return;
    setPrevReport(null);
    setAllReports([]);
    setCurrentReportId(null);
    // Identity comes from the session server-side — the email query param is
    // ignored by the server, so it's not sent.
    fetch(`/api/reports`)
      .then(r => r.ok ? r.json() : [])
      .then((reports: Array<{ id: string; analysis_data: AnalysisResults; created_at: string }>) => {
        if (!Array.isArray(reports) || reports.length === 0) return;
        // Sort newest-first client-side as a defensive guard regardless of backend ordering.
        const sorted = [...reports].sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        // Store the latest report's id so the diet chart can be linked to it
        setCurrentReportId(sorted[0].id);
        if (sorted.length < 2) return;
        // sorted[0] = current (most recent), sorted[1] = immediately preceding upload.
        const prev = sorted[1];
        if (prev?.analysis_data?.findings?.length) {
          setPrevReport({ findings: prev.analysis_data.findings, date: prev.created_at });
        }
        // Store all valid snapshots for full history mode.
        const snapshots: ReportSnapshot[] = sorted
          .filter(r => r.analysis_data?.findings?.length)
          .map(r => ({ findings: r.analysis_data.findings, date: r.created_at }));
        if (snapshots.length >= 2) setAllReports(snapshots);
      })
      .catch(() => {});
  }, [user.email, uploadVersion]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (langDropdownRef.current && !langDropdownRef.current.contains(e.target as Node)) {
        setShowLangDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Rotate "Did You Know" facts while translation is loading
  useEffect(() => {
    if (!isTranslating) return;
    const cycle = setInterval(() => {
      setFactVisible(false);
      setTimeout(() => {
        setFactIndex(i => (i + 1) % INDIA_WISDOM_FACTS.length);
        setFactVisible(true);
      }, 400);
    }, 5000);
    return () => clearInterval(cycle);
  }, [isTranslating]);

  const translateReport = (langCode: string) => {
    const lang = INDIAN_LANGUAGES.find(l => l.code === langCode);
    if (langCode !== 'en' && !lang) return;
    trackEvent('report_translated', { language: langCode });
    return translateReportBase(langCode, () => ({
      findings: results.findings,
      keyInsights: results.keyInsights || [],
      overviewSubtitle: `We've analyzed your ${results.reportType.toLowerCase()} and explained everything in simple terms`,
      targetLanguageLabel: lang?.label ?? '',
    }));
  };

  // Pay-per-use credits: overlay any findings unlocked this session before
  // translation runs, so a translated view of an unlocked finding still
  // shows the real cause/diet/risks text instead of the locked placeholder.
  const applyUnlock = (finding: Finding): Finding => {
    const unlocked = unlockedById[finding.id];
    return unlocked ? { ...finding, ...unlocked, locked: false } : finding;
  };

  const getTranslatedFinding = (rawFinding: Finding) => {
    const finding = applyUnlock(rawFinding);
    if (!translatedContent) return finding;
    const t = translatedContent.findings?.find(tf => tf.id === finding.id);
    if (!t) return finding;
    return {
      ...finding,
      explanation: t.explanation || finding.explanation,
      cause: finding.locked ? finding.cause : (t.cause || finding.cause),
      precautions: t.precautions?.length ? t.precautions : finding.precautions,
      diet: finding.locked ? finding.diet : (t.diet?.length ? t.diet : finding.diet),
      risks: finding.locked ? finding.risks : (t.risks?.length ? t.risks : finding.risks),
      futureAnalysis: t.futureAnalysis || finding.futureAnalysis,
    };
  };

  // Records a just-unlocked finding's real content and refreshes the credit
  // balance so the header badge reflects the spend immediately.
  const handleReportUnlocked = (updatedReport: { analysis_data?: { findings?: Finding[] } } | null | undefined) => {
    const updatedFindings = updatedReport?.analysis_data?.findings;
    if (Array.isArray(updatedFindings)) {
      setUnlockedById(prev => {
        const next = { ...prev };
        for (const f of updatedFindings) next[f.id] = f;
        return next;
      });
    }
    credits.refresh();
  };

  // Recomputed on every render from the live findings + unlock/translation
  // overlay, so the modal reflects an unlock immediately instead of freezing
  // on whatever locked/content state was true at the moment it was opened.
  const explainerRawFinding = explainerFindingId
    ? results.findings.find((f) => f.id === explainerFindingId)
    : null;
  const explainerFinding = explainerRawFinding ? getTranslatedFinding(explainerRawFinding) : null;

  const currentLang = INDIAN_LANGUAGES.find(l => l.code === selectedLang) || INDIAN_LANGUAGES[0];

  // Read-aloud narration (additive) — script is rebuilt from whatever's
  // currently translated/unlocked, so it never speaks stale or locked content.
  const narrationSegments = buildNarrationScript(results.findings.map(getTranslatedFinding));
  const narrationPlayer = useNarrationPlayer(narrationSegments, selectedLang);

  const u = (key: keyof TranslatedUI, fallback: string): string =>
    translatedContent?.ui?.[key] || fallback;

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'normal':
        return <CheckCircle className="w-5 h-5 text-clinical-normal-deep" />;
      case 'warning':
        return <AlertCircle className="w-5 h-5 text-clinical-ink" />;
      case 'critical':
        return <AlertTriangle className="w-5 h-5 text-clinical-urgent-deep" />;
      default:
        return null;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'normal':
        return 'border-l-signal bg-clinical-normal/5';
      case 'warning':
        return 'border-l-butter bg-clinical-monitor/20';
      case 'critical':
        return 'border-l-oxblood bg-clinical-urgent/5';
      default:
        return 'border-l-soft bg-clinical-bg/40';
    }
  };

  const abnormalFindings = results.findings.filter(f => f.status !== 'normal');

  const filteredFindings = filterStatus
    ? results.findings.filter(f => f.status === filterStatus)
    : results.findings;

  // Visual Overview gets its own detailed, chart-aware walkthrough — separate
  // script/player from the "Detailed Analysis" one above since the content
  // and depth differ. window.speechSynthesis only plays one utterance at a
  // time regardless, but each player also explicitly stops the other so
  // their header buttons never show a stale "playing" state.
  const visualOverviewSegments = buildVisualOverviewScript(filteredFindings.map(getTranslatedFinding));
  const visualOverviewPlayer = useNarrationPlayer(visualOverviewSegments, selectedLang);
  const detailedAnalysisHeaderPlayer = { ...narrationPlayer, playFrom: async (i: number) => { visualOverviewPlayer.stop(); await narrationPlayer.playFrom(i); } };
  const visualOverviewHeaderPlayer = { ...visualOverviewPlayer, playFrom: async (i: number) => { narrationPlayer.stop(); await visualOverviewPlayer.playFrom(i); } };

  // The "Ask a question" mic (Visual Overview) also speaks its answers aloud,
  // so it must stop and be stopped by the two read-aloud players the same way
  // they stop each other — otherwise two voices could talk over each other.
  const askMicRef = useRef<AskReportMicHandle>(null);
  detailedAnalysisHeaderPlayer.playFrom = async (i: number) => { visualOverviewPlayer.stop(); askMicRef.current?.stopSpeaking(); await narrationPlayer.playFrom(i); };
  visualOverviewHeaderPlayer.playFrom = async (i: number) => { narrationPlayer.stop(); askMicRef.current?.stopSpeaking(); await visualOverviewPlayer.playFrom(i); };

  // Categorical (imaging/descriptive) findings get their full card — with
  // the same precautions/diet/risks/outlook detail — inside the Visual
  // Overview's dispatcher above, so this list skips them there to avoid
  // showing the identical card twice. When a status filter is active the
  // Visual Overview is hidden entirely, so this list falls back to showing
  // everything (including categorical) so nothing disappears from view.
  const detailedFindings = filterStatus
    ? filteredFindings
    : filteredFindings.filter((f) => {
        const t = getTranslatedFinding(f);
        return !isCategoricalFinding(t.value, t.normalRange);
      });

  void abnormalFindings;

  return (
    <div className="app-shell h-screen overflow-hidden flex flex-col bg-clinical-surface font-body">
      <TopBanner
        activeView={null}
        userName={`${user.firstName} ${user.lastName}`}
        onNavigateDashboard={onViewDashboard}
        onNavigateSimulation={() => { setSimulationReportId(null); setSimulationFindings(null); setShowSimulation(true); }}
        onUpload={() => setShowUploadModal(true)}
        onSignOut={onSignOut}
        signOutLabel={u('signOut', 'Sign Out')}
        extraSlot={CREDITS_ENABLED ? <CreditBalanceBadge balance={credits.balance} onClick={() => { trackEvent('buy_credits_opened', { location: 'results_header' }); setShowBuyCredits(true); }} /> : undefined}
      />
      {CREDITS_ENABLED && showBuyCredits && (
        <Suspense fallback={null}>
          <BuyCreditsModal
            onClose={() => setShowBuyCredits(false)}
            onPurchased={() => credits.refresh()}
          />
        </Suspense>
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className="w-64 flex-shrink-0 h-full hidden md:block">
          <PatientHistory
            userEmail={user.email}
            onSimulate={(report) => {
              const isCurrent = report.id === currentReportId;
              setSimulationReportId(isCurrent ? null : report.id);
              setSimulationFindings(isCurrent ? null : (report.analysis_data?.findings ?? null));
              setShowSimulation(true);
            }}
          />
        </div>

        <div className="flex-1 min-w-0 overflow-y-auto h-full px-4 lg:px-6 py-6">
        <div className="max-w-4xl mx-auto">
        <div className="bg-clinical-surface rounded-xl border border-clinical-border shadow-[0_2px_10px_rgba(31,42,35,0.06)] p-6 mb-6">
          <div className="flex items-start justify-between gap-4 mb-2">
            <h1 className="font-serif font-normal text-2xl sm:text-3xl text-clinical-ink">
              {u('analysisOverview', 'Analysis Overview')}
            </h1>
            <div className="relative flex-shrink-0" ref={langDropdownRef}>
              <button
                data-testid="button-language-select"
                onClick={() => !isTranslating && setShowLangDropdown(v => !v)}
                disabled={isTranslating}
                className={`flex items-center gap-2 px-3 py-2 border border-clinical-ink rounded-xl text-sm font-medium transition-colors ${
                  isTranslating
                    ? 'bg-clinical-primary/5 text-clinical-primary/50 cursor-not-allowed'
                    : 'bg-[#1153C0] hover:bg-[#0E45A0] text-white border-[#1153C0] cursor-pointer'
                }`}
              >
                {isTranslating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Globe className="w-4 h-4" />
                )}
                <span>{currentLang.native}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showLangDropdown && !isTranslating ? 'rotate-180' : ''}`} />
              </button>
              {showLangDropdown && !isTranslating && (
                <div className="absolute right-0 top-11 z-50 w-56 bg-clinical-surface border border-clinical-ink rounded-xl shadow-xl overflow-hidden">
                  <div className="px-3 py-2 bg-clinical-bg border-b-2 border-clinical-ink">
                    <p className="text-xs font-mono font-semibold text-clinical-muted uppercase tracking-wide">Choose Language</p>
                  </div>
                  <div className="max-h-64 overflow-y-auto py-1">
                    {INDIAN_LANGUAGES.map(lang => (
                      <button
                        key={lang.code}
                        data-testid={`lang-option-${lang.code}`}
                        onClick={() => {
                          setShowLangDropdown(false);
                          translateReport(lang.code);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 text-sm transition-colors ${
                          selectedLang === lang.code ? 'bg-[#1153C0] text-white font-medium hover:bg-[#0E45A0]' : 'text-clinical-ink hover:bg-clinical-primary/10'
                        }`}
                      >
                        <span>{lang.native}</span>
                        <span className="text-xs text-clinical-muted">{lang.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {isTranslating && (() => {
            const fact = INDIA_WISDOM_FACTS[factIndex];
            return (
              <div className="mb-4 rounded-xl overflow-hidden border border-clinical-border shadow-[0_2px_8px_rgba(31,42,35,0.04)]">
                {/* Status bar */}
                <div className="flex items-center gap-2.5 px-4 py-2.5 bg-clinical-primary/10 border-b border-clinical-border">
                  <Loader2 className="w-4 h-4 animate-spin text-clinical-primary flex-shrink-0" />
                  <span className="text-sm text-clinical-primary font-medium">
                    Translating your report to <strong>{currentLang.native}</strong>…
                  </span>
                  <span className="ml-auto text-xs text-clinical-primary/70">this may take a moment</span>
                </div>

                {/* Did You Know card */}
                <div className="bg-clinical-monitor/30 px-5 py-4">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-base">🇮🇳</span>
                    <span className="text-xs font-mono font-bold text-clinical-ink uppercase tracking-widest">Did You Know?</span>
                    <span className="ml-auto text-[10px] text-clinical-muted italic">Ancient Indian Wisdom</span>
                  </div>

                  <div
                    className="transition-all duration-400"
                    style={{ opacity: factVisible ? 1 : 0, transform: factVisible ? 'translateY(0)' : 'translateY(6px)', transition: 'opacity 0.4s ease, transform 0.4s ease' }}
                  >
                    <div className="flex items-start gap-3">
                      <span className="text-3xl flex-shrink-0 mt-0.5">{fact.emoji}</span>
                      <div>
                        <p className="text-sm font-semibold text-clinical-ink mb-1">{fact.title}</p>
                        <p className="text-sm text-clinical-muted leading-relaxed">{fact.fact}</p>
                      </div>
                    </div>
                  </div>

                  {/* Dot indicators */}
                  <div className="flex justify-center gap-1.5 mt-4">
                    {INDIA_WISDOM_FACTS.map((_, i) => (
                      <div
                        key={i}
                        className={`rounded-full transition-all duration-300 ${i === factIndex ? 'w-4 h-1.5 bg-clinical-ink' : 'w-1.5 h-1.5 bg-clinical-ink/30'}`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}

          {translateError && (
            <div className="flex items-center gap-2 text-sm text-clinical-urgent-deep bg-clinical-urgent/10 border border-clinical-urgent rounded-xl px-4 py-2.5 mb-3">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{translateError}</span>
            </div>
          )}

          {translatedContent && !isTranslating && (
            <div className="flex items-center gap-2 text-sm text-clinical-normal-deep bg-clinical-normal/10 border border-clinical-normal rounded-xl px-4 py-2.5 mb-3">
              <Globe className="w-4 h-4 flex-shrink-0" />
              <span>{u('reportNowIn', 'Report is now displayed in')} <strong>{currentLang.native} ({currentLang.label})</strong></span>
              <button
                onClick={() => translateReport('en')}
                className="ml-auto text-xs text-clinical-normal-deep underline hover:opacity-80"
              >
                {u('backToEnglish', 'Back to English')}
              </button>
            </div>
          )}

          {translatedContent?.translationIncomplete && !isTranslating && (
            <div className="flex items-center gap-2 text-sm text-clinical-monitor-deep bg-clinical-monitor/10 border border-clinical-monitor/40 rounded-xl px-4 py-2.5 mb-3">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>Some sections couldn't be translated right now and are shown in English.</span>
            </div>
          )}

          <p className="text-clinical-muted mb-4">
            {translatedContent?.overviewSubtitle || `We've analyzed your ${results.reportType.toLowerCase()} and explained everything in simple terms`}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 border-t border-clinical-border pt-4">
            <div className="flex items-center gap-2 text-sm">
              <User className="w-4 h-4 text-clinical-muted" />
              <span className="text-clinical-muted">{u('patient', 'Patient')}:</span>
              <span className="font-medium text-clinical-ink">{results.patientName || 'Not specified'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <User className="w-4 h-4 text-clinical-muted" />
              <span className="text-clinical-muted">{u('age', 'Age')}:</span>
              <span className="font-medium text-clinical-ink">{results.patientAge || 'Not specified'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Building2 className="w-4 h-4 text-clinical-muted" />
              <span className="text-clinical-muted">{u('lab', 'Lab')}:</span>
              <span className="font-medium text-clinical-ink">{results.labProvider || 'Not specified'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Calendar className="w-4 h-4 text-clinical-muted" />
              <span className="text-clinical-muted">{u('reportDate', 'Report Date')}:</span>
              <span className="font-medium text-clinical-ink">{results.reportDate || 'Not specified'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <FileText className="w-4 h-4 text-clinical-muted" />
              <span className="text-clinical-muted">{u('analysisDate', 'Analysis Date')}:</span>
              <span className="font-medium text-clinical-ink">{results.patientInfo?.date || new Date().toLocaleDateString()}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <UserCheck className="w-4 h-4 text-clinical-muted" />
              <span className="text-clinical-muted">{u('referredBy', 'Referred By')}:</span>
              <span className="font-medium text-clinical-ink">{results.referredByDoctor || 'Not specified'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Sparkles className="w-4 h-4 text-clinical-muted" />
              <span className="text-clinical-muted">{u('aiAccuracy', 'AI Accuracy')}:</span>
              <span className="font-semibold text-clinical-primary">{results.aiAccuracy || 85}%</span>
            </div>
          </div>
        </div>

        {results.keyInsights && results.keyInsights.length > 0 && (
          <div className="bg-clinical-primary/5 rounded-xl shadow-[0_2px_10px_rgba(31,42,35,0.06)] p-6 mb-6 border border-clinical-border">
            <h2 className="font-clinical font-bold text-lg text-clinical-ink mb-4 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-clinical-primary" />
              {u('keyInsightsTitle', 'Key Insights')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {(translatedContent?.keyInsights?.length ? translatedContent.keyInsights : results.keyInsights).map((insight, idx) => (
                <div key={idx} className="bg-clinical-surface rounded-xl p-3 shadow-sm border border-clinical-primary/30">
                  <p className="text-sm text-clinical-ink">{insight}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {prevReport && (
          <CompareWithPrevious
            prevFindings={prevReport.findings}
            currFindings={results.findings}
            prevDate={prevReport.date}
            allReports={allReports.length >= 2 ? allReports : undefined}
            onOpenDietChart={() => setShowDietChart(true)}
          />
        )}

        <SummaryBanner
          counts={{
            critical: results.findings.filter(f => f.status === 'critical').length,
            warning: results.findings.filter(f => f.status === 'warning').length,
            normal: results.findings.filter(f => f.status === 'normal').length,
          }}
        />

        {/* Whether the urgent-finding safety re-read actually ran. Reporting
            only — the findings above are never altered by this record. */}
        <SafetyCheckNote
          verification={results.verification}
          criticalCount={results.findings.filter(f => f.status === 'critical').length}
        />

        <div className="bg-clinical-surface rounded-xl shadow-[0_2px_10px_rgba(31,42,35,0.06)] p-6 mb-6 border border-clinical-border">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-clinical font-bold text-lg text-clinical-ink">{u('summary', 'Summary')}</h2>
            {filterStatus && (
              <button
                onClick={() => setFilterStatus(null)}
                className="text-sm text-clinical-primary hover:opacity-80 font-semibold"
              >
                {u('clearFilter', 'Clear Filter')}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              onClick={() => setFilterStatus(filterStatus === 'normal' ? null : 'normal')}
              className={`rounded-xl p-4 transition-all text-left border ${
                filterStatus === 'normal'
                  ? 'bg-clinical-normal/20 border-clinical-normal shadow-[0_6px_16px_rgba(31,42,35,0.14)] scale-105'
                  : 'bg-clinical-normal/5 border-clinical-border shadow-[0_4px_12px_rgba(31,42,35,0.08)] hover:shadow-[0_6px_16px_rgba(31,42,35,0.14)] hover:scale-[1.02]'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle className="w-5 h-5 text-clinical-normal-deep" />
                <span className="font-medium text-clinical-ink">{u('normal', 'Normal')}</span>
              </div>
              <p className="text-2xl font-clinical font-bold text-clinical-normal-deep">
                {results.findings.filter(f => f.status === 'normal').length}
              </p>
              <p className="text-xs text-clinical-muted mt-1">{u('clickToFilter', 'Click to filter')}</p>
            </button>
            <button
              onClick={() => setFilterStatus(filterStatus === 'warning' ? null : 'warning')}
              className={`rounded-xl p-4 transition-all text-left border ${
                filterStatus === 'warning'
                  ? 'bg-clinical-monitor/50 border-clinical-border shadow-[0_6px_16px_rgba(31,42,35,0.14)] scale-105'
                  : 'bg-clinical-monitor/20 border-clinical-border shadow-[0_4px_12px_rgba(31,42,35,0.08)] hover:shadow-[0_6px_16px_rgba(31,42,35,0.14)] hover:scale-[1.02]'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <AlertCircle className="w-5 h-5 text-clinical-discuss-deep" />
                <span className="font-medium text-clinical-ink">{u('needsAttention', 'Worth discussing')}</span>
              </div>
              <p className="text-2xl font-clinical font-bold text-clinical-ink">
                {results.findings.filter(f => f.status === 'warning').length}
              </p>
              <p className="text-xs text-clinical-muted mt-1">{u('clickToFilter', 'Click to filter')}</p>
            </button>
            <button
              onClick={() => setFilterStatus(filterStatus === 'critical' ? null : 'critical')}
              className={`rounded-xl p-4 transition-all text-left border ${
                filterStatus === 'critical'
                  ? 'bg-clinical-urgent/20 border-clinical-urgent shadow-[0_6px_16px_rgba(31,42,35,0.14)] scale-105'
                  : 'bg-clinical-urgent/5 border-clinical-border shadow-[0_4px_12px_rgba(31,42,35,0.08)] hover:shadow-[0_6px_16px_rgba(31,42,35,0.14)] hover:scale-[1.02]'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="w-5 h-5 text-clinical-urgent-deep" />
                <span className="font-medium text-clinical-ink">{u('critical', 'Care needed soon')}</span>
              </div>
              <p className="text-2xl font-clinical font-bold text-clinical-urgent-deep">
                {results.findings.filter(f => f.status === 'critical').length}
              </p>
              <p className="text-xs text-clinical-muted mt-1">{u('clickToFilter', 'Click to filter')}</p>
            </button>
          </div>
        </div>

        {!filterStatus && filteredFindings.length > 0 && (
          <div className="space-y-6 mb-8">
            <div className="flex items-start justify-between flex-wrap gap-3">
              <h2 className="font-clinical font-bold text-xl text-clinical-ink">
                Visual Overview
              </h2>
              <div className="flex items-center gap-2">
                {isNarrationSupported && visualOverviewSegments.length > 0 && (
                  <ReadAloudButton player={visualOverviewHeaderPlayer} segments={visualOverviewSegments} />
                )}
                <AskReportMic
                  ref={askMicRef}
                  findings={filteredFindings.map(getTranslatedFinding)}
                  language={selectedLang}
                  onBeforeSpeak={() => { narrationPlayer.stop(); visualOverviewPlayer.stop(); }}
                />
              </div>
            </div>
            <ReportVisualisations
              findings={filteredFindings.map(getTranslatedFinding)}
              renderActions={(finding) => (
                <div className="flex items-center gap-2">
                  <button
                    data-testid={`button-what-is-${finding.id}`}
                    onClick={() => setExplainerFindingId(finding.id)}
                    className="flex items-center gap-1 text-xs font-medium text-white bg-[#1153C0] hover:bg-[#0E45A0] border border-[#1153C0] px-2.5 py-1 rounded-xl transition-colors"
                  >
                    <HelpCircle className="w-3 h-3" />
                    What is this?
                  </button>
                  {(finding.cause || finding.locked) && (
                    <div className="relative flex-shrink-0" ref={openCauseId === `viz-${finding.id}` ? causePopoverRef : null}>
                      <button
                        data-testid={`button-cause-viz-${finding.id}`}
                        onClick={() => setOpenCauseId(openCauseId === `viz-${finding.id}` ? null : `viz-${finding.id}`)}
                        className="p-1 text-clinical-primary hover:text-clinical-primary hover:bg-clinical-primary/10 rounded-full transition-colors"
                        title="Why did this happen?"
                      >
                        <HelpCircle className="w-4 h-4" />
                      </button>
                      {openCauseId === `viz-${finding.id}` && (
                        <div className="absolute right-0 top-full mt-2 z-30 w-72 bg-clinical-surface border border-clinical-ink rounded-xl shadow-xl p-4">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm font-semibold text-clinical-primary flex items-center gap-1.5">
                              <HelpCircle className="w-4 h-4" />
                              {u('whyHappens', 'Why does this happen?')}
                            </span>
                            <button
                              onClick={() => setOpenCauseId(null)}
                              className="text-clinical-muted hover:text-clinical-ink"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <LockedSection
                            locked={!!finding.locked}
                            cost={0.5}
                            reportId={currentReportId ?? ''}
                            label="Cause is part of Premium Insights"
                            onUnlocked={handleReportUnlocked}
                            onNeedCredits={() => setShowBuyCredits(true)}
                          >
                            <p className="text-sm text-clinical-muted leading-relaxed">{finding.cause}</p>
                          </LockedSection>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
              renderToggle={(finding) => (
                <button
                  onClick={() => setExpandedFinding(expandedFinding === finding.id ? null : finding.id)}
                  className="bg-[#1153C0] hover:bg-[#0E45A0] text-white px-3 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors"
                >
                  {expandedFinding === finding.id ? u('showLess', 'Show Less') : u('showMore', 'Show More')}
                </button>
              )}
              renderExpanded={(finding) =>
                expandedFinding === finding.id ? (
                  <FindingExpandedDetail
                    finding={finding}
                    onOpenDietChart={() => setShowDietChart(true)}
                    u={u as (key: string, fallback: string) => string}
                    reportId={currentReportId ?? undefined}
                    onUnlocked={handleReportUnlocked}
                    onNeedCredits={() => setShowBuyCredits(true)}
                  />
                ) : null
              }
            />
          </div>
        )}

        <div className="space-y-6">
          <div className="flex items-start justify-between flex-wrap gap-3">
            <h2 className="font-clinical font-bold text-xl text-clinical-ink">
              {filterStatus
                ? `${filterStatus.charAt(0).toUpperCase() + filterStatus.slice(1)} ${u('results', 'Results')}`
                : u('detailedAnalysis', 'Detailed Analysis')}
            </h2>
            {isNarrationSupported && narrationSegments.length > 0 && (
              <ReadAloudButton player={detailedAnalysisHeaderPlayer} segments={narrationSegments} />
            )}
          </div>

          {detailedFindings.length === 0 && (
            <div className="bg-clinical-surface rounded-xl shadow-[0_2px_10px_rgba(31,42,35,0.06)] p-8 text-center border border-clinical-border">
              <p className="text-clinical-muted">{u('noResults', 'No results found for this filter.')}</p>
            </div>
          )}

          {detailedFindings.map((rawFinding) => {
            const finding = getTranslatedFinding(rawFinding);
            const marker = deriveMarker(finding);
            return (
            <div
              key={finding.id}
              className={`bg-clinical-surface rounded-xl shadow-sm border border-clinical-ink border-l-[6px] ${getStatusColor(finding.status)} overflow-hidden transition-all`}
            >
              <div className="p-6">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-start gap-3 flex-1">
                    {getStatusIcon(finding.status)}
                    {isCategoricalFinding(finding.value, finding.normalRange) ? (
                      <FindingCard
                        location={finding.parameter}
                        plainHeadline={finding.plainHeadline || finding.parameter}
                        plainExplanation={finding.explanation}
                        band={bandFromFinding(finding)}
                        technicalFinding={finding.value}
                        technicalReference={finding.normalRange}
                        index={isNarrationSupported ? narrationSegments.findIndex(s => s.findingId === finding.id) : undefined}
                        player={isNarrationSupported ? narrationPlayer : undefined}
                        actions={
                          <>
                            <button
                              data-testid={`button-what-is-${finding.id}`}
                              onClick={() => setExplainerFindingId(rawFinding.id)}
                              className="flex items-center gap-1 text-xs font-medium text-white bg-[#1153C0] hover:bg-[#0E45A0] border border-[#1153C0] px-2.5 py-1 rounded-xl transition-colors"
                            >
                              <HelpCircle className="w-3 h-3" />
                              What is this?
                            </button>
                            {(finding.cause || finding.locked) && (
                              <div className="relative flex-shrink-0" ref={openCauseId === finding.id ? causePopoverRef : null}>
                                <button
                                  data-testid={`button-cause-${finding.id}`}
                                  onClick={() => setOpenCauseId(openCauseId === finding.id ? null : finding.id)}
                                  className="p-1 text-clinical-primary hover:text-clinical-primary hover:bg-clinical-primary/10 rounded-full transition-colors"
                                  title="Why did this happen?"
                                >
                                  <HelpCircle className="w-4 h-4" />
                                </button>
                                {openCauseId === finding.id && (
                                  <div className="absolute right-0 top-full mt-2 z-30 w-72 bg-clinical-surface border border-clinical-ink rounded-xl shadow-xl p-4">
                                    <div className="flex items-center justify-between mb-2">
                                      <span className="text-sm font-semibold text-clinical-primary flex items-center gap-1.5">
                                        <HelpCircle className="w-4 h-4" />
                                        {u('whyHappens', 'Why does this happen?')}
                                      </span>
                                      <button
                                        onClick={() => setOpenCauseId(null)}
                                        className="text-clinical-muted hover:text-clinical-ink"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    <LockedSection
                                      locked={!!finding.locked}
                                      cost={0.5}
                                      reportId={currentReportId ?? ''}
                                      label="Cause is part of Premium Insights"
                                      onUnlocked={handleReportUnlocked}
                                      onNeedCredits={() => setShowBuyCredits(true)}
                                    >
                                      <p className="text-sm text-clinical-muted leading-relaxed">{finding.cause}</p>
                                    </LockedSection>
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        }
                      />
                    ) : (
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-1 flex-wrap">
                        <h3 className="font-clinical font-bold text-lg text-clinical-ink">
                          {finding.parameter}
                        </h3>
                        {finding.severityTag && (
                          <Badge variant={finding.severityTag as SeverityTag} />
                        )}
                        <button
                          data-testid={`button-what-is-${finding.id}`}
                          onClick={() => setExplainerFindingId(rawFinding.id)}
                          className="flex items-center gap-1 text-xs font-medium text-white bg-[#1153C0] hover:bg-[#0E45A0] border border-[#1153C0] px-2.5 py-1 rounded-xl transition-colors"
                        >
                          <HelpCircle className="w-3 h-3" />
                          What is this?
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-4 text-sm mb-3">
                        <span className="text-clinical-ink">
                          <strong>{u('yourValue', 'Your Value')}:</strong> {finding.value}
                        </span>
                        <span className="text-clinical-ink">
                          <strong>{u('normalRange', 'Normal Range')}:</strong> {finding.normalRange}
                        </span>
                      </div>

                      <div className="mb-4 bg-clinical-bg/40 rounded-xl p-4 border border-clinical-border shadow-[0_2px_8px_rgba(31,42,35,0.04)]">
                        <RangeGaugeBar
                          label={finding.parameter}
                          value={marker.value as number}
                          unit={marker.unit}
                          rawRange={finding.normalRange}
                          refLow={marker.refLow}
                          refHigh={marker.refHigh}
                          band={bandFromFinding(finding)}
                        />
                      </div>

                      <div className="flex items-start gap-2">
                        <p className="text-clinical-ink leading-relaxed flex-1">{finding.explanation}</p>
                        {(finding.cause || finding.locked) && (
                          <div className="relative flex-shrink-0" ref={openCauseId === finding.id ? causePopoverRef : null}>
                            <button
                              data-testid={`button-cause-${finding.id}`}
                              onClick={() => setOpenCauseId(openCauseId === finding.id ? null : finding.id)}
                              className="mt-0.5 p-1 text-clinical-primary hover:text-clinical-primary hover:bg-clinical-primary/10 rounded-full transition-colors"
                              title="Why did this happen?"
                            >
                              <HelpCircle className="w-4 h-4" />
                            </button>
                            {openCauseId === finding.id && (
                              <div className="absolute right-0 bottom-full mb-2 z-30 w-72 bg-clinical-surface border border-clinical-ink rounded-xl shadow-xl p-4">
                                <div className="flex items-center justify-between mb-2">
                                  <span className="text-sm font-semibold text-clinical-primary flex items-center gap-1.5">
                                    <HelpCircle className="w-4 h-4" />
                                    {u('whyHappens', 'Why does this happen?')}
                                  </span>
                                  <button
                                    onClick={() => setOpenCauseId(null)}
                                    className="text-clinical-muted hover:text-clinical-ink"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <LockedSection
                                  locked={!!finding.locked}
                                  cost={0.5}
                                  reportId={currentReportId ?? ''}
                                  label="Cause is part of Premium Insights"
                                  onUnlocked={handleReportUnlocked}
                                  onNeedCredits={() => setShowBuyCredits(true)}
                                >
                                  <p className="text-sm text-clinical-muted leading-relaxed">{finding.cause}</p>
                                </LockedSection>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    )}
                  </div>
                  <button
                    onClick={() =>
                      setExpandedFinding(expandedFinding === finding.id ? null : finding.id)
                    }
                    className="ml-4 bg-[#1153C0] hover:bg-[#0E45A0] text-white px-3 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors"
                  >
                    {expandedFinding === finding.id ? u('showLess', 'Show Less') : u('showMore', 'Show More')}
                  </button>
                </div>

                {expandedFinding === finding.id && (
                  <div className="mt-6 space-y-6 border-t border-clinical-border pt-6">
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
                        {finding.precautions.map((precaution, idx) => (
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
                          onClick={() => { trackEvent('diet_chart_opened', { location: 'results_dietary_section' }); setShowDietChart(true); }}
                          className="flex items-center gap-1.5 text-xs font-semibold text-white bg-clinical-primary hover:bg-clinical-primary-deep border border-clinical-ink px-3 py-1.5 rounded-xl transition-colors shadow-sm"
                        >
                          <ChefHat className="w-3.5 h-3.5" />
                          {u('fullDietChart', 'Full Diet Chart')}
                        </button>
                      </div>
                      <ul className="space-y-2 ml-10">
                        {finding.diet.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-clinical-ink">
                            <span className="text-clinical-normal-deep mt-1">•</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <h4 className="font-semibold text-clinical-ink mb-3 flex items-center gap-2">
                        <span className="w-8 h-8 bg-clinical-urgent/10 border border-clinical-ink rounded-full flex items-center justify-center text-clinical-urgent-deep text-sm">
                          3
                        </span>
                        {u('risks', 'Potential Risks if Untreated')}
                      </h4>
                      <ul className="space-y-2 ml-10">
                        {finding.risks.map((risk, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-clinical-ink">
                            <span className="text-clinical-urgent-deep mt-1">•</span>
                            <span>{risk}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
          })}
        </div>

        <DoctorRecommendations findings={results.findings} />
        </div>
        </div>
      </div>

      {/* Outside the sidebar/content row, so it spans the whole viewport width. */}
      <Footer theme="clinical" />

      {showDietChart && (
        <Suspense fallback={null}>
          <DietChartModal
            results={results}
            userEmail={user.email}
            onClose={() => setShowDietChart(false)}
            reportId={currentReportId ?? undefined}
            cachedChart={dietChartCache}
            onGenerated={setDietChartCache}
          />
        </Suspense>
      )}

      {explainerFinding && (
        <Suspense fallback={null}>
          <ConditionExplainerModal
            parameterName={explainerFinding.parameter}
            value={explainerFinding.value}
            explanation={explainerFinding.explanation}
            severityTag={explainerFinding.severityTag}
            onClose={() => setExplainerFindingId(null)}
            locked={!!explainerFinding.locked}
            reportId={currentReportId ?? ''}
            onUnlocked={handleReportUnlocked}
            onNeedCredits={() => setShowBuyCredits(true)}
            cachedData={explainerFindingId ? explainerCache[explainerFindingId] : undefined}
            onLoaded={(loadedData) => {
              if (explainerFindingId) {
                setExplainerCache((prev) => ({ ...prev, [explainerFindingId]: loadedData }));
              }
            }}
          />
        </Suspense>
      )}

      {showUploadModal && (
        <Suspense fallback={null}>
          <UploadNewReportModal
            isOpen={showUploadModal}
            onClose={() => setShowUploadModal(false)}
            user={user}
            onComplete={(newResults) => {
              setShowUploadModal(false);
              onNewAnalysisComplete(newResults);
            }}
          />
        </Suspense>
      )}

      {showSimulation && (
        <Suspense fallback={null}>
          <DiseaseSimulationFramework
            findings={simulationFindings ?? results.findings}
            onClose={() => {
              // The simulation modal (and each of its stages) holds its own
              // separate useCredits() instance, so any credits it spent while
              // open never reached this page's own balance state. Refresh here
              // so the header badge is correct the moment the modal closes,
              // instead of showing a stale pre-simulation balance.
              credits.refresh();
              setShowSimulation(false); setSimulationReportId(null); setSimulationFindings(null);
            }}
            reportId={simulationReportId ?? currentReportId ?? undefined}
            patientName={results.patientName}
            patientAge={results.patientAge}
            patientSex={results.patientSex}
          />
        </Suspense>
      )}
    </div>
  );
}
