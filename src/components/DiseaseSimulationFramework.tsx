import { useState, useEffect, useRef } from 'react';
import { privacyFetch as fetch } from '../privacy/client';
import { createPortal } from 'react-dom';
import { X, Loader2, ChevronRight, Dna, Activity, FlaskConical, Microscope, Zap, Lock, CheckCircle2, AlertTriangle, FileText, Network, Play, Pause, SkipForward, RotateCcw, Droplets, Wind, Users, Send, MessageCircle, Bot, User as UserIcon, HelpCircle, Layers } from 'lucide-react';
const DemoIcon = Layers;
import { OntologyGraph } from './OntologyGraph';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, Legend } from 'recharts';
import { Finding } from './LandingPage';
import type {
  OntologyEntity, OntologyResult, GraphResult,
  PopPoint, KeyEvt, SimResult, SimReport, SimAgent, ChatMsg,
} from '../types/simulation';
import { useSimulationStore, type SimInProgress } from '../store/simulationStore';
import { useHydratedSimulationState, useAutosaveSimulationState } from '../hooks/useSimulationPersistence';
import { DEMO_DATASETS } from '../data/demoData';
import { DEFAULT_SIM_TOTAL_ROUNDS } from '../../shared/simulationConfig';
import { adoptServerTotalRounds, isFinalRound, simulationMastheadLine } from './simulationRounds';
import { validateOntologyResult, validateGraphResult, resolveGroundingLevel, hasDiagnosisSummary, countOntologyEntities, GROUNDING_LEVEL_DISCLOSURE, type StageValidity, type GroundingLevel } from '../../shared/stageValidation';
import { extractStagingFromReport, type StagingInfo } from '../../shared/extractStaging';
import { useCredits } from '../hooks/useCredits';
import { trackEvent } from '../lib/analytics';
import ReadAloudButton from './ReadAloudButton';
import { buildSimulationStageScript } from '../narration/simulationScript';
import { useNarrationPlayer } from '../narration/useNarrationPlayer';
import { isNarrationSupported } from '../narration/support';
import BuyCreditsModal from './credits/BuyCreditsModal';
import CreditBalanceBadge from './credits/CreditBalanceBadge';
import { CREDITS_ENABLED } from '../lib/featureFlags';

// ── Component-private types ───────────────────────────────────────────────────

interface Props {
  findings: Finding[];
  onClose: () => void;
  /** Persisted-report id — when present, progress survives a session drop / device switch. */
  reportId?: string;
  /** Patient identity from the source report's analysis, used to label the exported PDF —
   * see REPORT-HEADER-FIX. Never collected fresh here, only threaded through from upstream. */
  patientName?: string;
  patientAge?: string;
  patientSex?: string;
}

// ── Stage 03 internal types ───────────────────────────────────────────────────

interface SimChannelDef {
  name: string;
  description: string;
  oxygen: number;
  pH: number;
  density: string;
  colorHint: string;
}

interface AgentMsg {
  id: string;
  agent: string;
  cellType: string;
  message: string;
  round: number;
}

interface SimCell {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  type: 'healthy' | 'diseased' | 'immune' | 'mutating';
  r: number;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const STAGES = [
  { num: '01', name: 'Ontology Generation',  desc: 'Extract biological entities',      icon: Microscope },
  { num: '02', name: 'Graph Construction',   desc: 'Map entity relationships',          icon: Dna },
  { num: '03', name: 'Simulation Engine',    desc: 'Model disease progression',         icon: Activity },
  { num: '04', name: 'Report Generation',    desc: 'Clinical synthesis & analysis',     icon: FlaskConical },
  { num: '05', name: 'Interrogate AI',       desc: 'Deep-dive & intervention testing',  icon: Zap },
];

const DISEASE_FILTERS = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'cancer', label: 'Cancer' },
  { value: 'cardiovascular', label: 'Cardiovascular' },
  { value: 'infectious', label: 'Infectious Disease' },
  { value: 'autoimmune', label: 'Autoimmune' },
  { value: 'neurodegenerative', label: 'Neurodegenerative' },
];

const SAMPLE_REPORTS: Record<string, { label: string; text: string }> = {
  breast_cancer: {
    label: 'Breast cancer pathology',
    text: `PATHOLOGY REPORT — BREAST BIOPSY
Patient: Female, 47 years
Specimen: Core needle biopsy, right breast, upper outer quadrant
Clinical indication: Palpable mass 2.3 cm, irregular margins on mammogram

MACROSCOPIC: Multiple grey-white cores, firm consistency, 0.8–1.2 cm length.

MICROSCOPIC:
Sections show infiltrating ductal carcinoma, grade III (Nottingham score 8/9).
- Nuclear pleomorphism: marked (score 3)
- Tubule formation: minimal (score 3)
- Mitotic count: 18 per 10 HPF (score 2)

Immunohistochemistry:
- ER (estrogen receptor): Positive, 85% nuclear staining, Allred score 7/8
- PR (progesterone receptor): Positive, 60% nuclear staining
- HER2/neu: 3+ overexpression by IHC (confirmed FISH amplified, ratio 2.8)
- Ki-67 proliferation index: 45%

BRCA1 mutation detected. Lymphovascular invasion present.
DCIS component: Yes, high nuclear grade.
TNM Staging: T2 N1 M0 (Stage IIB)

DIAGNOSIS: Invasive ductal carcinoma (IDC), Grade III, ER/PR positive, HER2 positive.
High Ki-67 proliferative activity. Recommend multidisciplinary tumour board review.`,
  },
  diabetes: {
    label: 'Type 2 diabetes report',
    text: `ENDOCRINOLOGY CONSULTATION REPORT
Patient: Male, 58 years, BMI 31.2 kg/m²
Chief complaint: Fatigue, polyuria, polydipsia × 3 months
Family history: Mother with T2DM, hypertension

LABORATORY RESULTS:
- Fasting blood glucose: 198 mg/dL  [normal: 70–100]
- HbA1c: 9.2%  [target: <7.0%]
- Post-prandial glucose (2 hr): 312 mg/dL
- Fasting insulin: 28.4 μIU/mL  [elevated]
- HOMA-IR (insulin resistance index): 13.9  [severe resistance]
- C-peptide: 3.8 ng/mL  [elevated — pancreatic compensation]

LIPID PROFILE:
- Total cholesterol: 248 mg/dL
- LDL: 162 mg/dL  [elevated]
- Triglycerides: 380 mg/dL  [severely elevated]
- HDL: 32 mg/dL  [low]

RENAL FUNCTION:
- Creatinine: 1.3 mg/dL
- eGFR: 58 mL/min/1.73m²
- Urine microalbumin/creatinine: 145 mg/g  [microalbuminuria]

HbA1c trend: 7.8% → 8.5% → 9.2% (progressive)
Beta-cell dysfunction with peripheral insulin resistance noted.

DIAGNOSIS: Type 2 Diabetes Mellitus with early nephropathy and dyslipidaemia.`,
  },
  covid: {
    label: 'COVID-19 case notes',
    text: `COVID-19 CASE SUMMARY — HOSPITAL ADMISSION
Patient: Male, 65 years. Comorbidities: Hypertension, Type 2 Diabetes.
Admission Day 8 of illness. Progressive dyspnoea.

VITALS: SpO₂ 88% (room air), RR 28/min, HR 112 bpm, Temp 38.9°C

RT-PCR: SARS-CoV-2 positive. Ct value 19.2 (high viral load).
Genomic variant: Delta (B.1.617.2)

INFLAMMATORY MARKERS (cytokine storm panel):
- CRP: 182 mg/L  [severely elevated, normal <5]
- IL-6: 48 pg/mL  [elevated, normal <7]
- Ferritin: 2840 ng/mL  [critically elevated]
- D-dimer: 2.8 μg/mL  [elevated, VTE risk]
- LDH: 680 U/L  [elevated — tissue damage]
- Procalcitonin: 0.8 ng/mL  [secondary infection suspected]

COMPLETE BLOOD COUNT:
- WBC: 3.2 × 10³/μL  [lymphopenia]
- Lymphocytes: 0.6 × 10³/μL  [severe lymphopenia]
- Neutrophil–Lymphocyte ratio: 12.4  [poor prognosis marker]
- Platelets: 98 × 10³/μL  [thrombocytopenia]

HRCT Chest: Bilateral ground-glass opacities, 60% lung involvement.
Cytokine storm confirmed: IL-6, TNF-α, IFN-γ elevated.

DIAGNOSIS: Severe COVID-19 pneumonia with cytokine storm, coagulopathy, lymphopenia.`,
  },
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildReportFromFindings(findings: Finding[]): string {
  if (!findings || findings.length === 0) return '';
  const lines: string[] = [
    'MEDICAL REPORT — LABORATORY ANALYSIS',
    '══════════════════════════════════════',
    '',
  ];
  const abnormal = findings.filter(f => f.status !== 'normal');
  const normal = findings.filter(f => f.status === 'normal');
  if (abnormal.length > 0) {
    lines.push('ABNORMAL / FLAGGED PARAMETERS:');
    abnormal.forEach(f => {
      lines.push(`  ${f.parameter}: ${f.value}  [Ref: ${f.normalRange}]  — ${f.status.toUpperCase()}`);
    });
    lines.push('');
  }
  if (normal.length > 0) {
    lines.push('PARAMETERS WITHIN NORMAL RANGE:');
    normal.forEach(f => {
      lines.push(`  ${f.parameter}: ${f.value}  [Ref: ${f.normalRange}]`);
    });
    lines.push('');
  }
  if (abnormal.length > 0) {
    lines.push('CLINICAL NOTES:');
    abnormal.slice(0, 6).forEach(f => {
      lines.push(`  ${f.parameter}: ${f.explanation}`);
      if (f.cause) lines.push(`  → Probable cause: ${f.cause}`);
      lines.push('');
    });
  }
  return lines.join('\n');
}

function getChipStyle(category: string, subcategory?: string) {
  if (category === 'cell_types') {
    if (subcategory === 'diseased') return { bg: '#F5F7FB', border: '#C22C2C', text: '#C22C2C' };
    if (subcategory === 'healthy') return { bg: '#E7F7F0', border: '#0A7D5A', text: '#0A7D5A' };
    if (subcategory === 'immune') return { bg: '#E4ECFB', border: '#0E45A0', text: '#0E45A0' };
    if (subcategory === 'mutating') return { bg: '#F5F7FB', border: '#8A5A0B', text: '#8A5A0B' };
    return { bg: '#E4ECFB', border: '#0E45A0', text: '#0E45A0' };
  }
  if (category === 'molecular_actors') return { bg: '#F5F7FB', border: '#8A5A0B', text: '#8A5A0B' };
  if (category === 'environmental_factors') return { bg: '#F5F7FB', border: '#C22C2C', text: '#C22C2C' };
  if (category === 'motives') return { bg: '#E7F7F0', border: '#0A7D5A', text: '#0A7D5A' };
  if (category === 'factual_anchors') return { bg: '#F5F7FB', border: '#5F6779', text: '#5F6779' };
  return { bg: '#F5F7FB', border: '#E2E6EE', text: '#5F6779' };
}

function getCategoryLabel(cat: string): string {
  const map: Record<string, string> = {
    cell_types: 'Cell Types',
    molecular_actors: 'Molecular Actors',
    environmental_factors: 'Environmental Factors',
    motives: 'Biological Motives',
    factual_anchors: 'Factual Anchors',
  };
  return map[cat] || cat;
}

function getCategoryIcon(cat: string): string {
  const map: Record<string, string> = {
    cell_types: '🔬',
    molecular_actors: '⚗️',
    environmental_factors: '🌡️',
    motives: '🎯',
    factual_anchors: '📊',
  };
  return map[cat] || '•';
}

function getDotColor(subcategory?: string, category?: string): string {
  if (category === 'molecular_actors') return '#F59E0B';
  if (category === 'environmental_factors') return '#C22C2C';
  if (category === 'motives') return '#10B981';
  if (category === 'factual_anchors') return '#5F6779';
  if (subcategory === 'diseased') return '#C22C2C';
  if (subcategory === 'healthy') return '#10B981';
  if (subcategory === 'immune') return '#1153C0';
  if (subcategory === 'mutating') return '#F59E0B';
  return '#1153C0';
}

// ── Highlighted Raw Text ──────────────────────────────────────────────────────

function HighlightedText({ text, lit }: { text: string; lit: Set<number> }) {
  const lines = text.split('\n');
  return (
    <>
      {lines.map((line, i) => (
        <div
          key={i}
          style={{
            color: lit.has(i) ? '#8A5A0B' : line.startsWith('══') ? '#0B1437' : line.startsWith('  ') ? '#5F6779' : '#0B1437',
            background: lit.has(i) ? 'rgba(245,158,11,0.07)' : 'transparent',
            transition: 'all 0.4s ease',
            padding: '0 4px',
            borderRadius: 3,
            fontWeight: lit.has(i) ? 600 : 400,
          }}
        >
          {line || '\u00A0'}
        </div>
      ))}
    </>
  );
}

// ── Entity Chips ──────────────────────────────────────────────────────────────

function EntityChip({ entity, visible }: { entity: OntologyEntity; visible: boolean }) {
  const style = getChipStyle(entity.category, entity.subcategory);
  const dot = getDotColor(entity.subcategory, entity.category);
  const [hovered, setHovered] = useState(false);

  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          background: style.bg,
          border: `1px solid ${style.border}`,
          borderRadius: 6,
          padding: '4px 10px',
          fontSize: 17,
          fontWeight: 600,
          color: style.text,
          cursor: 'pointer',
          opacity: visible ? 1 : 0,
          transform: visible ? 'translateY(0)' : 'translateY(8px)',
          transition: 'all 0.4s ease',
          letterSpacing: '0.02em',
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: dot, flexShrink: 0 }} />
        {entity.name}
        {entity.confidence >= 0.85 && (
          <span style={{ fontSize: 17, background: 'rgba(255,255,255,0.08)', borderRadius: 4, padding: '1px 4px', color: '#5F6779' }}>
            {Math.round(entity.confidence * 100)}%
          </span>
        )}
      </div>
      {hovered && entity.role && (
        <div style={{
          position: 'absolute',
          bottom: '110%',
          left: 0,
          zIndex: 100,
          background: '#FFFFFF',
          border: '1px solid #E2E6EE',
          borderRadius: 8,
          padding: '8px 12px',
          width: 220,
          boxShadow: '0 8px 24px rgba(11,20,55,0.24)',
        }}>
          <p style={{ fontSize: 17, color: '#5F6779', lineHeight: 1.5, margin: 0 }}>{entity.role}</p>
          {entity.source_quote && (
            <p style={{ fontSize: 16, color: '#5F6779', marginTop: 4, fontStyle: 'italic', margin: '4px 0 0' }}>
              "{entity.source_quote}"
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Entity Category Panel ─────────────────────────────────────────────────────

function CategoryPanel({ category, entities, visibleCount }: { category: string; entities: OntologyEntity[]; visibleCount: number }) {
  if (!entities || entities.length === 0) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <span style={{ fontSize: 16 }}>{getCategoryIcon(category)}</span>
        <span style={{ fontSize: 17, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          {getCategoryLabel(category)}
        </span>
        <span style={{ fontSize: 16, color: '#5F6779', marginLeft: 'auto' }}>
          {Math.min(visibleCount, entities.length)}/{entities.length}
        </span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {entities.map((e, i) => (
          <EntityChip key={i} entity={e} visible={i < visibleCount} />
        ))}
      </div>
    </div>
  );
}

// ── Stage help tooltip texts ──────────────────────────────────────────────────

export function getStageHelp(totalRounds: number): Record<number, string> {
  return {
    1: 'The AI reads your medical report and extracts all biological actors — cell types, molecules, environmental signals, and key observations. These become the cast of characters for the simulation.',
    2: 'Extracted entities are wired into an interactive relationship map. Edges show how cells activate, inhibit, or mutate into each other, forming the complete disease interaction network.',
    3: `${totalRounds} rounds of multi-agent simulation across 3 biological microenvironments. Each cell type acts autonomously, responding to signals from neighbours. Watch the population chart trace the disease trajectory in real time.`,
    4: `The AI synthesises the ${totalRounds}-round trajectory into a clinical report: executive summary, pivotal turning points, risk probabilities, treatment options ranked by projected impact, and confidence signals.`,
    5: 'Interview individual agents from the simulation. Ask a diseased cell why it proliferated, ask the immune system when it was overwhelmed, or ask the Report Agent for the full clinical picture.',
  };
}

// ── Stage Nav Bar ─────────────────────────────────────────────────────────────

export function StageBar({ active, completed, failed = [], totalRounds = DEFAULT_SIM_TOTAL_ROUNDS, onNavigate }: { active: number; completed: number[]; failed?: number[]; totalRounds?: number; onNavigate?: (n: number) => void }) {
  const [tooltip, setTooltip] = useState<number | null>(null);
  const stageHelp = getStageHelp(totalRounds);
  return (
    <div style={{
      display: 'flex',
      gap: 0,
      borderBottom: '1px solid #E2E6EE',
      padding: '0 28px',
      overflowX: 'auto',
    }}>
      {STAGES.map((s, i) => {
        const num = i + 1;
        const isActive = active === num;
        const isDone = completed.includes(num);
        // Ran without throwing but produced empty/invalid output — must look
        // visibly different from both "not started" (locked) and "genuinely
        // done" (complete), never silently collapsed into either.
        const isFailed = !isDone && failed.includes(num);
        // Reachable = already visited/completed, or the current stage. A stage
        // ahead of both is genuinely locked — its prerequisites don't exist yet.
        const isReachable = isDone || isActive || isFailed;
        const isLocked = !isReachable;
        return (
          <div
            key={i}
            role="button"
            tabIndex={isReachable ? 0 : -1}
            aria-disabled={!isReachable}
            aria-current={isActive ? 'step' : undefined}
            onClick={() => isReachable && onNavigate?.(num)}
            onKeyDown={(e) => {
              if (isReachable && (e.key === 'Enter' || e.key === ' ')) onNavigate?.(num);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '14px 18px',
              cursor: isLocked ? 'default' : 'pointer',
              borderBottom: isActive ? '2px solid #0E45A0' : '2px solid transparent',
              opacity: isLocked ? 0.35 : 1,
              transition: 'all 0.2s',
              flexShrink: 0,
              position: 'relative',
            }}
          >
            <div
              data-testid={isFailed ? `stage-status-failed-${num}` : undefined}
              style={{
                width: 28, height: 28, borderRadius: 6,
                background: isActive ? '#E4ECFB' : isDone ? '#E7F7F0' : isFailed ? '#F5F7FB' : '#F5F7FB',
                border: `1px solid ${isActive ? '#0E45A0' : isDone ? '#0A7D5A' : isFailed ? '#8A5A0B' : '#E2E6EE'}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}>
              {isDone
                ? <CheckCircle2 size={14} color="#0A7D5A" />
                : isFailed
                  ? <AlertTriangle size={13} color="#8A5A0B" />
                  : isLocked
                    ? <Lock size={12} color="#5F6779" />
                    : <span style={{ fontSize: 16, fontWeight: 800, color: '#0E45A0', letterSpacing: '0.05em' }}>{s.num}</span>
              }
            </div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, color: isActive ? '#0B1437' : '#5F6779', lineHeight: 1.2 }}>
                {s.name}
              </div>
              <div style={{ fontSize: 16, color: '#5F6779', marginTop: 1 }}>{s.desc}</div>
            </div>
            {/* Help icon */}
            <div
              style={{ position: 'relative', flexShrink: 0, marginLeft: 2 }}
              onMouseEnter={() => setTooltip(num)}
              onMouseLeave={() => setTooltip(null)}
            >
              <HelpCircle size={12} color={tooltip === num ? '#0E45A0' : '#5F6779'} style={{ cursor: 'help', display: 'block' }} />
              {tooltip === num && (
                <div style={{
                  position: 'absolute', bottom: 'calc(100% + 8px)', left: '50%',
                  transform: 'translateX(-50%)', width: 220,
                  background: '#FFFFFF', border: '1px solid #E2E6EE',
                  borderRadius: 8, padding: '10px 12px',
                  fontSize: 16.5, color: '#5F6779', lineHeight: 1.6,
                  zIndex: 100, pointerEvents: 'none',
                  boxShadow: '0 8px 24px rgba(11,20,55,0.20)',
                }}>
                  <div style={{ fontWeight: 700, color: '#0B1437', marginBottom: 4, fontSize: 17 }}>
                    Stage {s.num} — {s.name}
                  </div>
                  {stageHelp[num]}
                  <div style={{ position: 'absolute', bottom: -5, left: '50%', transform: 'translateX(-50%)', width: 8, height: 8, background: '#FFFFFF', border: '1px solid #E2E6EE', borderTop: 'none', borderLeft: 'none', rotate: '45deg' }} />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Stage 01 — Ontology Generation ───────────────────────────────────────────

function Stage01({
  findings: _findings,
  inputText,
  setInputText,
  diseaseFilter,
  setDiseaseFilter,
  onComplete,
  onInvalid,
}: {
  findings: Finding[];
  inputText: string;
  setInputText: (t: string) => void;
  diseaseFilter: string;
  setDiseaseFilter: (v: string) => void;
  onComplete: (result: OntologyResult) => void;
  /** Called once per extraction that resolved but produced no usable entities. */
  onInvalid?: (reason: string) => void;
}) {
  const [isExtracting, setIsExtracting] = useState(false);
  const [ontologyResult, setOntologyResult] = useState<OntologyResult | null>(null);
  const [litLines, setLitLines] = useState<Set<number>>(new Set());
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const animRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const chipRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const lines = inputText.split('\n');

  const startLineAnimation = () => {
    let i = 0;
    setLitLines(new Set());
    if (animRef.current) clearInterval(animRef.current);
    animRef.current = setInterval(() => {
      if (i < lines.length) {
        setLitLines(prev => {
          const next = new Set(prev);
          next.add(i);
          if (i > 4) next.delete(i - 5);
          return next;
        });
        i++;
      } else {
        if (animRef.current) clearInterval(animRef.current);
      }
    }, 100);
  };

  const startChipAnimation = (result: OntologyResult) => {
    const cats = ['cell_types', 'molecular_actors', 'environmental_factors', 'motives', 'factual_anchors'] as const;
    setVisibleCounts({});
    let tick = 0;
    if (chipRef.current) clearInterval(chipRef.current);
    chipRef.current = setInterval(() => {
      tick++;
      const counts: Record<string, number> = {};
      cats.forEach(cat => {
        const arr = result[cat] || [];
        counts[cat] = Math.min(tick, arr.length);
      });
      setVisibleCounts(counts);
      const allDone = cats.every(c => (result[c] || []).length <= (counts[c] || 0));
      if (allDone && tick > 5) {
        if (chipRef.current) clearInterval(chipRef.current);
      }
    }, 250);
  };

  const handleExtract = async () => {
    if (!inputText.trim()) return;
    setIsExtracting(true);
    setOntologyResult(null);
    setError('');
    startLineAnimation();

    try {
      const res = await fetch('/api/simulate/ontology', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportText: inputText.trim(), diseaseFilter }),
      });
      if (!res.ok) {
        let errMsg = 'Extraction failed.';
        try {
          const body = await res.json();
          errMsg = body.error || errMsg;
        } catch {
          errMsg = await res.text().catch(() => errMsg);
        }
        // Surface actionable hints for common errors
        if (errMsg.toLowerCase().includes('api key') || errMsg.toLowerCase().includes('invalid_api_key') || res.status === 401) {
          errMsg = 'OpenAI API key is invalid or missing. Please update the OPENAI_API_KEY_KB secret, or use Demo Mode to explore without an API call.';
        } else if (res.status === 429) {
          errMsg = 'OpenAI rate limit reached. Please wait a moment and try again, or use Demo Mode.';
        }
        throw new Error(errMsg);
      }
      const data: OntologyResult = await res.json();
      if (animRef.current) clearInterval(animRef.current);
      setLitLines(new Set());
      setOntologyResult(data);
      startChipAnimation(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Extraction failed. Please check the report text and try again.');
      if (animRef.current) clearInterval(animRef.current);
      setLitLines(new Set());
    } finally {
      setIsExtracting(false);
    }
  };

  useEffect(() => () => {
    if (animRef.current) clearInterval(animRef.current);
    if (chipRef.current) clearInterval(chipRef.current);
  }, []);

  const allCategories = ['cell_types', 'molecular_actors', 'environmental_factors', 'motives', 'factual_anchors'] as const;
  const totalEntities = ontologyResult
    ? allCategories.reduce((sum, c) => sum + (ontologyResult[c]?.length || 0), 0)
    : 0;
  // The model can come back with a diagnosis-level read (disease focus +
  // narrative) instead of the granular entity lists — that's real output,
  // just not shaped for Graph Construction. See shared/stageValidation.ts.
  const ontologyHasDiagnosis = ontologyResult ? hasDiagnosisSummary(ontologyResult) : false;
  // The call resolved, but did it find anything usable (either shape)? This
  // is what stops an empty extraction from being treated as a real "complete".
  const ontologyValidity = ontologyResult ? validateOntologyResult(ontologyResult) : null;

  useEffect(() => {
    if (ontologyValidity && !ontologyValidity.valid) {
      onInvalid?.(ontologyValidity.reason ?? 'Ontology extraction produced no usable output.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ontologyResult]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Top bar — input controls (only shown before extraction) */}
      {!ontologyResult && !isExtracting && (
        <div style={{ padding: '20px 28px 16px', borderBottom: '1px solid #E2E6EE', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 15, color: '#5F6779', fontWeight: 600 }}>Disease Focus:</span>
            <select
              value={diseaseFilter}
              onChange={e => setDiseaseFilter(e.target.value)}
              style={{
                background: '#FFFFFF', border: '1px solid #E2E6EE', borderRadius: 6,
                color: '#0B1437', fontSize: 15, padding: '5px 10px', cursor: 'pointer',
                outline: 'none',
              }}
              data-testid="select-disease-filter"
            >
              {DISEASE_FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>

            <span style={{ fontSize: 15, color: '#5F6779', marginLeft: 'auto' }}>Try sample:</span>
            {Object.entries(SAMPLE_REPORTS).map(([key, r]) => (
              <button
                key={key}
                onClick={() => setInputText(r.text)}
                data-testid={`btn-sample-${key}`}
                style={{
                  background: '#FFFFFF', border: '1px solid #E2E6EE', borderRadius: 6,
                  color: '#5F6779', fontSize: 17, padding: '5px 12px', cursor: 'pointer',
                  transition: 'all 0.2s',
                }}
                onMouseEnter={e => { (e.target as HTMLButtonElement).style.borderColor = '#1153C0'; (e.target as HTMLButtonElement).style.color = '#1153C0'; }}
                onMouseLeave={e => { (e.target as HTMLButtonElement).style.borderColor = '#0B1437'; (e.target as HTMLButtonElement).style.color = '#5F6779'; }}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Two-column panel */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden', gap: 0 }}>

        {/* Left — Raw Input */}
        <div style={{
          width: '48%',
          flexShrink: 0,
          borderRight: '1px solid #E2E6EE',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}>
          <div style={{
            padding: '12px 18px',
            borderBottom: '1px solid #E2E6EE',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexShrink: 0,
          }}>
            <FileText size={13} color="#0E45A0" />
            <span style={{ fontSize: 17, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Raw Input
            </span>
            {isExtracting && (
              <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4, fontSize: 16, color: '#8A5A0B' }}>
                <Loader2 size={10} className="animate-spin" />
                Scanning...
              </span>
            )}
          </div>

          {/* Text input area or monospace display */}
          {!isExtracting && !ontologyResult ? (
            <textarea
              value={inputText}
              onChange={e => setInputText(e.target.value)}
              placeholder="Paste medical report, clinical notes, or research excerpt here..."
              data-testid="textarea-report-input"
              className="font-mono"
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                resize: 'none',
                color: '#5F6779',
                fontSize: 17.5,
                lineHeight: 1.7,
                padding: '16px 18px',
                overflowY: 'auto',
              }}
            />
          ) : (
            <div className="font-mono" style={{
              flex: 1,
              overflowY: 'auto',
              padding: '16px 18px',
              fontSize: 17,
              lineHeight: 1.8,
            }}>
              <HighlightedText text={inputText} lit={litLines} />
            </div>
          )}
        </div>

        {/* Right — Extracted Entities */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{
            padding: '12px 18px',
            borderBottom: '1px solid #E2E6EE',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexShrink: 0,
          }}>
            <Microscope size={13} color="#0E45A0" />
            <span style={{ fontSize: 17, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Extracted Entities
            </span>
            {ontologyResult && (
              <span style={{
                marginLeft: 'auto',
                fontSize: 16,
                background: totalEntities > 0 ? '#E7F7F0' : ontologyHasDiagnosis ? '#F5F7FB' : '#F5F7FB',
                border: `1px solid ${totalEntities > 0 ? '#0A7D5A' : ontologyHasDiagnosis ? '#8A5A0B' : '#C22C2C'}`,
                color: totalEntities > 0 ? '#0A7D5A' : ontologyHasDiagnosis ? '#8A5A0B' : '#C22C2C',
                borderRadius: 12,
                padding: '2px 8px',
                fontWeight: 700,
              }}>
                {totalEntities > 0 ? `${totalEntities} entities` : ontologyHasDiagnosis ? '1 high-level finding' : '0 entities'}
              </span>
            )}
            {isExtracting && (
              <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4, fontSize: 16, color: '#0E45A0' }}>
                <Loader2 size={10} className="animate-spin" />
                Extracting...
              </span>
            )}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px' }}>
            {!isExtracting && !ontologyResult && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12 }}>
                <div style={{
                  width: 56, height: 56, borderRadius: 14,
                  background: '#FFFFFF', border: '1px solid #E2E6EE',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Microscope size={24} color="#5F6779" />
                </div>
                <p style={{ fontSize: 15, color: '#5F6779', textAlign: 'center', maxWidth: 240 }}>
                  Entities will appear here after extraction.
                  <br />Hover over any chip to see its biological role.
                </p>
              </div>
            )}

            {isExtracting && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {allCategories.map(cat => (
                  <div key={cat}>
                    <div style={{ height: 12, width: 100, background: '#E2E6EE', borderRadius: 4, marginBottom: 10, opacity: 0.6 }} />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {[...Array(4)].map((_, i) => (
                        <div key={i} style={{
                          height: 26,
                          width: 60 + i * 15,
                          background: '#E2E6EE',
                          borderRadius: 6,
                          opacity: 0.3 + i * 0.1,
                          animation: 'pulse 1.5s ease-in-out infinite',
                        }} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {ontologyResult && (
              <div>
                {/* Biological summary */}
                {ontologyResult.biological_summary && (
                  <div style={{
                    background: '#E4ECFB',
                    border: '1px solid #E2E6EE',
                    borderRadius: 8,
                    padding: '12px 14px',
                    marginBottom: 18,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                      {ontologyResult.disease_focus && (
                        <span style={{
                          fontSize: 16,
                          fontWeight: 800,
                          background: '#E4ECFB',
                          border: '1px solid #0E45A0',
                          color: '#0E45A0',
                          borderRadius: 12,
                          padding: '2px 8px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em',
                        }}>
                          {ontologyResult.disease_focus}
                        </span>
                      )}
                      {ontologyResult.severity_score !== undefined && (
                        <span style={{
                          fontSize: 16,
                          fontWeight: 700,
                          background: ontologyResult.severity_score >= 7 ? '#F5F7FB' : ontologyResult.severity_score >= 4 ? '#F5F7FB' : '#E7F7F0',
                          border: `1px solid ${ontologyResult.severity_score >= 7 ? '#C22C2C' : ontologyResult.severity_score >= 4 ? '#8A5A0B' : '#0A7D5A'}`,
                          color: ontologyResult.severity_score >= 7 ? '#C22C2C' : ontologyResult.severity_score >= 4 ? '#8A5A0B' : '#0A7D5A',
                          borderRadius: 12,
                          padding: '2px 8px',
                        }}>
                          Severity {ontologyResult.severity_score}/10
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: 17.5, color: '#5F6779', lineHeight: 1.65, margin: 0 }}>
                      {ontologyResult.biological_summary}
                    </p>
                  </div>
                )}

                {allCategories.map(cat => (
                  <CategoryPanel
                    key={cat}
                    category={cat}
                    entities={ontologyResult[cat] || []}
                    visibleCount={visibleCounts[cat] ?? 0}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom bar */}
      <div style={{
        padding: '14px 28px',
        borderTop: '1px solid #E2E6EE',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexShrink: 0,
      }}>
        {error && (
          <span style={{ fontSize: 15, color: '#C22C2C', flex: 1 }}>{error}</span>
        )}

        {!ontologyResult && !isExtracting && (
          <>
            <span style={{ fontSize: 17, color: '#5F6779' }}>
              {inputText.trim() ? `${inputText.trim().split('\n').filter(Boolean).length} lines ready for extraction` : 'Paste or upload a report to begin'}
            </span>
            <button
              onClick={handleExtract}
              disabled={!inputText.trim()}
              data-testid="btn-start-simulation"
              style={{
                marginLeft: 'auto',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 22px',
                borderRadius: 8,
                border: 'none',
                background: inputText.trim() ? '#0E45A0' : '#C2C9D8',
                color: inputText.trim() ? '#FFFFFF' : '#5F6779',
                fontSize: 15,
                fontWeight: 700,
                cursor: inputText.trim() ? 'pointer' : 'not-allowed',
                transition: 'all 0.2s',
                letterSpacing: '0.03em',
              }}
            >
              <Zap size={14} />
              Start Extraction
            </button>
          </>
        )}

        {isExtracting && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
            <Loader2 size={14} color="#0E45A0" className="animate-spin" />
            <span style={{ fontSize: 15, color: '#0E45A0', fontWeight: 600 }}>
              Extracting biological ontology...
            </span>
          </div>
        )}

        {ontologyResult && ontologyValidity?.valid && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} color="#0A7D5A" />
              <span style={{ fontSize: 15, color: '#0A7D5A', fontWeight: 600 }}>
                {totalEntities > 0
                  ? `Ontology extracted — ${totalEntities} entities identified`
                  : 'Ontology extracted — 1 high-level diagnostic finding identified'}
              </span>
            </div>
            <button
              onClick={() => onComplete(ontologyResult)}
              data-testid="btn-continue-stage2"
              style={{
                marginLeft: 'auto',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 22px',
                borderRadius: 8,
                border: 'none',
                background: '#0E45A0',
                color: '#FFFFFF',
                fontSize: 15,
                fontWeight: 700,
                cursor: 'pointer',
                letterSpacing: '0.03em',
              }}
            >
              Continue to Graph Construction
              <ChevronRight size={14} />
            </button>
          </>
        )}

        {ontologyResult && ontologyValidity && !ontologyValidity.valid && (
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }} data-testid="stage1-failed-banner">
            <span style={{ fontSize: 15, color: '#C22C2C', fontWeight: 600, maxWidth: 420, textAlign: 'right' }}>
              {ontologyValidity.reason}
            </span>
            <button
              onClick={handleExtract}
              data-testid="btn-retry-ontology"
              style={{
                background: '#F5F7FB', border: '1px solid #C22C2C', borderRadius: 8,
                color: '#C22C2C', fontSize: 15, fontWeight: 700, padding: '8px 18px', cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Retry Ontology Generation
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Stage 02 — Graph Construction ────────────────────────────────────────────

function Stage02({
  ontologyResult,
  onComplete,
  onInvalid,
}: {
  ontologyResult: OntologyResult;
  onComplete: (result: GraphResult) => void;
  /** Called once per graph build that resolved but produced no usable graph. */
  onInvalid?: (reason: string) => void;
}) {
  const [isBuilding, setIsBuilding] = useState(false);
  const [graphResult, setGraphResult] = useState<GraphResult | null>(null);
  const [error, setError] = useState('');

  const buildGraph = async () => {
    setIsBuilding(true);
    setError('');
    setGraphResult(null);
    try {
      const res = await fetch('/api/simulate/graph', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entities: ontologyResult }),
      });
      if (!res.ok) {
        let errMsg = 'Graph construction failed.';
        try { const b = await res.json(); errMsg = b.error || errMsg; } catch { errMsg = await res.text().catch(() => errMsg); }
        if (errMsg.toLowerCase().includes('api key') || errMsg.toLowerCase().includes('invalid_api_key')) {
          errMsg = 'OpenAI API key is invalid or missing. Please update the OPENAI_API_KEY_KB secret, or go back and use Demo Mode.';
        } else if (res.status === 429) { errMsg = 'OpenAI rate limit reached. Please wait and try again.'; }
        throw new Error(errMsg);
      }
      const data: GraphResult = await res.json();
      setGraphResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Graph construction failed. Please try again.');
    } finally {
      setIsBuilding(false);
    }
  };

  // Auto-start on mount
  useEffect(() => { buildGraph(); }, []);

  const numCommunities = graphResult?.communities?.length || 0;
  // The call resolved, but did it produce a usable graph? See
  // shared/stageValidation.ts — this is what stops a 0-node/0-edge result
  // from reaching "Continue to Parallel Simulation" looking like a success.
  const graphValidity: StageValidity | null = graphResult ? validateGraphResult(graphResult) : null;
  const graphValid = graphValidity?.valid ?? false;
  // What Stage 3 will actually be grounded in if the user continues from
  // here. Graph Construction still shows its own failed state above when
  // invalid (unchanged) — this only decides what downstream disclosure to
  // show, since simulation itself is no longer blocked on an empty graph.
  const groundingLevel: GroundingLevel = resolveGroundingLevel(ontologyResult, graphResult);

  useEffect(() => {
    if (graphValidity && !graphValidity.valid) {
      onInvalid?.(graphValidity.reason ?? 'Graph Construction produced no usable graph.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graphResult]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', position: 'relative' }}>

      {/* Loading overlay */}
      {isBuilding && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 20,
          background: 'rgba(245,247,251,0.94)',
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: 16,
        }}>
          <div style={{ position: 'relative', width: 64, height: 64 }}>
            <div style={{
              position: 'absolute', inset: 0, borderRadius: '50%',
              border: '1px solid #C2C9D8', borderTopColor: '#0E45A0',
              animation: 'spin 1s linear infinite',
            }} />
            <Network size={28} color="#0E45A0" style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)' }} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <p style={{ fontSize: 17, fontWeight: 700, color: '#0B1437', margin: '0 0 4px' }}>Constructing Ontology Graph</p>
            <p style={{ fontSize: 17, color: '#5F6779', margin: 0 }}>Mapping entity relationships from biomedical literature…</p>
          </div>
        </div>
      )}

      {/* Error state */}
      {error && !isBuilding && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 20,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12,
        }}>
          <p style={{ color: '#C22C2C', fontSize: 16 }}>{error}</p>
          <button
            onClick={buildGraph}
            style={{ background: '#FFFFFF', border: '1px solid #10B981', borderRadius: 8, color: '#0A7D5A', fontSize: 15, padding: '8px 20px', cursor: 'pointer' }}
          >Retry</button>
        </div>
      )}

      {/* Interactive Ontology Graph */}
      {graphResult && graphValid && (
        <div style={{ flex: 1, overflow: 'hidden', minHeight: 0 }}>
          <OntologyGraph
            graphResult={graphResult}
            diseaseFocus={ontologyResult.disease_focus || ''}
          />
        </div>
      )}

      {/* Ran without throwing, but produced nothing usable — a distinct state
          from both "still loading" and "genuinely done", not an empty graph
          rendered as if it were real. */}
      {graphResult && !graphValid && !isBuilding && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }} data-testid="stage2-failed-state">
          <div style={{
            width: 56, height: 56, borderRadius: '50%', background: '#F5F7FB',
            border: '1px solid #8A5A0B', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Network size={24} color="#8A5A0B" />
          </div>
          <div style={{ maxWidth: 460, textAlign: 'center' }}>
            <p style={{ fontSize: 17, fontWeight: 700, color: '#0B1437', margin: '0 0 6px' }}>
              Graph Construction produced no usable graph
            </p>
            <p style={{ fontSize: 15.5, color: '#5F6779', margin: 0, lineHeight: 1.6 }}>
              {hasDiagnosisSummary(ontologyResult)
                ? `Ontology Generation found a high-level finding (${ontologyResult.disease_focus || 'this condition'}) but not the granular entities needed to map relationships. Simulation can still proceed using this finding directly.`
                : 'No biological entities were extracted from the input.'}
            </p>
          </div>
          {/* Retrying won't necessarily change the shape the model returns,
              and simulation isn't blocked on this — so no "retry" pressure
              when there's already a usable diagnosis to proceed with. */}
          {!hasDiagnosisSummary(ontologyResult) && (
            <button
              onClick={buildGraph}
              data-testid="btn-retry-graph"
              style={{ background: '#FFFFFF', border: '1px solid #F59E0B', borderRadius: 8, color: '#8A5A0B', fontSize: 15, fontWeight: 700, padding: '8px 20px', cursor: 'pointer' }}
            >
              Retry Graph Construction
            </button>
          )}
        </div>
      )}

      {/* Bottom bar — stats + continue */}
      <div style={{ borderTop: '1px solid #E2E6EE', background: '#F5F7FB', flexShrink: 0, padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 20 }}>
        {graphResult && graphValid && (
          <>
            <div style={{ display: 'flex', gap: 20 }}>
              {[
                { label: 'Nodes', val: graphResult.nodes.length },
                { label: 'Edges', val: graphResult.edges.length },
                { label: 'Communities', val: numCommunities },
              ].map(s => (
                <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ fontSize: 18, fontWeight: 800, color: '#0E45A0', lineHeight: 1 }}>{s.val}</span>
                  <span style={{ fontSize: 16, color: '#5F6779', marginLeft: 2 }}>{s.label}</span>
                </div>
              ))}
            </div>
            {graphResult.graph_summary && (
              <p style={{ fontSize: 16.5, color: '#5F6779', margin: 0, maxWidth: 380, lineHeight: 1.5, fontStyle: 'italic' }}>
                {graphResult.graph_summary}
              </p>
            )}
          </>
        )}
        {graphResult && !graphValid && (
          <span style={{ fontSize: 15, color: '#8A5A0B', fontWeight: 600 }}>
            0 Nodes · 0 Edges — nothing to simulate from
          </span>
        )}
        <div style={{ marginLeft: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
          {/* Graph-optional simulation: an empty/failed graph no longer blocks
              Continue — it's disclosed instead, both here (before the click)
              and later wherever this run's results are shown. */}
          {graphResult && !isBuilding && groundingLevel !== 'graph' && (
            <p
              data-testid="text-grounding-disclosure-stage2"
              style={{ fontSize: 13, color: '#8A5A0B', margin: 0, maxWidth: 380, textAlign: 'right', lineHeight: 1.5 }}
            >
              {GROUNDING_LEVEL_DISCLOSURE[groundingLevel]}
            </p>
          )}
          <button
            onClick={() => graphResult && onComplete(graphResult)}
            disabled={!graphResult || isBuilding}
            data-testid="btn-continue-stage3"
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '9px 22px', borderRadius: 8, border: 'none',
              background: (graphResult && !isBuilding) ? '#0E45A0' : '#C2C9D8',
              color: (graphResult && !isBuilding) ? '#FFFFFF' : '#5F6779',
              fontSize: 15, fontWeight: 700, cursor: (graphResult && !isBuilding) ? 'pointer' : 'not-allowed',
              letterSpacing: '0.03em',
            }}
          >
            Continue to Parallel Simulation
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}


// ── Stage 03 constants ───────────────────────────────────────────────────────

const SPEED_MS = [3000, 1800, 1000, 500, 250];
const CELL_COLORS: Record<string, string> = {
  healthy: '#10B981',
  diseased: '#C22C2C',
  immune: '#1153C0',
  mutating: '#F59E0B',
};
/* Agent-chat message cards. These sit on a DARK card, so the contrast rule
 * inverts: the `-deep` text siblings land near 3:1 on navy and the *vivid*
 * zone tone is the readable one. Cobalt and Violet have no vivid tone bright
 * enough for navy, so `immune` and `molecular` use the -light siblings.
 *
 * Each of the six speaker types also gets its own navy-tinted background:
 * they are told apart by colour alone in a fast-scrolling feed, so a single
 * shared `bg` would make diseased/molecular and healthy/env indistinguishable. */
const MSG_COLORS: Record<string, { bg: string; border: string; label: string }> = {
  diseased:  { bg: '#2D203E', border: '#FF6B6B', label: '#FF6B6B' },
  healthy:   { bg: '#0C2B41', border: '#10B981', label: '#10B981' },
  immune:    { bg: '#1B2851', border: '#7FA3EE', label: '#7FA3EE' },
  mutating:  { bg: '#2C2731', border: '#F59E0B', label: '#F59E0B' },
  molecular: { bg: '#21224F', border: '#A97BE0', label: '#A97BE0' },
  env:       { bg: '#0C2B47', border: '#14B8A6', label: '#14B8A6' },
};
const CH_ACCENTS = ['#C22C2C', '#1153C0', '#10B981'];
const HINT_COLORS: Record<string, string> = { red: '#C22C2C', blue: '#1153C0', green: '#10B981', purple: '#7A2FC0' };

function makeSimCell(id: number, type: SimCell['type'], w: number, h: number): SimCell {
  const s = 0.2 + Math.random() * 0.45;
  const a = Math.random() * Math.PI * 2;
  return { id, x: Math.random() * w, y: Math.random() * h, vx: Math.cos(a) * s, vy: Math.sin(a) * s, type, r: 2.5 + Math.random() * 2.5 };
}

// ── Stage 03 — Parallel Simulation Engine ────────────────────────────────────

function Stage03({
  ontologyResult,
  graphResult,
  onComplete,
  initialProgress,
  onProgress,
}: {
  ontologyResult: OntologyResult;
  /** May be null/empty — Graph Construction is not a prerequisite for Simulation Engine. */
  graphResult: GraphResult | null;
  onComplete: (result: SimResult) => void;
  /** A previously-checkpointed in-progress run to resume from, if one exists. */
  initialProgress?: SimInProgress | null;
  /** Called after every applied round so progress can be checkpointed (debounced upstream). */
  onProgress?: (snapshot: SimInProgress | null) => void;
}) {
  // ── Pay-per-use credits ───────────────────────────────────────────────────
  const credits = useCredits();
  const [showBuyCredits, setShowBuyCredits] = useState(false);
  // A fresh run is gated behind a visible "Unlock — X credits" screen instead
  // of silently charging on mount, the same pattern used for cause/diet/risks
  // (LockedSection). A resumed run (checkpoint already exists) already paid
  // for round 1, so it skips straight past the gate.
  const [startGateOpen, setStartGateOpen] = useState(!initialProgress || initialProgress.round === 0);
  const [startCost, setStartCost] = useState<number | null>(null);
  const [startQuoteId, setStartQuoteId] = useState<string | undefined>(undefined);
  // Distinguishes "still loading" (startCost === null, quoteError === null)
  // from "the server couldn't be reached for a price" (quoteError set) — the
  // latter must NOT fall back to showing/enabling a $0 or guessed price.
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteAttempt, setQuoteAttempt] = useState(0);

  // ── React state (drives rendering) ──────────────────────────────────────────
  const [initialized, setInitialized] = useState(false);
  const [round, setRound] = useState(initialProgress?.round ?? 0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [channels, setChannels] = useState<SimChannelDef[]>(initialProgress?.channels ?? []);
  const [channelMsgs, setChannelMsgs] = useState<Record<string, AgentMsg[]>>(initialProgress?.channelMsgs ?? {});
  const [population, setPopulation] = useState<PopPoint[]>(initialProgress?.population ?? []);
  const [keyEvents, setKeyEvents] = useState<KeyEvt[]>(initialProgress?.keyEvents ?? []);
  const [isFetching, setIsFetching] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [error, setError] = useState('');
  // Round numbers that were estimated deterministically because the model
  // failed for that batch. Tracked so we can be honest without ever showing
  // the raw "400 Failed to generate JSON" to a user.
  const [degradedRounds, setDegradedRounds] = useState<number[]>(initialProgress?.degradedRounds ?? []);
  // What this run is actually grounded in — resolved client-side up front
  // from what Stage 1/2 produced, then reconciled with the server's own
  // resolution (authoritative — see /simulate/rounds) on the first batch.
  const [groundingLevel, setGroundingLevel] = useState<GroundingLevel>(
    initialProgress?.groundingLevel ?? resolveGroundingLevel(ontologyResult, graphResult)
  );

  // ── Max rounds — set from server response; defaults to shared constant ───────
  const maxRoundsRef = useRef(initialProgress?.totalRounds ?? DEFAULT_SIM_TOTAL_ROUNDS);
  const [maxSimRounds, setMaxSimRounds] = useState(initialProgress?.totalRounds ?? DEFAULT_SIM_TOTAL_ROUNDS);

  // ── Mutable refs (no re-render, used by interval / canvas loop) ─────────────
  const roundRef       = useRef(initialProgress?.round ?? 0);
  const popRef         = useRef<PopPoint>(
    initialProgress?.population?.[initialProgress.population.length - 1]
      ?? { round: 0, healthy: 150, diseased: 50, immune: 60, mutating: 10 }
  );
  const channelNamesRef = useRef<string[]>(initialProgress?.channels?.map((c: SimChannelDef) => c.name) ?? []);
  // Set right after the round-1 spend resolves, read immediately after by
  // the `setError(...)` a few lines later — see the overcharge safety net
  // in fetchBatch(). Not React state: it only needs to survive from one
  // synchronous point to the next within the same call.
  const overchargeWarningRef = useRef<string | null>(null);
  const pendingRef     = useRef<any[]>([]);
  const fetchingRef    = useRef(false);
  const intervalRef    = useRef<ReturnType<typeof setInterval> | null>(null);
  const cellsRef       = useRef<SimCell[]>([]);
  const canvasRef      = useRef<HTMLCanvasElement>(null);
  const rafRef         = useRef<number>(0);
  const cW             = useRef(800);
  const cH             = useRef(180);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const msgRefs        = useRef<Record<string, HTMLDivElement | null>>({});

  // ── Init cells from population snapshot ──────────────────────────────────────
  function initCells(pop: PopPoint) {
    const w = cW.current, h = cH.current;
    const cells: SimCell[] = [];
    let id = 0;
    const pairs: [keyof Omit<PopPoint,'round'>, SimCell['type']][] = [
      ['healthy','healthy'],['diseased','diseased'],['immune','immune'],['mutating','mutating'],
    ];
    for (const [key, type] of pairs) {
      const n = Math.min(pop[key] as number, 75);
      for (let i = 0; i < n; i++) cells.push(makeSimCell(id++, type, w, h));
    }
    cellsRef.current = cells;
  }

  // ── Fetch next batch from API ─────────────────────────────────────────────────
  async function fetchBatch(start: number, quoteIdOverride?: string) {
    if (fetchingRef.current || start > maxRoundsRef.current) return;
    // Claim the in-flight flag BEFORE the first `await` (the credit spend
    // call below), not after it resolves. Two near-simultaneous calls to
    // fetchBatch(1) — e.g. a re-render re-firing the same effect — would
    // otherwise both pass the `fetchingRef.current` check above while the
    // first call's spend request is still in flight, double-charging the
    // player for one simulation run.
    fetchingRef.current = true;
    // Pay-per-use credits: the simulation is a paid action, but only once per
    // run — round 1 charges for the whole run up front; later batches within
    // the same run (start > 1) are just continuing something already paid for.
    if (start === 1) {
      // Charged with the same inputs the gate estimated with: `rounds` is
      // already fixed at this point, and `channels` doesn't affect price
      // (see pricing.ts) — this call happens before the server has even
      // responded with the real channel list, so it can't use that count
      // anyway. Keeping this in lockstep with the gate's estimate call is
      // what guarantees the two numbers never diverge.
      // `quoteIdOverride` lets a caller hand fetchBatch a just-minted quote
      // synchronously (e.g. right after a credit purchase) instead of
      // relying on `startQuoteId` state, which wouldn't be visible yet in
      // this same tick.
      const quoteIdToRedeem = quoteIdOverride ?? startQuoteId;
      if (!quoteIdToRedeem) {
        // No live quote to redeem (e.g. the gate's estimate failed, or
        // something tried to start a run without going through it) — refuse
        // rather than falling back to computing and charging a fresh price
        // the patient never saw.
        setError('Price could not be confirmed. Please reopen the start screen and try again.');
        fetchingRef.current = false;
        return;
      }
      const spendResult = await credits.spend(
        'simulation_run',
        `sim-${Date.now()}`,
        { rounds: maxRoundsRef.current, channels: 1 },
        quoteIdToRedeem,
      );
      if (spendResult.status === 'stale_quote') {
        // Nothing was charged. The quote expired or the price changed
        // underneath it — send the user back to the gate for a fresh quote
        // and a fresh confirmation instead of guessing which number to bill.
        setError('The price changed since you started — please confirm the new price to continue.');
        setStartQuoteId(undefined);
        setStartGateOpen(true);
        fetchingRef.current = false;
        return;
      }
      if (spendResult.status === 'insufficient') {
        // Nothing was charged either — the quote is still consumed
        // server-side though, so once the user buys credits we must fetch a
        // fresh quote before retrying rather than reusing this stale one
        // (see the BuyCreditsModal onPurchased handler below).
        setError(`Not enough credits to run the simulation — need ${spendResult.required}, you have ${spendResult.balance}.`);
        setStartQuoteId(undefined);
        setShowBuyCredits(true);
        fetchingRef.current = false;
        return;
      }
      if (spendResult.status === 'error') {
        // Nothing was charged — the request itself failed (network error,
        // server error, or a malformed response we can't trust). A paid
        // action must never proceed on an unconfirmed charge.
        setError(spendResult.message);
        setStartQuoteId(undefined);
        fetchingRef.current = false;
        return;
      }
      overchargeWarningRef.current =
        startCost !== null && spendResult.cost > startCost
          ? `This run cost ${spendResult.cost} credits — more than the ${startCost} shown before you started.`
          : null;
      setStartQuoteId(undefined); // single-use — the server already invalidated it
    }
    setIsFetching(true);
    // Safety net: the gate promised `startCost` credits. If the amount
    // actually charged ever comes back higher (e.g. a future pricing change
    // reintroduces channel-based cost), say so plainly instead of silently
    // letting the patient be charged more than they agreed to.
    setError(overchargeWarningRef.current ?? '');
    try {
      const resp = await fetch('/api/simulate/rounds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          disease_focus: ontologyResult.disease_focus || 'unknown',
          graph_summary: graphResult?.graph_summary || '',
          // Sent so the server resolves the same grounding tier
          // (graph / entities_only / diagnosis_summary / findings_only) that
          // the client already shows, rather than trusting the client's
          // resolution alone.
          node_count: graphResult?.nodes?.length ?? 0,
          edge_count: graphResult?.edges?.length ?? 0,
          has_diagnosis_summary: countOntologyEntities(ontologyResult) === 0 && hasDiagnosisSummary(ontologyResult),
          entity_count: [
            ...(ontologyResult.cell_types || []),
            ...(ontologyResult.molecular_actors || []),
            ...(ontologyResult.environmental_factors || []),
            ...(ontologyResult.motives || []),
            ...(ontologyResult.factual_anchors || []),
          ].length,
          channels: channelNamesRef.current,
          round_start: start,
          batch_size: 3,
          current_population: { ...popRef.current },
        }),
      });
      if (!resp.ok) {
        let errMsg = 'Simulation batch failed.';
        try { const b = await resp.json(); errMsg = b.error || errMsg; } catch { errMsg = await resp.text().catch(() => errMsg); }
        if (errMsg.toLowerCase().includes('api key') || errMsg.toLowerCase().includes('invalid_api_key')) {
          errMsg = 'OpenAI API key is invalid. Please update the OPENAI_API_KEY_KB secret or restart from Demo Mode.';
        } else if (resp.status === 429) { errMsg = 'OpenAI rate limit reached. Simulation paused — please wait a moment.'; }
        throw new Error(errMsg);
      }
      const data = await resp.json();

      if (data.grounding_level) setGroundingLevel(data.grounding_level);
      if (start === 1 && data.channels) {
        // Adopt the server's configured round count on the first batch
        const adopted = adoptServerTotalRounds(data, maxRoundsRef.current);
        maxRoundsRef.current = adopted;
        setMaxSimRounds(adopted);
        setChannels(data.channels);
        channelNamesRef.current = data.channels.map((c: SimChannelDef) => c.name);
        if (data.initial_population) {
          const ip = data.initial_population;
          const p0: PopPoint = { round: 0, healthy: ip.healthy ?? 150, diseased: ip.diseased ?? 50, immune: ip.immune ?? 60, mutating: ip.mutating ?? 10 };
          popRef.current = p0;
          setPopulation([p0]);
          initCells(p0);
        }
      }
      if (Array.isArray(data.rounds)) pendingRef.current.push(...data.rounds);
      if (Array.isArray(data.degraded_rounds) && data.degraded_rounds.length > 0) {
        setDegradedRounds(prev => Array.from(new Set([...prev, ...data.degraded_rounds])));
      }
      setIsBuffering(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch fetch failed. Simulation paused.');
      setIsPlaying(false);
    } finally {
      fetchingRef.current = false;
      setIsFetching(false);
    }
  }

  // ── Apply one pending round ───────────────────────────────────────────────────
  function applyNextRound(): boolean {
    if (pendingRef.current.length === 0) { setIsBuffering(true); return false; }
    setIsBuffering(false);
    const rd = pendingRef.current.shift();
    const nr = rd.roundNum as number;
    roundRef.current = nr;

    // Population delta
    const prev = popRef.current;
    const d = rd.delta || {};
    const np: PopPoint = {
      round: nr,
      healthy:  Math.max(0, (prev.healthy  || 0) + (d.healthy  || 0)),
      diseased: Math.max(0, (prev.diseased || 0) + (d.diseased || 0)),
      immune:   Math.max(0, (prev.immune   || 0) + (d.immune   || 0)),
      mutating: Math.max(0, (prev.mutating || 0) + (d.mutating || 0)),
    };
    popRef.current = np;

    // Update canvas cells
    const cells = cellsRef.current;
    const w = cW.current, h = cH.current;
    let nextId = cells.length;
    const pairs: [string, SimCell['type']][] = [['healthy','healthy'],['diseased','diseased'],['immune','immune'],['mutating','mutating']];
    for (const [key, type] of pairs) {
      const change = d[key] || 0;
      if (change > 0) {
        for (let i = 0; i < Math.min(change, 12); i++) cells.push(makeSimCell(nextId++, type, w, h));
      } else if (change < 0) {
        let rem = Math.min(-change, 12);
        for (let i = cells.length - 1; i >= 0 && rem > 0; i--) {
          if (cells[i].type === type) { cells.splice(i, 1); rem--; }
        }
      }
    }
    if (cells.length > 480) cellsRef.current = cells.slice(-480);

    // React state updates (batched)
    setRound(nr);
    // Keep round 0 (initial) + all rounds up to configured max — never truncate
    setPopulation(prev => [...prev, np].slice(-(maxRoundsRef.current + 1)));
    const msgs = rd.channel_messages || {};
    setChannelMsgs(prev => {
      const next = { ...prev };
      for (const [ch, list] of Object.entries(msgs as Record<string, any[]>)) {
        const stamped: AgentMsg[] = list.map((m, i) => ({ ...m, round: nr, id: `${nr}-${ch}-${i}` }));
        next[ch] = [...(prev[ch] || []), ...stamped].slice(-60);
      }
      return next;
    });
    if (rd.keyEvent) setKeyEvents(prev => [...prev, { round: nr, text: rd.keyEvent }]);

    // Auto-scroll message panels
    setTimeout(() => {
      for (const ch of channelNamesRef.current) {
        const el = msgRefs.current[ch];
        if (el) el.scrollTop = el.scrollHeight;
      }
    }, 50);

    return isFinalRound(nr, maxRoundsRef.current);
  }

  // ── Simulation tick (called from interval) ─────────────────────────────────
  function tick() {
    const done = applyNextRound();
    // Pre-fetch next batch when queue is running low
    if (pendingRef.current.length < 2 && !fetchingRef.current && roundRef.current < maxRoundsRef.current) {
      const nextStart = roundRef.current + pendingRef.current.length + 1;
      if (nextStart <= maxRoundsRef.current) fetchBatch(nextStart);
    }
    if (done) {
      setIsPlaying(false);
      if (intervalRef.current) clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }

  // ── Canvas rAF draw loop ──────────────────────────────────────────────────
  useEffect(() => {
    function draw() {
      const canvas = canvasRef.current;
      if (!canvas) { rafRef.current = requestAnimationFrame(draw); return; }
      const ctx = canvas.getContext('2d');
      if (!ctx) { rafRef.current = requestAnimationFrame(draw); return; }
      const w = cW.current, h = cH.current;
      // Move cells
      for (const c of cellsRef.current) {
        c.x += c.vx; c.y += c.vy;
        if (c.x < c.r || c.x > w - c.r) { c.vx *= -1; c.x = Math.max(c.r, Math.min(w - c.r, c.x)); }
        if (c.y < c.r || c.y > h - c.r) { c.vy *= -1; c.y = Math.max(c.r, Math.min(h - c.r, c.y)); }
      }
      // Draw — use clinical-bg when idle (no rounds applied yet), dark canvas during simulation
      const isIdle = roundRef.current === 0;
      ctx.fillStyle = isIdle ? '#F5F7FB' : '#0B1437';
      ctx.fillRect(0, 0, w, h);
      // Grid lines — only visible against the dark simulation background
      if (!isIdle) {
        ctx.strokeStyle = '#1E2A5E';
        ctx.lineWidth = 0.5;
        for (let x = 0; x < w; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
        for (let y = 0; y < h; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      }
      // Cells
      for (const c of cellsRef.current) {
        const col = CELL_COLORS[c.type] || '#98A0B3';
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fillStyle = col + 'cc';
        ctx.fill();
        // Tiny glow for diseased
        if (c.type === 'diseased') {
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.r + 2, 0, Math.PI * 2);
          ctx.fillStyle = col + '22';
          ctx.fill();
        }
      }
      rafRef.current = requestAnimationFrame(draw);
    }
    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  // ── Measure canvas container ──────────────────────────────────────────────
  useEffect(() => {
    const measure = () => {
      if (canvasContainerRef.current) {
        const r = canvasContainerRef.current.getBoundingClientRect();
        cW.current = Math.floor(r.width) || 800;
        cH.current = Math.floor(r.height) || 180;
        if (canvasRef.current) {
          canvasRef.current.width = cW.current;
          canvasRef.current.height = cH.current;
        }
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (canvasContainerRef.current) ro.observe(canvasContainerRef.current);
    return () => ro.disconnect();
  }, []);

  // ── Auto-init on mount ────────────────────────────────────────────────────
  // Resume from a checkpointed round instead of always starting at 1, so a
  // session drop mid-run doesn't re-generate (and re-pay for) already-applied
  // rounds.
  useEffect(() => {
    if (initialized) return;
    setInitialized(true);
    if (initialProgress && initialProgress.round > 0) {
      initCells(popRef.current);
      if (initialProgress.round < (initialProgress.totalRounds ?? maxRoundsRef.current)) {
        fetchBatch(initialProgress.round + 1);
      }
    }
    // A fresh run waits at the start gate (below) instead of auto-fetching —
    // handleStartSimulation() calls fetchBatch(1) once the user confirms.
  }, []);

  // ── Start-gate cost estimate ─────────────────────────────────────────────
  // Shown before the run starts, i.e. before the server has picked how many
  // channels this simulation will use — so `channels` here is always a
  // guess, never the real value. simulationCost() on the server is defined
  // to depend on `rounds` alone for exactly this reason (see pricing.ts), so
  // this estimate is guaranteed to equal the real charge in fetchBatch()
  // below. The gate copy still reads "starting at" as a hedge in case that
  // pricing contract ever changes.
  useEffect(() => {
    if (!startGateOpen) return;
    let cancelled = false;
    setStartCost(null);
    setStartQuoteId(undefined);
    setQuoteError(null);
    credits.estimate('simulation_run', { rounds: maxRoundsRef.current, channels: 1 }).then((quote) => {
      if (cancelled) return;
      if (!quote) {
        // Fetch failed or the server rejected it — never fall back to a
        // guessed/zero price. Surface it and let the user retry.
        setQuoteError('Could not fetch the price for this simulation.');
        return;
      }
      setStartCost(quote.cost);
      setStartQuoteId(quote.quoteId);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startGateOpen, quoteAttempt]);

  function handleStartSimulation() {
    if (startCost === null || !startQuoteId) return;
    setStartGateOpen(false);
    trackEvent('simulation_started');
    fetchBatch(1);
  }

  // ── Checkpoint progress upstream after every applied round (and once more
  // when the run finishes, to clear the in-progress snapshot) ─────────────────
  useEffect(() => {
    if (!onProgress) return;
    if (round <= 0) return;
    if (round >= maxSimRounds) { onProgress(null); return; }
    onProgress({
      round,
      population,
      channelMsgs,
      keyEvents,
      degradedRounds,
      channels,
      totalRounds: maxSimRounds,
      groundingLevel,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);

  // ── Play / pause / speed interval ────────────────────────────────────────
  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = null;
    if (isPlaying) {
      intervalRef.current = setInterval(tick, SPEED_MS[speed - 1]);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [isPlaying, speed]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handlePlay  = () => setIsPlaying(true);
  const handlePause = () => setIsPlaying(false);
  const handleStep  = () => { if (!isPlaying) tick(); };
  const handleReset = () => {
    setIsPlaying(false);
    if (intervalRef.current) clearInterval(intervalRef.current);
    pendingRef.current = [];
    setRound(0); roundRef.current = 0;
    setPopulation([]); setChannelMsgs({}); setKeyEvents([]);
    setChannels([]);
    setError(''); setDegradedRounds([]);
    channelNamesRef.current = [];
    cellsRef.current = [];
    onProgress?.(null);
    // Restarting is a fresh paid run, not a continuation — route it back
    // through the start gate for a fresh quote and confirmation rather than
    // charging again silently.
    setStartQuoteId(undefined);
    setStartCost(null);
    setStartGateOpen(true);
  };

  // ── Derived ───────────────────────────────────────────────────────────────
  const curPop = population[population.length - 1] ?? { healthy: 0, diseased: 0, immune: 0, mutating: 0 };
  const prevPop = population.length >= 2 ? population[population.length - 2] : null;
  const popTotal = (curPop.healthy || 0) + (curPop.diseased || 0) + (curPop.immune || 0) + (curPop.mutating || 0);
  const isComplete = round >= maxSimRounds;
  const progress = (round / maxSimRounds) * 100;

  if (startGateOpen) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 16, background: '#F5F7FB', padding: 24, textAlign: 'center' }}>
        <div style={{ width: 40, height: 40, borderRadius: '50%', background: '#E7F7F0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Zap size={18} color="#0A7D5A" />
        </div>
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0B1437', margin: 0 }}>Ready to run the disease simulation</h3>
          <p style={{ fontSize: 14, color: '#5F6779', marginTop: 4, maxWidth: 420 }}>
            This runs {maxRoundsRef.current} rounds of the multi-agent simulation and costs more than a single insight unlock
            because it generates a full round-by-round model instead of one static answer. Longer runs cost more.
          </p>
        </div>
        {quoteError ? (
          <>
            <p style={{ fontSize: 13, color: '#C22C2C', margin: 0 }}>{quoteError}</p>
            <button
              onClick={() => setQuoteAttempt((n) => n + 1)}
              data-testid="btn-sim-start-gate-retry"
              style={{
                display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 700, color: '#0B1437',
                background: '#F5F7FB', border: '1px solid #C2C9D8', borderRadius: 10,
                padding: '10px 20px', cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </>
        ) : (
          <button
            onClick={handleStartSimulation}
            disabled={startCost === null || !startQuoteId}
            data-testid="btn-sim-start-gate"
            style={{
              display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 700, color: '#FFFFFF',
              background: startCost === null ? '#5F6779' : '#0E45A0', border: 'none', borderRadius: 10,
              padding: '10px 20px', cursor: startCost === null ? 'default' : 'pointer',
            }}
          >
            {startCost === null ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : null}
            {startCost === null ? 'Preparing simulation…' : CREDITS_ENABLED ? `Start simulation — starting at ${startCost} credit${startCost === 1 ? '' : 's'}` : 'Start simulation'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', background: '#F5F7FB' }}>

      {/* ── Control bar ─────────────────────────────────────────────────────── */}
      <div className="sim-ctrl-bar" style={{
        flexShrink: 0, minHeight: 44,
        background: '#F5F7FB', borderBottom: '1px solid #E2E6EE',
        display: 'flex', alignItems: 'center', gap: 12, padding: '6px 20px',
        flexWrap: 'wrap',
      }}>
        {/* Playback buttons */}
        <div style={{ display: 'flex', gap: 6 }}>
          <button onClick={handleReset} data-testid="btn-sim-reset"
            style={{ ...ctrlBtn, width: 32, height: 32 }} title="Reset">
            <RotateCcw size={13} />
          </button>
          {isPlaying ? (
            <button onClick={handlePause} data-testid="btn-sim-pause"
              style={{ ...ctrlBtn, background: '#E4ECFB', border: '1px solid #0E45A0', color: '#0E45A0' }}>
              <Pause size={14} />
            </button>
          ) : (
            <button onClick={handlePlay} disabled={isComplete || (channels.length === 0)}
              data-testid="btn-sim-play"
              style={{ ...ctrlBtn, background: isComplete || channels.length === 0 ? '#F5F7FB' : '#0E45A0', color: isComplete || channels.length === 0 ? '#5F6779' : '#FFFFFF', border: 'none' }}>
              <Play size={14} />
            </button>
          )}
          <button onClick={handleStep} disabled={isComplete || channels.length === 0}
            data-testid="btn-sim-step"
            style={{ ...ctrlBtn }}>
            <SkipForward size={13} />
          </button>
        </div>

        {/* Divider */}
        <div style={{ width: 1, height: 28, background: '#E2E6EE' }} />

        {/* Speed */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 16, color: '#5F6779', whiteSpace: 'nowrap' }}>Speed</span>
          <input type="range" min={1} max={5} value={speed}
            onChange={e => setSpeed(Number(e.target.value))}
            data-testid="slider-speed"
            style={{ width: 80, accentColor: '#1153C0', cursor: 'pointer' }} />
          <span style={{ fontSize: 17, color: '#0E45A0', fontWeight: 700, minWidth: 12 }}>{speed}×</span>
        </div>

        {/* Permanent grounding disclosure — not just a one-time warning before
            generation. A graph-less run must never look identical to a
            fully-graphed one anywhere it's shown, including mid-run. */}
        {groundingLevel !== 'graph' && (
          <div
            data-testid="text-grounding-disclosure-stage3"
            style={{ marginLeft: 12, fontSize: 14, color: '#8A5A0B', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={GROUNDING_LEVEL_DISCLOSURE[groundingLevel]}
          >
            ⚠ {GROUNDING_LEVEL_DISCLOSURE[groundingLevel]}
          </div>
        )}

        {/* Divider */}
        <div style={{ width: 1, height: 28, background: '#E2E6EE' }} />

        {/* Progress */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: '#0B1437' }}>Round</span>
          <span style={{ fontSize: 18, fontWeight: 900, color: '#0E45A0', lineHeight: 1 }}>{round}</span>
          <span style={{ fontSize: 15, color: '#5F6779' }}>/ {maxSimRounds}</span>
          <div style={{ width: 120, height: 4, background: '#E2E6EE', borderRadius: 4, overflow: 'hidden' }}>
            <div style={{ width: `${progress}%`, height: '100%', background: '#0E45A0', transition: 'width 0.3s' }} />
          </div>
        </div>

        {/* Buffering / fetching indicators */}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          {isBuffering && !isFetching && (
          <span style={{ fontSize: 16, color: '#8A5A0B', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Loader2 size={11} style={{ animation: 'spin 1s linear infinite' }} />
              Waiting for data…
            </span>
          )}
          {isFetching && (
            <span style={{ fontSize: 16, color: '#5F6779', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Loader2 size={11} style={{ animation: 'spin 1s linear infinite' }} />
              Generating rounds {Math.min(round + 1, maxSimRounds)}–{Math.min(round + 3, maxSimRounds)} of {maxSimRounds}…
            </span>
          )}
          {isComplete && (
            <span style={{ fontSize: 17, fontWeight: 700, color: '#0A7D5A', display: 'flex', alignItems: 'center', gap: 4 }}>
              <CheckCircle2 size={13} /> Simulation complete
            </span>
          )}
          {error && <span style={{ fontSize: 16, color: '#C22C2C' }}>{error}</span>}
          {degradedRounds.length > 0 && !error && (
            <span style={{ fontSize: 16, color: '#5F6779' }}>
              {degradedRounds.length} of {maxSimRounds} rounds were estimated rather than modelled.
            </span>
          )}
        </div>
      </div>

      {/* ── Main area: channels + stats panel ───────────────────────────────── */}
      <div className="sim-main-area" style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>

        {/* Channel grid (3 columns) */}
        <div className="sim-channel-grid" style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 0, overflow: 'hidden', minWidth: 0 }}>
          {channels.length === 0 ? (
            <div style={{ gridColumn: '1/-1', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
              <div style={{ position: 'relative', width: 48, height: 48 }}>
                <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '1px solid #C2C9D8', borderTopColor: '#0E45A0', animation: 'spin 1s linear infinite' }} />
                <Activity size={22} color="#0E45A0" style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)' }} />
              </div>
              <div style={{ textAlign: 'center' }}>
                <p style={{ fontSize: 16, fontWeight: 700, color: '#0B1437', margin: '0 0 4px' }}>Initializing Simulation</p>
                <p style={{ fontSize: 17, color: '#5F6779', margin: 0 }}>Configuring microenvironments from disease profile…</p>
              </div>
            </div>
          ) : channels.map((ch, ci) => {
            const accent = HINT_COLORS[ch.colorHint] || CH_ACCENTS[ci] || '#0E45A0';
            const msgs = channelMsgs[ch.name] || [];
            return (
              <div key={ch.name} style={{
                display: 'flex', flexDirection: 'column',
                borderRight: ci < 2 ? '1px solid #E2E6EE' : 'none',
                overflow: 'hidden',
              }}>
                {/* Channel header */}
                <div style={{
                  flexShrink: 0, padding: '10px 14px',
                  background: accent + '10',
                  borderBottom: `1px solid ${accent}40`,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: accent, boxShadow: `0 0 6px ${accent}` }} />
                    <span style={{ fontSize: 15, fontWeight: 800, color: '#0B1437' }}>{ch.name}</span>
                  </div>
                  <p style={{ fontSize: 16, color: '#5F6779', margin: '0 0 6px', lineHeight: 1.4 }}>{ch.description}</p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <Wind size={9} color="#0E45A0" />
                      <span style={{ fontSize: 14, color: '#0E45A0' }}>O₂ {ch.oxygen}%</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <Droplets size={9} color="#C22C2C" />
                      <span style={{ fontSize: 14, color: '#C22C2C' }}>pH {ch.pH}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <Users size={9} color="#5F6779" />
                      <span style={{ fontSize: 14, color: '#5F6779' }}>{ch.density}</span>
                    </div>
                  </div>
                </div>

                {/* Messages */}
                <div
                  ref={el => { msgRefs.current[ch.name] = el; }}
                  style={{ flex: 1, overflowY: 'auto', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 7 }}
                  data-testid={`channel-msgs-${ci}`}
                >
                  {msgs.length === 0 && (
                    <p style={{ fontSize: 16, color: '#5F6779', fontStyle: 'italic', textAlign: 'center', marginTop: 20 }}>
                      Waiting for first round…
                    </p>
                  )}
                  {msgs.map(msg => {
                    const s = MSG_COLORS[msg.cellType] || MSG_COLORS.env;
                    return (
                      <div key={msg.id} style={{
                        background: s.bg,
                        border: `1px solid ${s.border}33`,
                        borderLeft: `3px solid ${s.border}`,
                        borderRadius: 7,
                        padding: '7px 9px',
                        animation: 'fadeIn 0.3s ease',
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                          <span style={{ fontSize: 15, fontWeight: 800, color: s.label, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                            {msg.cellType}
                          </span>
                          <span style={{ fontSize: 16, fontWeight: 700, color: '#C2C9D8' }}>{msg.agent}</span>
                          {/* Slate, not Charcoal: this card is dark, so the dimmer
                              metadata tone has to be the LIGHTER neutral. */}
                          <span style={{ marginLeft: 'auto', fontSize: 15, color: '#98A0B3' }}>R{msg.round}</span>
                        </div>
                        <p style={{ fontSize: 16.5, color: '#C2C9D8', margin: 0, lineHeight: 1.55 }}>{msg.message}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Stats side panel */}
        <div className="sim-stats-panel" style={{
          width: 260, flexShrink: 0,
          borderLeft: '1px solid #E2E6EE',
          background: '#F5F7FB',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}>
          {/* Population counts — total, composition, per-cohort share & delta */}
          <div style={{ padding: '14px 16px', borderBottom: '1px solid #E2E6EE' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
              <p style={{ fontSize: 16, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.07em', margin: 0 }}>Live Population</p>
              <span data-testid="stat-total" style={{ fontSize: 18, fontWeight: 800, color: '#0B1437', fontVariantNumeric: 'tabular-nums' }}>
                {popTotal.toLocaleString()}
              </span>
            </div>

            {/* Composition bar */}
            <div style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', marginBottom: 12, background: '#C2C9D8' }}>
              {([
                ['healthy',  '#10B981'],
                ['diseased', '#C22C2C'],
                ['immune',   '#1153C0'],
                ['mutating', '#F59E0B'],
              ] as [keyof PopPoint, string][]).map(([key, color]) => {
                const pct = popTotal > 0 ? ((curPop[key] as number) / popTotal) * 100 : 0;
                return <div key={key} style={{ width: `${pct}%`, background: color }} />;
              })}
            </div>

            {([
              ['Healthy',  'healthy',  '#10B981'],
              ['Diseased', 'diseased', '#C22C2C'],
              ['Immune',   'immune',   '#1153C0'],
              ['Mutating', 'mutating', '#F59E0B'],
            ] as [string, keyof PopPoint, string][]).map(([label, key, color]) => {
              const count = (curPop[key] as number) ?? 0;
              const share = popTotal > 0 ? (count / popTotal) * 100 : 0;
              const delta = prevPop ? count - ((prevPop[key] as number) ?? 0) : 0;
              const deltaColor = delta > 0 ? '#10B981' : delta < 0 ? '#C22C2C' : '#5F6779';
              return (
                <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0 }} />
                  <span style={{ fontSize: 17, color: '#5F6779', flex: 1 }}>{label}</span>
                  <span style={{ fontSize: 14, color: '#5F6779', fontVariantNumeric: 'tabular-nums', minWidth: 38, textAlign: 'right' }}>
                    {share.toFixed(0)}%
                  </span>
                  <span data-testid={`stat-${key}`} style={{ fontSize: 15, fontWeight: 800, color, lineHeight: 1, fontVariantNumeric: 'tabular-nums', minWidth: 34, textAlign: 'right' }}>
                    {count}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: deltaColor, fontVariantNumeric: 'tabular-nums', minWidth: 34, textAlign: 'right' }}>
                    {delta === 0 ? '—' : `${delta > 0 ? '+' : ''}${delta}`}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Recharts line chart — reserved left gutter so axis labels never clip */}
          <div style={{ flex: 1, padding: '12px 10px 8px', minHeight: 0 }}>
            <p style={{ fontSize: 16, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.07em', margin: '0 0 8px 8px' }}>Population Over Rounds</p>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={population} margin={{ top: 2, right: 10, left: 0, bottom: 0 }}>
                <XAxis dataKey="round" tick={{ fontSize: 14, fill: '#5F6779', fontVariantNumeric: 'tabular-nums' } as any} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 14, fill: '#5F6779', fontVariantNumeric: 'tabular-nums' } as any} tickLine={false} axisLine={false} width={38} />
                <Tooltip
                  contentStyle={{ background: '#FFFFFF', border: '1px solid #E2E6EE', borderRadius: 6, fontSize: 16 }}
                  labelStyle={{ color: '#5F6779' }}
                />
                <Line type="monotone" dataKey="healthy"  stroke="#10B981" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="diseased" stroke="#C22C2C" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="immune"   stroke="#1153C0" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="mutating" stroke="#F59E0B" strokeWidth={1.5} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Milestone history — newest first, scrollable */}
          {keyEvents.length > 0 && (
            <div style={{ padding: '10px 14px', borderTop: '1px solid #E2E6EE', maxHeight: 140, overflowY: 'auto', flexShrink: 0 }}>
              <p style={{ fontSize: 16, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.07em', margin: '0 0 7px' }}>Milestones</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {[...keyEvents].reverse().map((ke, i) => (
                  <div key={`${ke.round}-${i}`} style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                    <span style={{
                      fontSize: 15, fontWeight: 700, color: '#0E45A0',
                      background: '#E4ECFB', borderRadius: 4, padding: '1px 5px', flexShrink: 0,
                      fontVariantNumeric: 'tabular-nums',
                    }}>R{ke.round}</span>
                    <p style={{ fontSize: 16, color: '#5F6779', margin: 0, lineHeight: 1.45 }}>{ke.text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Spatial canvas row ──────────────────────────────────────────────── */}
      <div style={{ flexShrink: 0, height: 185, borderTop: '1px solid #E2E6EE', position: 'relative', overflow: 'hidden' }}>
        {/* Canvas label */}
        <div style={{ position: 'absolute', top: 6, left: 12, zIndex: 5, display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: round === 0 ? '#5F6779' : '#98A0B3', textTransform: 'uppercase', letterSpacing: '0.08em', background: round === 0 ? 'rgba(226,230,238,0.8)' : 'rgba(11,20,55,0.8)', padding: '2px 8px', borderRadius: 4 }}>
            Spatial View — {cellsRef.current.length} cells
          </span>
          <div style={{ display: 'flex', gap: 10 }}>
            {Object.entries(CELL_COLORS).map(([type, color]) => (
              <div key={type} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: color, display: 'inline-block' }} />
                <span style={{ fontSize: 15, color: '#5F6779', textTransform: 'capitalize' }}>{type}</span>
              </div>
            ))}
          </div>
        </div>
        <div ref={canvasContainerRef} style={{ width: '100%', height: '100%' }}>
          <canvas ref={canvasRef} data-testid="sim-spatial-canvas" style={{ display: 'block', width: '100%', height: '100%' }} />
        </div>
      </div>

      {/* ── Footer bar ──────────────────────────────────────────────────────── */}
      <div style={{
        flexShrink: 0, height: 50,
        background: '#F5F7FB', borderTop: '1px solid #E2E6EE',
        display: 'flex', alignItems: 'center', padding: '0 20px', gap: 14,
      }}>
        {/* Latest key event ticker */}
        {keyEvents.length > 0 && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
            <span style={{ fontSize: 15, fontWeight: 700, background: '#E4ECFB', color: '#0E45A0', borderRadius: 4, padding: '2px 7px', flexShrink: 0 }}>
              ⚡ MILESTONE R{keyEvents[keyEvents.length - 1].round}
            </span>
            <span style={{ fontSize: 17, color: '#5F6779', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {keyEvents[keyEvents.length - 1].text}
            </span>
          </div>
        )}
        <div style={{ marginLeft: 'auto' }}>
          <button
            onClick={() => onComplete({ population, keyEvents, channelNames: channelNamesRef.current, degradedRounds, totalRounds: maxRoundsRef.current, groundingLevel })}
            disabled={!isComplete}
            data-testid="btn-generate-report"
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '9px 24px', borderRadius: 8, border: 'none',
              background: isComplete ? '#0E45A0' : '#C2C9D8',
              color: isComplete ? '#FFFFFF' : '#5F6779',
              fontSize: 15, fontWeight: 700, cursor: isComplete ? 'pointer' : 'not-allowed',
              letterSpacing: '0.03em',
            }}
          >
            Generate Report
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {showBuyCredits && (
        <BuyCreditsModal
          onClose={() => setShowBuyCredits(false)}
          onPurchased={async () => {
            credits.refresh();
            setShowBuyCredits(false);
            setError('');
            const startingRound = round + 1 || 1;
            // The quote that hit "insufficient credits" was already
            // consumed server-side (quotes are single-use even on a failed
            // spend) — resuming with it would just bounce off a 409. Mint a
            // fresh one for the same rounds (same price, since the patient
            // already agreed to it before buying more credits) and hand it
            // straight to fetchBatch rather than waiting on state to update.
            if (startingRound === 1) {
              const quote = await credits.estimate('simulation_run', { rounds: maxRoundsRef.current, channels: 1 });
              if (!quote) {
                setError('Could not confirm price after purchase — please reopen the start screen and try again.');
                setStartGateOpen(true);
                return;
              }
              // The patient consented to `startCost`, not to whatever this
              // fresh quote says — pricing could theoretically have changed
              // while the purchase modal was open. Only auto-resume when the
              // new quote matches what they already agreed to; otherwise
              // stop and make them confirm the new number explicitly.
              if (startCost !== null && quote.cost !== startCost) {
                setStartCost(quote.cost);
                setStartQuoteId(quote.quoteId);
                setStartGateOpen(true);
                setError(`The price changed to ${quote.cost} credits — please confirm to continue.`);
                return;
              }
              setStartCost(quote.cost);
              setStartQuoteId(quote.quoteId);
              fetchBatch(1, quote.quoteId);
            } else {
              fetchBatch(startingRound);
            }
          }}
        />
      )}

      <style>{`
        @keyframes spin    { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes fadeIn  { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
      `}</style>
    </div>
  );
}

// Tiny shared button style
const ctrlBtn: React.CSSProperties = {
  width: 34, height: 32,
  background: '#FFFFFF', border: '1px solid #E2E6EE',
  borderRadius: 7, color: '#5F6779',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  cursor: 'pointer', flexShrink: 0,
};

// ── Stage 04 — Report Generation ─────────────────────────────────────────────

const RISK_COLOR = (p: number) => p >= 70 ? '#C22C2C' : p >= 45 ? '#F59E0B' : '#10B981';
const EVIDENCE_STYLE: Record<string, { bg: string; color: string }> = {
  High:     { bg: '#E7F7F0', color: '#0A7D5A' },
  Moderate: { bg: '#F5F7FB', color: '#8A5A0B' },
  Low:      { bg: '#F5F7FB', color: '#C22C2C' },
};

// ── Cancer Stage — real data only, never simulated ──────────────────────────
// A clinical stage may only ever come from the source report's own text
// (extractStagingFromReport, deterministic — no AI call). If the source
// report never stated one, this simulation shows its own modelled extent of
// disease instead, explicitly labelled "Not a clinical stage" — it is never
// dressed up as a real stage. See attached_assets/CANCER-STAGING-SPEC.md.

function StagingCard({ staging, sourceFileName }: { staging: StagingInfo; sourceFileName?: string }) {
  return (
    <div style={{
      background: '#FFFFFF', border: '1px solid #E2E6EE',
      borderLeft: '3px solid #0E45A0', borderRadius: 10, padding: '18px 22px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <span style={{
          fontSize: 11, fontWeight: 800, letterSpacing: '0.03em', textTransform: 'uppercase',
          color: '#0E45A0', background: '#E4ECFB', border: '1px solid #0E45A044',
          borderRadius: 999, padding: '3px 10px',
        }}>From your report</span>
      </div>
      {staging.stage && (
        <p style={{ fontSize: 22, fontWeight: 900, color: '#0B1437', margin: '0 0 6px' }}>{staging.stage}</p>
      )}
      {staging.tnm && (
        <p style={{ fontSize: 14, color: '#5F6779', margin: '0 0 10px', fontWeight: 600 }}>
          T: {staging.tnm.t ?? '—'} &nbsp; N: {staging.tnm.n ?? '—'} &nbsp; M: {staging.tnm.m ?? '—'}
        </p>
      )}
      <blockquote style={{
        margin: '0 0 10px', padding: '10px 14px', background: '#F5F7FB',
        borderLeft: '3px solid #C2C9D8', fontSize: 13.5, fontStyle: 'italic', color: '#5F6779',
      }}>
        "{staging.sourceQuote}"
      </blockquote>
      <p style={{ fontSize: 13, color: '#5F6779', margin: 0 }}>
        Stated in <b>{sourceFileName || 'your report'}</b> — this is your doctor's own finding, not
        something this simulation calculated.
      </p>
    </div>
  );
}

function SimulatedExtentCard({ simResult }: { simResult: SimResult }) {
  const final = simResult.population[simResult.population.length - 1];
  return (
    <div style={{
      background: '#F5F7FB', border: '1px solid #E2E6EE',
      borderLeft: '3px solid #98A0B3', borderRadius: 10, padding: '18px 22px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <span style={{
          fontSize: 11, fontWeight: 800, letterSpacing: '0.03em', textTransform: 'uppercase',
          color: '#5F6779', background: '#E2E6EE', borderRadius: 999, padding: '3px 10px',
        }}>Not a clinical stage</span>
      </div>
      {final && (
        <div style={{ display: 'flex', gap: 24, marginBottom: 14, flexWrap: 'wrap' }}>
          <div>
            <p style={{ fontSize: 11, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', margin: '0 0 4px' }}>
              Diseased cells, final round
            </p>
            <p style={{ fontSize: 18, fontWeight: 800, color: '#0B1437', margin: 0 }}>
              {final.diseased} of {final.healthy + final.diseased + final.immune + final.mutating}
            </p>
          </div>
          <div>
            <p style={{ fontSize: 11, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', margin: '0 0 4px' }}>
              Rounds simulated
            </p>
            <p style={{ fontSize: 18, fontWeight: 800, color: '#0B1437', margin: 0 }}>{simResult.totalRounds}</p>
          </div>
        </div>
      )}
      <p style={{ fontSize: 13.5, color: '#5F6779', margin: '0 0 8px', lineHeight: 1.6 }}>
        Your original report doesn't state a formal cancer stage, and this simulation doesn't
        calculate one — clinical staging (TNM / Stage I-IV) is assigned by your oncologist using
        imaging (tumour size), pathology (lymph node involvement), and scans (distant spread) — data
        this simulation doesn't have access to.
      </p>
      <p style={{ fontSize: 13.5, color: '#5F6779', margin: 0, lineHeight: 1.6 }}>
        What's shown above reflects the simulation's own modelled extent of disease, which is a
        different thing. <b>Ask your doctor what stage applies to your case</b> — they have the
        imaging and pathology results needed to determine it.
      </p>
    </div>
  );
}

function SecHead({ n, title }: { n: string; title: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
      <div style={{
        width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
        background: '#0E45A0',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 15, fontWeight: 800, color: '#FFFFFF',
      }}>{n}</div>
      <h2 style={{ fontSize: 15, fontWeight: 800, color: '#0B1437', margin: 0, letterSpacing: '0.01em' }}>{title}</h2>
      <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg,#C2C9D8,transparent)' }} />
    </div>
  );
}

function Stage04({
  ontologyResult,
  graphResult,
  simResult,
  existingReport,
  onComplete,
  reportId,
  patientName,
  patientAge,
  patientSex,
}: {
  ontologyResult: OntologyResult;
  /** May be null/empty — Report Generation depends only on a completed simulation run. */
  graphResult: GraphResult | null;
  simResult: SimResult;
  existingReport: SimReport | null;
  onComplete: (report: SimReport) => void;
  /** The health report this simulation is based on — used to label the exported PDF with a
   * traceable report ID and to look up the source report's original filename. */
  reportId?: string;
  patientName?: string;
  patientAge?: string;
  patientSex?: string;
}) {
  // Sourced from the completed simulation run itself, not re-derived here —
  // Stage 3 is the one place that actually resolved which tier was used
  // (client resolution reconciled with the server's authoritative answer).
  const groundingLevel: GroundingLevel = simResult.groundingLevel ?? 'graph';
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [report, setReport] = useState<SimReport | null>(existingReport);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const reportRef = useRef<HTMLDivElement>(null);

  const disease = ontologyResult.disease_focus || 'Disease';
  const today = new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });

  // The source report's own text and filename — fetched once so both the
  // on-screen Cancer Stage section and the PDF export can check whether a
  // real clinical stage was ever stated there. A cancer stage is only ever
  // displayed when it was extracted from this text; it is never computed by
  // the simulation. See attached_assets/CANCER-STAGING-SPEC.md.
  const [sourceReport, setSourceReport] = useState<{ fileName?: string; rawText?: string } | null>(null);
  useEffect(() => {
    if (!reportId) { setSourceReport(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}`);
        if (!res.ok) return;
        const row = await res.json();
        if (!cancelled) {
          setSourceReport({ fileName: row?.file_name || undefined, rawText: row?.analysis_raw_text || undefined });
        }
      } catch {
        // Non-critical — the staging section falls back to "not determined"
        // and the PDF export still generates without a source filename.
      }
    })();
    return () => { cancelled = true; };
  }, [reportId]);

  // Deterministic, not a model call — the presence or absence of real
  // staging language in the source text decides which card renders.
  const staging: StagingInfo | null = extractStagingFromReport(sourceReport?.rawText || '');

  // Auto-generate on mount, but only if this stage hasn't already produced a
  // report (e.g. the user navigated away to a later stage and back — the
  // report already exists in the shared store, so re-running it would
  // silently replace a finished report with a fresh regenerating state).
  useEffect(() => { if (!existingReport) generateReport(); }, []);

  async function generateReport() {
    setIsLoading(true); setError('');
    try {
      const res = await fetch('/api/simulate/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          disease_focus: disease,
          population_history: simResult.population,
          key_events: simResult.keyEvents,
          channel_names: simResult.channelNames,
          graph_summary: graphResult?.graph_summary || '',
          biological_summary: ontologyResult.biological_summary || '',
          degraded_rounds: simResult.degradedRounds || [],
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data: SimReport = await res.json();
      setReport(data);
    } catch { setError('Report generation failed. Retry?'); }
    finally { setIsLoading(false); }
  }

  async function downloadPDF() {
    // Guard against double-clicks re-triggering the export.
    if (!report || isExporting) return;
    setIsExporting(true);
    setExportError('');
    try {
      // Data-based export (jsPDF, no DOM screenshot) — see
      // src/lib/exportSimulationReport.ts for why this replaced the previous
      // html2pdf.js screenshot approach, which hung the tab.
      // Source report filename + raw text (for the Cancer Stage section) are
      // reused from the already-fetched sourceReport state, not a fresh
      // lookup — see REPORT-HEADER-FIX.md §2 and CANCER-STAGING-SPEC.md.
      const { exportSimulationReportToPdf } = await import('../lib/exportSimulationReport');
      exportSimulationReportToPdf({
        disease,
        generatedAt: today,
        severityScore: ontologyResult.severity_score,
        ontologyResult,
        simResult,
        report,
        reportId,
        patientName,
        patientAge,
        patientSex,
        sourceReportFileName: sourceReport?.fileName,
        sourceReportRawText: sourceReport?.rawText,
      });
    } catch (e) {
      console.error('PDF export error:', e);
      setExportError("Couldn't generate the PDF. Please try again.");
    } finally { setIsExporting(false); }
  }

  // ── Loading screen ────────────────────────────────────────────────────────
  if (isLoading) return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, background: '#F5F7FB' }}>
      <div style={{ position: 'relative', width: 64, height: 64 }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '1px solid #C2C9D8', borderTopColor: '#0E45A0', animation: 'spin 1s linear infinite' }} />
        <FileText size={28} color="#0E45A0" style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)' }} />
      </div>
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontSize: 17, fontWeight: 700, color: '#0B1437', margin: '0 0 6px' }}>Synthesizing Clinical Report</p>
        <p style={{ fontSize: 17, color: '#5F6779', margin: 0 }}>Analyzing {simResult.totalRounds}-round simulation trajectory…</p>
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', background: '#F5F7FB' }}>

      {/* ── Header toolbar ──────────────────────────────────────────────────── */}
      <div style={{
        flexShrink: 0, height: 52,
        background: '#F5F7FB', borderBottom: '1px solid #E2E6EE',
        display: 'flex', alignItems: 'center', padding: '0 20px', gap: 14,
      }}>
        <FileText size={16} color="#0E45A0" />
        <span style={{ fontSize: 16, fontWeight: 700, color: '#0B1437' }}>Simulation Report — {disease}</span>
        <span style={{ fontSize: 17, color: '#5F6779' }}>{today}</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          {error && (
            <button onClick={generateReport} style={{ ...actionBtn, background: '#F5F7FB', border: '1px solid #C22C2C', color: '#C22C2C' }}>
              Retry
            </button>
          )}
          <button
            onClick={downloadPDF}
            disabled={!report || isExporting}
            data-testid="btn-download-pdf"
            style={{ ...actionBtn, background: report ? '#E4ECFB' : '#F5F7FB', border: '1px solid #E2E6EE', color: report ? '#0E45A0' : '#5F6779' }}
          >
            {isExporting ? <Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} /> : <FileText size={12} />}
            {isExporting ? 'Exporting…' : 'Download PDF'}
          </button>
        </div>
      </div>
      {exportError && (
        <div data-testid="pdf-export-error" style={{
          flexShrink: 0, padding: '8px 20px',
          background: '#F5F7FB', borderBottom: '1px solid #C22C2C',
          fontSize: 15, color: '#C22C2C',
        }}>
          {exportError}
        </div>
      )}

      {/* ── Scrollable report body ───────────────────────────────────────────── */}
      <div className="sim-report-body" style={{ flex: 1, overflowY: 'auto', padding: '28px 40px 20px' }}>
        <div ref={reportRef} style={{ maxWidth: 900, margin: '0 auto' }}>

          {/* Report masthead */}
          <div style={{ marginBottom: 32, paddingBottom: 24, borderBottom: '1px solid #E2E6EE' }}>
            <div className="sim-masthead-row" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
              <div>
                <p style={{ fontSize: 16, fontWeight: 700, color: '#0E45A0', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '0 0 6px' }}>
                  Kritrima Buddhimattā — Disease Simulation Report
                </p>
                <h1 style={{ fontSize: 24, fontWeight: 900, color: '#0B1437', margin: '0 0 6px', lineHeight: 1.2 }}>{disease}</h1>
                <p style={{ fontSize: 17, color: '#5F6779', margin: 0 }}>
                  {simulationMastheadLine(simResult.totalRounds, simResult.channelNames, today)}
                </p>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: 15, color: '#5F6779', marginBottom: 4 }}>SEVERITY SCORE</div>
                <div style={{
                  fontSize: 28, fontWeight: 900, lineHeight: 1,
                  color: (ontologyResult.severity_score ?? 5) >= 7 ? '#C22C2C' : (ontologyResult.severity_score ?? 5) >= 4 ? '#8A5A0B' : '#0A7D5A',
                }}>
                  {ontologyResult.severity_score ?? '—'}<span style={{ fontSize: 16, color: '#5F6779' }}>/10</span>
                </div>
              </div>
            </div>
          </div>

          {/* Permanent disclosure — this report's simulation ran on a
              degraded input tier, and that must stay visible everywhere the
              report is read, not just as a one-time warning before it was
              generated. */}
          {groundingLevel !== 'graph' && (
            <div
              data-testid="text-grounding-disclosure-stage4"
              style={{
                marginBottom: 24, padding: '12px 16px', borderRadius: 8,
                background: '#F5F7FB', border: '1px solid #8A5A0B',
                fontSize: 14, color: '#8A5A0B', lineHeight: 1.6,
              }}
            >
              ⚠ {GROUNDING_LEVEL_DISCLOSURE[groundingLevel]}
            </div>
          )}

          {!report && !error && (
            <div style={{ textAlign: 'center', padding: '40px 0', color: '#5F6779' }}>Generating report…</div>
          )}

          {report && (<>

            {/* § 1 — Executive Summary */}
            <div style={{ marginBottom: 36 }}>
              <SecHead n="1" title="Executive Summary" />
              <div style={{
                background: '#FFFFFF', border: '1px solid #E2E6EE',
                borderLeft: '3px solid #0E45A0',
                borderRadius: 10, padding: '18px 22px',
              }}>
                <p style={{ fontSize: 16, color: '#0B1437', lineHeight: 1.75, margin: 0 }}>{report.executive_summary}</p>
              </div>
            </div>

            {/* § 1b — Cancer Stage: real data only, never simulated. Deterministic
                branch — no model call decides which card renders. */}
            <div style={{ marginBottom: 36 }}>
              <SecHead n="1b" title="Cancer Stage" />
              {staging
                ? <StagingCard staging={staging} sourceFileName={sourceReport?.fileName} />
                : <SimulatedExtentCard simResult={simResult} />}
            </div>

            {/* § 2 — Key Turning Points */}
            <div style={{ marginBottom: 36 }}>
              <SecHead n="2" title="Key Turning Points" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {report.turning_points.map((tp, i) => (
                  <div key={i} style={{
                    background: '#FFFFFF', border: '1px solid #E2E6EE',
                    borderRadius: 10, padding: '14px 18px',
                    display: 'grid', gridTemplateColumns: '56px 1fr', gap: 14,
                  }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{
                        width: 42, height: 42, borderRadius: 8,
                        background: '#E4ECFB',
                        border: '1px solid #0E45A044',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <span style={{ fontSize: 17, color: '#5F6779', fontWeight: 700 }}>RND</span>
                        <span style={{ fontSize: 16, fontWeight: 900, color: '#0E45A0', lineHeight: 1 }}>{tp.round}</span>
                      </div>
                    </div>
                    <div>
                      <p style={{ fontSize: 15, fontWeight: 800, color: '#0B1437', margin: '0 0 6px' }}>{tp.title}</p>
                      <p style={{ fontSize: 17.5, color: '#5F6779', margin: '0 0 8px', lineHeight: 1.6 }}>{tp.biological_explanation}</p>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                        <span style={{
                          fontSize: 15, fontWeight: 700, color: '#0A7D5A',
                          /* Light emerald tint, not navy: this badge sits in a
                             light card and deep-emerald on navy is 3.5:1. */
                          background: '#E7F7F0', border: '1px solid #10B98133',
                          borderRadius: 4, padding: '2px 7px', flexShrink: 0, marginTop: 1,
                        }}>INTERVENTION</span>
                        <p style={{ fontSize: 17, color: '#0A7D5A', margin: 0, lineHeight: 1.5 }}>{tp.intervention}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* § 3 — Trajectory Chart */}
            <div style={{ marginBottom: 36 }}>
              <SecHead n="3" title="Population Trajectory" />
              <div style={{ background: '#FFFFFF', border: '1px solid #E2E6EE', borderRadius: 10, padding: '18px 12px 10px' }}>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={simResult.population} margin={{ top: 4, right: 20, left: -10, bottom: 4 }}>
                    <XAxis dataKey="round" tick={{ fontSize: 16, fill: '#5F6779' }} tickLine={false} axisLine={{ stroke: '#0B1437' }}
                      label={{ value: 'Simulation Round', position: 'insideBottom', offset: -2, fill: '#5F6779', fontSize: 16 }} />
                    <YAxis tick={{ fontSize: 16, fill: '#5F6779' }} tickLine={false} axisLine={false} width={36} />
                    <Tooltip
                      contentStyle={{ background: '#FFFFFF', border: '1px solid #E2E6EE', borderRadius: 8, fontSize: 17 }}
                      labelStyle={{ color: '#5F6779' }}
                    />
                    <Legend wrapperStyle={{ fontSize: 17, paddingTop: 8 }} />
                    {simResult.keyEvents.map(ke => (
                      <ReferenceLine key={ke.round} x={ke.round} stroke="#1153C0" strokeDasharray="3 3" strokeWidth={1}
                        label={{ value: `R${ke.round}`, position: 'top', fill: '#1153C0', fontSize: 17 }} />
                    ))}
                    <Line type="monotone" dataKey="healthy"  stroke="#10B981" strokeWidth={2} dot={false} name="Healthy"  isAnimationActive={false} />
                    <Line type="monotone" dataKey="diseased" stroke="#C22C2C" strokeWidth={2} dot={false} name="Diseased" isAnimationActive={false} />
                    <Line type="monotone" dataKey="immune"   stroke="#1153C0" strokeWidth={2} dot={false} name="Immune"   isAnimationActive={false} />
                    <Line type="monotone" dataKey="mutating" stroke="#F59E0B" strokeWidth={2} dot={false} name="Mutating" isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
                <p style={{ fontSize: 16, color: '#5F6779', textAlign: 'center', margin: '6px 0 0', fontStyle: 'italic' }}>
                  Dashed blue verticals mark key biological events
                </p>
              </div>
            </div>

            {/* § 4 — Risk Assessment */}
            <div style={{ marginBottom: 36 }}>
              <SecHead n="4" title="Risk Assessment" />
              <div style={{ background: '#FFFFFF', border: '1px solid #E2E6EE', borderRadius: 10, padding: '18px 20px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {report.risk_assessment.map((item, i) => (
                    <div key={i} data-testid={`risk-item-${i}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                        <span style={{ fontSize: 15, fontWeight: 700, color: '#0B1437' }}>{item.label}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: 16, color: '#5F6779' }}>Confidence {item.confidence}%</span>
                          <span style={{ fontSize: 17, fontWeight: 900, color: RISK_COLOR(item.probability) }}>
                            {item.probability}%
                          </span>
                        </div>
                      </div>
                      {/* Probability bar */}
                      <div style={{ height: 6, background: '#E2E6EE', borderRadius: 4, overflow: 'hidden', marginBottom: 2 }}>
                        <div style={{
                          width: `${item.probability}%`, height: '100%',
                          background: RISK_COLOR(item.probability),
                          borderRadius: 4, transition: 'width 0.6s ease',
                        }} />
                      </div>
                      {/* Confidence underlay */}
                      <div style={{ height: 2, background: '#E2E6EE', borderRadius: 4, overflow: 'hidden' }}>
                        <div style={{ width: `${item.confidence}%`, height: '100%', background: '#0E45A055', borderRadius: 4 }} />
                      </div>
                    </div>
                  ))}
                </div>
                <p style={{ fontSize: 16, color: '#5F6779', margin: '14px 0 0', fontStyle: 'italic' }}>
                  Coloured bars: probability · Grey underlays: confidence in estimate
                </p>
              </div>
            </div>

            {/* § 5 — Treatment Recommendations */}
            <div style={{ marginBottom: 36 }}>
              <SecHead n="5" title="Treatment Recommendations" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {report.treatment_recommendations.map((tx, i) => {
                  const ev = EVIDENCE_STYLE[tx.evidence_level] || EVIDENCE_STYLE.Moderate;
                  return (
                    <div key={i} style={{
                      background: '#FFFFFF', border: '1px solid #E2E6EE',
                      borderRadius: 10, padding: '16px 18px',
                      display: 'grid', gridTemplateColumns: '42px 1fr', gap: 14,
                    }} data-testid={`treatment-${i}`}>
                      <div style={{
                        width: 42, height: 42, borderRadius: 10,
                        background: tx.rank === 1 ? '#0E45A0' : '#E4ECFB',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                      }}>
                        <span style={{ fontSize: 17, color: tx.rank === 1 ? '#FFFFFF' : '#5F6779', fontWeight: 700 }}>RANK</span>
                        <span style={{ fontSize: 18, fontWeight: 900, color: tx.rank === 1 ? '#FFFFFF' : '#5F6779', lineHeight: 1 }}>#{tx.rank}</span>
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                          <span style={{ fontSize: 16, fontWeight: 800, color: '#0B1437' }}>{tx.name}</span>
                          <span style={{
                            fontSize: 15, fontWeight: 700,
                            background: ev.bg, color: ev.color,
                            border: `1px solid ${ev.color}44`,
                            borderRadius: 5, padding: '2px 7px',
                            textTransform: 'uppercase', letterSpacing: '0.06em',
                          }}>{tx.evidence_level} evidence</span>
                        </div>
                        <p style={{ fontSize: 17.5, color: '#5F6779', margin: '0 0 6px', lineHeight: 1.65 }}>{tx.rationale}</p>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span style={{ fontSize: 16, fontWeight: 700, color: '#0A7D5A' }}>↑ Predicted impact:</span>
                          <span style={{ fontSize: 16.5, color: '#0A7D5A' }}>{tx.predicted_impact}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* § 6 — Confidence Signals */}
            <div style={{ marginBottom: 20 }}>
              <SecHead n="6" title="Confidence Signals" />
              <div style={{ background: '#FFFFFF', border: '1px solid #E2E6EE', borderRadius: 10, padding: '18px 20px' }}>
                <div className="sim-confidence-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  {report.confidence_signals.map((sig, i) => (
                    <div key={i} style={{
                      background: '#F5F7FB', border: '1px solid #E2E6EE',
                      borderLeft: `3px solid ${sig.stability === 'stable' ? '#10B981' : '#F59E0B'}`,
                      borderRadius: 8, padding: '10px 14px',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 5 }}>
                        <span style={{
                          fontSize: 15, fontWeight: 700,
                          color: sig.stability === 'stable' ? '#0A7D5A' : '#8A5A0B',
                          background: sig.stability === 'stable' ? '#E7F7F0' : '#F5F7FB',
                          border: `1px solid ${sig.stability === 'stable' ? '#0A7D5A44' : '#8A5A0B44'}`,
                          borderRadius: 4, padding: '1px 6px', textTransform: 'uppercase', letterSpacing: '0.06em',
                        }}>{sig.stability}</span>
                      </div>
                      <p style={{ fontSize: 17, color: '#0B1437', margin: '0 0 4px', fontWeight: 600, lineHeight: 1.4 }}>{sig.finding}</p>
                      {sig.assumption && (
                        <p style={{ fontSize: 16, color: '#5F6779', margin: 0, fontStyle: 'italic', lineHeight: 1.4 }}>
                          Assumes: {sig.assumption}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                {report.parallel_runs_note && (
                  <p style={{ fontSize: 16.5, color: '#5F6779', margin: '14px 0 0', fontStyle: 'italic', textAlign: 'center' }}>
                    {report.parallel_runs_note}
                  </p>
                )}
              </div>
            </div>

            {/* Footer note */}
            <div style={{ borderTop: '1px solid #E2E6EE', paddingTop: 16, marginTop: 8 }}>
              <p style={{ fontSize: 16, color: '#5F6779', margin: 0, lineHeight: 1.6, textAlign: 'center' }}>
                <strong style={{ color: '#5F6779' }}>Disclaimer:</strong> This report is generated by an AI simulation model and is for research and educational purposes only.
                It does not constitute medical advice. Always consult a qualified healthcare professional for clinical decisions.
              </p>
            </div>

          </>)}
        </div>
      </div>

      {/* ── Footer bar ───────────────────────────────────────────────────────── */}
      <div style={{
        flexShrink: 0, height: 52,
        background: '#F5F7FB', borderTop: '1px solid #E2E6EE',
        display: 'flex', alignItems: 'center', padding: '0 20px',
      }}>
        <div style={{ marginLeft: 'auto' }}>
          <button
            onClick={() => { if (report) { trackEvent('simulation_report_generated'); onComplete(report); } }}
            disabled={!report}
            data-testid="btn-interrogate"
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '9px 24px', borderRadius: 8, border: 'none',
              background: report ? '#0E45A0' : '#C2C9D8',
              color: report ? '#FFFFFF' : '#5F6779',
              fontSize: 15, fontWeight: 700,
              cursor: report ? 'pointer' : 'not-allowed',
            }}
          >
            Interrogate the Simulation
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <style>{`@keyframes spin { from{transform:rotate(0deg)}to{transform:rotate(360deg)} }`}</style>
    </div>
  );
}

const actionBtn: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6,
  padding: '6px 14px', borderRadius: 7, fontSize: 17, fontWeight: 600,
  cursor: 'pointer', flexShrink: 0,
};

// ── Stage 05 helpers ──────────────────────────────────────────────────────────

const SUGGESTED_QS: Record<string, string[]> = {
  cell_types_diseased:  ['Why did you begin proliferating?', 'How did you evade T-cell detection?', 'What would have stopped your expansion?', 'Describe your most dangerous moment.'],
  cell_types_immune:    ['When did you first detect the threat?', 'Why couldn\'t you eliminate the disease?', 'What signals exhausted you?', 'What intervention would have strengthened you?'],
  cell_types_healthy:   ['When did you start losing ground?', 'How did the diseased cells pressure you?', 'What would have helped you survive?', 'What did you sense in the final rounds?'],
  cell_types_mutating:  ['When did you begin to change?', 'What triggered your transformation?', 'Could your mutation have been reversed?', 'Which signals influenced your fate?'],
  molecular_actors:     ['Which cells did you target first?', 'When were you most active?', 'How did you alter the disease trajectory?', 'What blocked your signalling?'],
  environmental_factors:['How did you affect nearby cells?', 'When did your influence peak?', 'Which cell type was most vulnerable to you?', 'How did you interact with the immune response?'],
  'report-agent':       ['What was the most pivotal turning point?', 'Which treatment would have had the greatest impact?', 'How close was the immune system to winning?', 'What does the full simulation trajectory tell us?'],
  default:              ['What was your role in this simulation?', 'What was your most critical decision?', 'How did you interact with other agents?', 'What would have changed your outcome?'],
};

function getAgentColor(agent: SimAgent): string {
  if (agent.isReportAgent) return '#C22C2C';
  const map: Record<string, string> = {
    cell_types_diseased: '#C22C2C', cell_types_immune: '#1153C0',
    cell_types_healthy: '#10B981', cell_types_mutating: '#F59E0B',
    molecular_actors: '#F59E0B', environmental_factors: '#C22C2C',
    motives: '#10B981', factual_anchors: '#5F6779',
  };
  const key = agent.subcategory ? `${agent.category}_${agent.subcategory}` : agent.category;
  return map[key] || map[agent.category] || '#0E45A0';
}

function getAgentSuggestions(agent: SimAgent): string[] {
  if (agent.isReportAgent) return SUGGESTED_QS['report-agent'];
  const key = agent.subcategory ? `${agent.category}_${agent.subcategory}` : agent.category;
  return SUGGESTED_QS[key] || SUGGESTED_QS.default;
}

const ONTOLOGY_AGENT_CATEGORIES = ['cell_types', 'molecular_actors', 'environmental_factors', 'motives', 'factual_anchors'] as const;

/**
 * Interrogate AI has one required agent (Report Agent) plus up to 5 "cast
 * members" drawn from whatever the pipeline actually produced. Graph
 * Construction is the richest source (nodes carry importance ranking), but
 * it's a side-branch visualization, not a prerequisite — when it's empty,
 * fall back to the raw ontology entities, and finally to a single agent
 * representing the diagnosis-level finding, so this stage never needs a
 * graph to have something to interrogate.
 */
function buildAgentList(graphResult: GraphResult | null, ontologyResult: OntologyResult): SimAgent[] {
  const top: Omit<SimAgent, 'isReportAgent'>[] = [];

  if (graphResult && graphResult.nodes?.length > 0) {
    const sorted = [...graphResult.nodes].sort((a, b) => (b.importance || 0) - (a.importance || 0));
    top.push(...sorted.slice(0, 5).map(n => ({
      id: n.id as string,
      name: n.id as string,
      role: n.role || 'Biological entity',
      category: n.category || 'cell_types',
      subcategory: n.subcategory,
    })));
  } else {
    const entities = ONTOLOGY_AGENT_CATEGORIES.flatMap(cat =>
      (ontologyResult[cat] || []).map(e => ({ ...e, category: cat }))
    ).sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0));
    top.push(...entities.slice(0, 5).map(e => ({
      id: e.name,
      name: e.name,
      role: e.role || 'Biological entity',
      category: e.category,
      subcategory: e.subcategory,
    })));
  }

  if (top.length === 0 && hasDiagnosisSummary(ontologyResult)) {
    top.push({
      id: 'diagnosis-summary',
      name: ontologyResult.disease_focus || 'Diagnostic Finding',
      role: ontologyResult.biological_summary || 'High-level diagnostic finding from this report.',
      category: 'system',
    });
  }

  return [
    ...top.map(a => ({ ...a, isReportAgent: false })),
    {
      id: 'report-agent',
      name: 'Report Agent',
      role: 'Omniscient meta-narrator of the full simulation',
      category: 'system',
      isReportAgent: true,
    },
  ];
}

// ── Stage 05 — Deep Interaction ───────────────────────────────────────────────

function Stage05({
  ontologyResult,
  graphResult,
  simResult,
  simReport,
  messages,
  setMessages,
}: {
  ontologyResult: OntologyResult;
  /** May be null/empty — Interrogate AI falls back to ontology entities or the diagnosis summary. */
  graphResult: GraphResult | null;
  simResult: SimResult;
  simReport: SimReport;
  /** Lifted to the shared store (rather than local state) so chat history survives a session drop. */
  messages: Record<string, ChatMsg[]>;
  setMessages: (h: Record<string, ChatMsg[]> | ((prev: Record<string, ChatMsg[]>) => Record<string, ChatMsg[]>)) => void;
}) {
  const [selectedAgent, setSelectedAgent] = useState<SimAgent | null>(null);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const credits = useCredits();
  const [showBuyCredits, setShowBuyCredits] = useState(false);
  const [chargeError, setChargeError] = useState<string | null>(null);
  // Holds the question (and a referenceId stable across retries) for a send
  // that failed to charge — set on 'insufficient'/'error' and replayed by
  // the Retry button/buy-credits flow regardless of whether the question
  // came from the text field or a suggestion chip.
  const failedSendRef = useRef<{ question: string; referenceId: string } | null>(null);

  const agents = buildAgentList(graphResult, ontologyResult);

  useEffect(() => {
    if (!selectedAgent && agents.length > 0) setSelectedAgent(agents[0]);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const curId = selectedAgent?.id ?? '';
  const curMsgs: ChatMsg[] = messages[curId] || [];
  const suggestions = selectedAgent ? getAgentSuggestions(selectedAgent) : [];

  function buildSimCtx() {
    return {
      disease: ontologyResult.disease_focus,
      graph_summary: graphResult?.graph_summary,
      population_history: simResult.population,
      key_events: simResult.keyEvents,
      initial_population: simResult.population[0],
      final_population: simResult.population[simResult.population.length - 1],
      channel_names: simResult.channelNames,
      executive_summary: simReport.executive_summary,
      turning_points: simReport.turning_points.slice(0, 4),
      top_risks: simReport.risk_assessment.slice(0, 3).map(r => `${r.label}: ${r.probability}%`),
      top_treatment: simReport.treatment_recommendations[0]?.name,
    };
  }

  async function sendMessage(question: string) {
    if (!question.trim() || !selectedAgent || isSending) return;
    // Pay-per-use credits: each interrogate question is a small paid action.
    // Deducted before the AI call is made — an insufficient balance blocks
    // sending rather than running the (paid) call and failing to bill for it.
    setChargeError(null);
    // Reuse the same referenceId across retries of the same failed attempt
    // (rather than minting a fresh one) so the server can recognize a retry
    // and replay its result instead of charging twice if the earlier
    // request's debit actually landed but its response was lost.
    const referenceId =
      failedSendRef.current?.question === question ? failedSendRef.current.referenceId : `chat-${crypto.randomUUID()}`;
    const spendResult = await credits.spend('interrogate_chat', referenceId);
    if (spendResult.status === 'insufficient') {
      // Genuinely out of credits — send the patient to buy more.
      failedSendRef.current = null;
      setPendingQuestion(question);
      setShowBuyCredits(true);
      return;
    }
    if (spendResult.status !== 'ok') {
      // 'error' (and the defensive 'stale_quote' case, which a flat-cost
      // action without a quoteId shouldn't hit) — this isn't a "buy more
      // credits" situation, it's a transient network/server failure. Retain
      // the question + referenceId so Retry replays the exact same charge
      // attempt (idempotent server-side) rather than a fresh, possibly
      // duplicate one.
      failedSendRef.current = { question, referenceId };
      setChargeError(
        spendResult.status === 'error'
          ? spendResult.message
          : 'The price changed — please try again.',
      );
      return;
    }
    failedSendRef.current = null;
    const agentId = selectedAgent.id;
    const uid = `u-${Date.now()}`;
    setMessages(prev => ({ ...prev, [agentId]: [...(prev[agentId] || []), { id: uid, role: 'user', content: question }] }));
    setInput('');
    setIsSending(true);
    try {
      const history = (messages[agentId] || []).slice(-8);
      const resp = await fetch('/api/simulate/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agent_id: agentId,
          agent_name: selectedAgent.name,
          agent_role: selectedAgent.role,
          agent_category: selectedAgent.category,
          disease_focus: ontologyResult.disease_focus || 'disease',
          question,
          conversation_history: history,
          simulation_context: buildSimCtx(),
        }),
      });
      if (!resp.ok) throw new Error('API error');
      const { response } = await resp.json();
      setMessages(prev => ({ ...prev, [agentId]: [...(prev[agentId] || []), { id: `a-${Date.now()}`, role: 'agent', content: response }] }));
    } catch {
      setMessages(prev => ({ ...prev, [agentId]: [...(prev[agentId] || []), { id: `e-${Date.now()}`, role: 'agent', content: 'Sorry — I couldn\'t respond. Please try again.' }] }));
    } finally {
      setIsSending(false);
    }
  }

  const accentColor = selectedAgent ? getAgentColor(selectedAgent) : '#1153C0';
  const groundingLevel: GroundingLevel = simResult.groundingLevel ?? 'graph';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', background: '#F5F7FB' }}>
      {groundingLevel !== 'graph' && (
        <div
          data-testid="text-grounding-disclosure-stage5"
          style={{
            flexShrink: 0, padding: '8px 16px', background: '#F5F7FB', borderBottom: '1px solid #8A5A0B',
            fontSize: 13.5, color: '#8A5A0B', lineHeight: 1.5,
          }}
        >
          ⚠ {GROUNDING_LEVEL_DISCLOSURE[groundingLevel]}
        </div>
      )}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

      {/* ── Left: Agent Picker ────────────────────────────────────────────── */}
      <div className="sim-agent-picker" style={{
        width: 240, flexShrink: 0,
        borderRight: '1px solid #E2E6EE',
        background: '#F5F7FB',
        display: 'flex', flexDirection: 'column', overflow: 'hidden',
      }}>
        <div style={{ padding: '14px 16px 10px', borderBottom: '1px solid #E2E6EE' }}>
          <p style={{ fontSize: 16, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.08em', margin: 0 }}>
            Active Agents
          </p>
          <p style={{ fontSize: 16, color: '#5F6779', margin: '3px 0 0' }}>{agents.length - 1} cell agents + meta</p>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {agents.map((agent, i) => {
            const color = getAgentColor(agent);
            const isSelected = selectedAgent?.id === agent.id;
            const isSep = i === agents.length - 2; // separator before ReportAgent
            return (
              <div key={agent.id}>
                {isSep && <div style={{ height: 1, background: '#E2E6EE', margin: '6px 4px' }} />}
                <button
                  onClick={() => setSelectedAgent(agent)}
                  data-testid={`agent-pick-${i}`}
                  style={{
                    width: '100%', textAlign: 'left', padding: 0, border: 'none', cursor: 'pointer',
                    background: 'none',
                  }}
                >
                  <div style={{
                    display: 'flex', alignItems: 'stretch',
                    background: isSelected ? (agent.isReportAgent ? '#E4ECFB' : '#F5F7FB') : 'transparent',
                    border: `1px solid ${isSelected ? color + '66' : 'transparent'}`,
                    borderRadius: 9, overflow: 'hidden',
                    transition: 'all 0.15s',
                  }}>
                    {/* Color stripe */}
                    <div style={{
                      width: 4, flexShrink: 0,
                      background: agent.isReportAgent
                        ? '#0E45A0'
                        : color,
                    }} />
                    <div style={{ padding: '9px 10px', flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                        {agent.isReportAgent
                          ? <Bot size={11} color="#C22C2C" />
                          : <div style={{ width: 7, height: 7, borderRadius: '50%', background: color, flexShrink: 0 }} />}
                        <span style={{ fontSize: 17, fontWeight: 700, color: isSelected ? '#0B1437' : '#5F6779', lineHeight: 1.2, wordBreak: 'break-word' }}>
                          {agent.name.length > 22 ? agent.name.slice(0, 20) + '…' : agent.name}
                        </span>
                      </div>
                      <p style={{ fontSize: 15.5, color: '#5F6779', margin: 0, lineHeight: 1.4 }}>
                        {agent.role.length > 50 ? agent.role.slice(0, 48) + '…' : agent.role}
                      </p>
                      {agent.isReportAgent && (
                        <span style={{ display: 'inline-block', marginTop: 4, fontSize: 17, fontWeight: 700, color: '#C22C2C', background: '#F5F7FB', border: '1px solid #C22C2C44', borderRadius: 4, padding: '1px 5px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                          META-AGENT
                        </span>
                      )}
                      {messages[agent.id]?.length > 0 && (
                        <span style={{ display: 'inline-block', marginTop: 4, marginLeft: agent.isReportAgent ? 4 : 0, fontSize: 17, color: '#5F6779' }}>
                          {Math.ceil(messages[agent.id].length / 2)} exchange{Math.ceil(messages[agent.id].length / 2) !== 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              </div>
            );
          })}
        </div>
        <div style={{ padding: '10px 14px', borderTop: '1px solid #E2E6EE' }}>
          <p style={{ fontSize: 15, color: '#5F6779', margin: 0, lineHeight: 1.5 }}>
            Each agent answers from its own perspective. Report Agent has full simulation context.
          </p>
        </div>
      </div>

      {/* ── Right: Chat Interface ─────────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        {/* Chat header */}
        {selectedAgent && (
          <div style={{
            flexShrink: 0, padding: '12px 20px',
            background: '#F5F7FB', borderBottom: `1px solid ${accentColor}33`,
            display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <div style={{
              width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
              background: selectedAgent.isReportAgent ? '#E4ECFB' : accentColor + '22',
              border: `1.5px solid ${accentColor}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {selectedAgent.isReportAgent
                ? <Bot size={16} color="#C22C2C" />
                : <div style={{ width: 12, height: 12, borderRadius: '50%', background: accentColor }} />}
            </div>
            <div>
              <p style={{ fontSize: 16, fontWeight: 800, color: '#0B1437', margin: 0 }}>{selectedAgent.name}</p>
              <p style={{ fontSize: 16, color: '#5F6779', margin: 0 }}>{selectedAgent.role}</p>
            </div>
            {curMsgs.length > 0 && (
              <button
                onClick={() => setMessages(prev => ({ ...prev, [curId]: [] }))}
                style={{ marginLeft: 'auto', background: 'none', border: '1px solid #E2E6EE', borderRadius: 6, color: '#5F6779', fontSize: 16, padding: '4px 10px', cursor: 'pointer' }}
              >
                Clear
              </button>
            )}
          </div>
        )}

        {/* Message history */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {curMsgs.length === 0 && selectedAgent && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 14, opacity: 0.7 }}>
              <MessageCircle size={40} color="#0B1437" />
              <div style={{ textAlign: 'center' }}>
                <p style={{ fontSize: 16, fontWeight: 700, color: '#5F6779', margin: '0 0 5px' }}>
                  Ask {selectedAgent.isReportAgent ? 'the Report Agent' : selectedAgent.name} a question
                </p>
                <p style={{ fontSize: 17, color: '#5F6779', margin: 0 }}>Use the suggested questions below, or write your own.</p>
              </div>
            </div>
          )}
          {curMsgs.map(msg => (
            <div key={msg.id} style={{
              display: 'flex',
              justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
              animation: 'fadeIn 0.2s ease',
            }}>
              {msg.role === 'agent' && (
                <div style={{
                  width: 26, height: 26, borderRadius: '50%', flexShrink: 0, marginRight: 8, marginTop: 2,
                  background: selectedAgent?.isReportAgent ? '#E4ECFB' : accentColor + '22',
                  border: `1px solid ${accentColor}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {selectedAgent?.isReportAgent
                    ? <Bot size={11} color="#C22C2C" />
                    : <div style={{ width: 8, height: 8, borderRadius: '50%', background: accentColor }} />}
                </div>
              )}
              <div style={{
                maxWidth: '70%',
                padding: '10px 14px',
                borderRadius: msg.role === 'user' ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                background: msg.role === 'user' ? '#0E45A0' : '#FFFFFF',
                border: msg.role === 'user' ? '1px solid #0E45A0' : `1px solid ${accentColor}22`,
                borderLeft: msg.role === 'agent' ? `3px solid ${accentColor}` : undefined,
              }}>
                <p style={{ fontSize: 15.5, color: msg.role === 'user' ? '#FFFFFF' : '#0B1437', margin: 0, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                  {msg.content}
                </p>
              </div>
              {msg.role === 'user' && (
                <div style={{
                  width: 26, height: 26, borderRadius: '50%', flexShrink: 0, marginLeft: 8, marginTop: 2,
                  background: '#0E45A0', border: '1px solid #0E45A044',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <UserIcon size={12} color="#FFFFFF" />
                </div>
              )}
            </div>
          ))}

          {/* Typing indicator */}
          {isSending && (
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, animation: 'fadeIn 0.2s ease' }}>
              <div style={{
                width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
                background: accentColor + '22', border: `1px solid ${accentColor}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: accentColor }} />
              </div>
              <div style={{ background: '#FFFFFF', border: `1px solid ${accentColor}22`, borderLeft: `3px solid ${accentColor}`, borderRadius: '14px 14px 14px 4px', padding: '12px 16px', display: 'flex', gap: 5, alignItems: 'center' }}>
                {[0, 0.2, 0.4].map((delay, i) => (
                  <div key={i} style={{
                    width: 6, height: 6, borderRadius: '50%',
                    background: accentColor,
                    animation: `typingBounce 1s ease-in-out ${delay}s infinite`,
                  }} />
                ))}
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Suggested questions */}
        <div style={{ flexShrink: 0, padding: '10px 20px 0', borderTop: '1px solid #E2E6EE' }}>
          <p style={{ fontSize: 15, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.07em', margin: '0 0 8px' }}>Suggested</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {suggestions.map(q => (
              <button
                key={q}
                onClick={() => !isSending && sendMessage(q)}
                disabled={isSending}
                style={{
                  background: '#FFFFFF', border: `1px solid ${accentColor}33`,
                  borderRadius: 20, padding: '5px 12px',
                  fontSize: 16.5, color: '#5F6779', cursor: isSending ? 'not-allowed' : 'pointer',
                  transition: 'all 0.15s',
                }}
                data-testid={`suggest-q-${q.slice(0, 10)}`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {chargeError && (
          <div
            data-testid="text-chat-charge-error"
            style={{
              flexShrink: 0, margin: '10px 20px 0', padding: '8px 12px',
              background: '#F5F7FB', border: '1px solid #FF6B6B', borderRadius: 8,
              fontSize: 14, color: '#C22C2C', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
            }}
          >
            <span>{chargeError} It's safe to retry — you won't be charged twice.</span>
            <button
              onClick={() => failedSendRef.current && sendMessage(failedSendRef.current.question)}
              data-testid="btn-retry-chat-charge"
              style={{
                flexShrink: 0, background: 'transparent', border: '1px solid #C22C2C',
                borderRadius: 6, padding: '3px 10px', fontSize: 13, color: '#C22C2C', cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        )}

        {/* Text input */}
        <div style={{ flexShrink: 0, padding: '12px 20px', display: 'flex', gap: 10, alignItems: 'center' }}>
          <input
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(input); } }}
            placeholder={selectedAgent ? `Ask ${selectedAgent.isReportAgent ? 'Report Agent' : selectedAgent.name}…` : 'Select an agent first…'}
            disabled={!selectedAgent || isSending}
            data-testid="chat-input"
            style={{
              flex: 1, background: '#FFFFFF', border: `1px solid ${input.trim() ? accentColor + '66' : '#E2E6EE'}`,
              borderRadius: 10, padding: '10px 16px', fontSize: 15.5,
              color: '#0B1437', outline: 'none',
              transition: 'border-color 0.2s',
            }}
          />
          <button
            onClick={() => sendMessage(input)}
            disabled={!input.trim() || !selectedAgent || isSending}
            data-testid="btn-send"
            style={{
              width: 40, height: 40, borderRadius: 10, border: 'none', flexShrink: 0,
              background: input.trim() && !isSending ? '#0E45A0' : '#5F6779',
              color: '#FFFFFF', cursor: input.trim() && !isSending ? 'pointer' : 'not-allowed',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            {isSending ? <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={15} />}
          </button>
        </div>
      </div>
      </div>

      {showBuyCredits && (
        <BuyCreditsModal
          onClose={() => { setShowBuyCredits(false); setPendingQuestion(null); }}
          onPurchased={() => {
            credits.refresh();
            setShowBuyCredits(false);
            const q = pendingQuestion;
            setPendingQuestion(null);
            if (q) sendMessage(q);
          }}
        />
      )}

      <style>{`
        @keyframes spin          { from{transform:rotate(0deg)}to{transform:rotate(360deg)} }
        @keyframes fadeIn        { from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none} }
        @keyframes typingBounce  { 0%,80%,100%{transform:translateY(0)}40%{transform:translateY(-5px)} }
      `}</style>
    </div>
  );
}

// ── Stage Stub ────────────────────────────────────────────────────────────────

function StagePlaceholder({ stageNum, stageName }: { stageNum: number; stageName: string }) {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      height: '100%',
      gap: 16,
      padding: 40,
    }}>
      <div style={{
        width: 72, height: 72, borderRadius: 18,
        background: '#FFFFFF', border: '1px solid #E2E6EE',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <Zap size={32} color="#5F6779" />
      </div>
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontSize: 16, fontWeight: 700, color: '#5F6779', margin: '0 0 6px' }}>
          Stage {String(stageNum).padStart(2, '0')} — {stageName}
        </p>
        <p style={{ fontSize: 17, color: '#5F6779', maxWidth: 320, lineHeight: 1.6 }}>
          Complete Stage 01 Ontology Generation first to unlock this stage.
          The simulation pipeline builds on extracted entities to construct
          relationship graphs and model disease progression.
        </p>
      </div>
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

export default function DiseaseSimulationFramework({ findings, onClose, reportId, patientName, patientAge, patientSex }: Props) {
  const {
    activeStage, setActiveStage,
    completedStages, setCompletedStages,
    failedStages, setFailedStages,
    ontologyResult, setOntologyResult,
    graphResult, setGraphResult,
    simResult, setSimResult,
    simReport, setSimReport,
    simInProgress, setSimInProgress,
    interrogateHistory, setInterrogateHistory,
    diseaseFilter, setDiseaseFilter,
    inputText, setInputText,
    resetSimulation,
  } = useSimulationStore();

  // Read-aloud narration — one shared player for the whole framework;
  // script is action-first and rebuilt per active stage (see
  // narration/simulationScript.ts for why this isn't just "read the content").
  const narrationSegments = buildSimulationStageScript({ activeStage, ontologyResult, graphResult, simResult, simReport });
  const narrationPlayer = useNarrationPlayer(narrationSegments, 'en');
  useEffect(() => { narrationPlayer.stop(); }, [activeStage]);

  // The framework header is the only part of this modal visible across every
  // stage, so it needs its own credit balance — Stage03/Stage05 each keep a
  // separate useCredits() instance for their own spend calls, and none of
  // them render a balance anywhere, which is why the simulator showed no
  // credits at all. Refreshed on mount and whenever a stage completes (the
  // moment right after a paid action would have changed the real balance).
  const credits = useCredits();
  const [showBuyCredits, setShowBuyCredits] = useState(false);
  // Polled rather than event-driven: spends happen inside Stage03/Stage05's
  // own useCredits() instances (simulation rounds, interrogate-chat messages),
  // which this header component has no direct signal for.
  useEffect(() => {
    const id = setInterval(() => credits.refresh(), 4000);
    return () => clearInterval(id);
  }, [credits.refresh]);

  const [demoMode, setDemoMode] = useState(false);
  // Demo datasets are pre-computed fixtures, not real progress — never let
  // them read from or overwrite a real report's saved simulation state.
  const persistedReportId = demoMode ? undefined : reportId;

  // Pull any server-persisted progress for this report before rendering a
  // stage, so a returning session (new device, after logout, after a dropped
  // session) resumes exactly where it left off instead of flashing Stage 1.
  const { hydrated } = useHydratedSimulationState(persistedReportId);
  // Stage transitions are checkpoints and save immediately; everything else
  // (round ticks, chat messages) autosaves debounced via this same hook.
  const { saveNow } = useAutosaveSimulationState(persistedReportId);

  const [demoKey, setDemoKey] = useState<keyof typeof DEMO_DATASETS>('breast_cancer');
  const [showDemoPanel, setShowDemoPanel] = useState(false);

  useEffect(() => {
    const built = buildReportFromFindings(findings);
    if (built && built !== inputText) {
      if (inputText) resetSimulation();
      setInputText(built);
    } else if (built && !inputText) {
      setInputText(built);
    }
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  function activateDemo(key: keyof typeof DEMO_DATASETS) {
    const d = DEMO_DATASETS[key];
    setDemoMode(true);
    setDemoKey(key);
    setShowDemoPanel(false);
    setOntologyResult(d.ontologyResult);
    setGraphResult(d.graphResult);
    setSimResult(d.simResult);
    setSimReport(d.simReport);
    setCompletedStages([1, 2, 3, 4]);
    setFailedStages([]);
    setActiveStage(5);
  }

  function deactivateDemo() {
    setDemoMode(false);
    resetSimulation();
    setInputText(buildReportFromFindings(findings));
  }

  // Both handlers only fire from a Continue button that's already gated on
  // validity (see Stage01/Stage02 above), so `result` is trusted valid here —
  // but the stage is still only ever marked complete, never both.
  const handleOntologyComplete = (result: OntologyResult) => {
    setOntologyResult(result);
    setFailedStages(prev => prev.filter(n => n !== 1));
    setCompletedStages(prev => Array.from(new Set([...prev, 1])));
    setActiveStage(2);
    setTimeout(saveNow, 0); // stage transitions are checkpoints — save immediately, not debounced
  };

  const handleGraphComplete = (result: GraphResult) => {
    setGraphResult(result);
    setFailedStages(prev => prev.filter(n => n !== 2));
    setCompletedStages(prev => Array.from(new Set([...prev, 2])));
    setActiveStage(3);
    setTimeout(saveNow, 0);
  };

  const handleSimComplete = (result: SimResult) => {
    setSimResult(result);
    setCompletedStages(prev => Array.from(new Set([...prev, 3])));
    setActiveStage(4);
    setTimeout(saveNow, 0);
  };

  const handleReportComplete = (report: SimReport) => {
    setSimReport(report);
    setCompletedStages(prev => Array.from(new Set([...prev, 4])));
    setActiveStage(5);
    setTimeout(saveNow, 0);
  };

  return createPortal(
    <div
      data-testid="modal-disease-simulation"
      className="font-body"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: '#F5F7FB',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <style>{`
        /* Simulation framework responsive overrides */
        @media (max-width: 640px) {
          .dsf-header-subtitle { display: none !important; }
        }

        /* ── Stage 03: tablet (≤900px) — 2-col channel grid, scrollable ── */
        @media (max-width: 900px) {
          /* Outer flex area becomes a vertical scroll container */
          .sim-main-area {
            flex-direction: column !important;
            overflow-y: auto !important;
            overflow-x: hidden !important;
          }
          /* Channel grid: 2 columns, natural height so no rows are clipped */
          .sim-channel-grid {
            flex: none !important;
            grid-template-columns: 1fr 1fr !important;
            overflow: visible !important;
            grid-auto-rows: minmax(240px, auto) !important;
          }
          /* Channel border: right only for col 1, bottom for all row boundaries */
          .sim-channel-grid > *:nth-child(odd)  { border-right: 1px solid #E2E6EE; }
          .sim-channel-grid > *:nth-child(even) { border-right: none !important; }
          /* Stats panel: full-width strip below the channels */
          .sim-stats-panel {
            width: 100% !important;
            border-left: none !important;
            border-top: 1px solid #E2E6EE !important;
            flex-shrink: 0 !important;
            max-height: 220px !important;
          }
        }

        /* ── Stage 03: phone (≤580px) — single channel column ── */
        @media (max-width: 580px) {
          .sim-channel-grid {
            grid-template-columns: 1fr !important;
            grid-auto-rows: minmax(200px, auto) !important;
          }
          .sim-channel-grid > *:nth-child(odd) { border-right: none !important; }
          .sim-stats-panel { display: none !important; }
        }

        /* ── Stage 04 report ── */
        @media (max-width: 768px) {
          .sim-report-body { padding: 16px 16px 20px !important; }
          .sim-masthead-row { flex-direction: column !important; gap: 12px !important; }
          .sim-confidence-grid { grid-template-columns: 1fr !important; }
        }

        /* ── Control bar and agent picker ── */
        @media (max-width: 768px) {
          .sim-ctrl-bar { gap: 8px !important; padding: 6px 12px !important; }
          .sim-agent-picker { width: 180px !important; }
        }
        @media (max-width: 480px) {
          .sim-agent-picker { width: 140px !important; }
        }
      `}</style>
      {/* ── Header ── */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '12px 24px', borderBottom: '1px solid #E2E6EE', flexShrink: 0,
        position: 'relative',
      }}>
        {/* Left: logo + title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 32, height: 32, borderRadius: 8,
            background: '#E4ECFB',
            border: '1px solid #0E45A044',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Dna size={16} color="#0E45A0" />
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 17, fontWeight: 800, color: '#0B1437', margin: 0, letterSpacing: '0.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Disease Simulation Framework
            </h1>
            <p className="dsf-header-subtitle" style={{ fontSize: 16, color: '#5F6779', margin: 0, marginTop: 1 }}>
              AI-powered biological entity extraction and disease modelling
            </p>
          </div>
          <div style={{ display: 'flex', gap: 4, marginLeft: 10 }}>
            {['#10B981', '#F59E0B', '#C22C2C'].map((c, i) => (
              <span key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: c, opacity: 0.7 }} />
            ))}
          </div>
          {demoMode && (
            <span style={{
              fontSize: 15, fontWeight: 800, color: '#8A5A0B', background: '#F5F7FB',
              border: '1px solid #8A5A0B44', borderRadius: 4, padding: '2px 7px',
              textTransform: 'uppercase', letterSpacing: '0.08em',
            }}>
              DEMO
            </span>
          )}
        </div>

        {/* Right: demo toggle + reset + close */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>

          {/* Credit balance — visible for the whole time this modal is open,
              since it fully covers the page header behind it. Hidden while
              credits are disabled (see featureFlags.ts). */}
          {CREDITS_ENABLED && <CreditBalanceBadge balance={credits.balance} onClick={() => setShowBuyCredits(true)} />}

          {/* Read aloud — action-first guidance for the active stage */}
          {isNarrationSupported && narrationSegments.length > 0 && (
            <ReadAloudButton player={narrationPlayer} segments={narrationSegments} />
          )}

          {/* Reset session */}
          {completedStages.length > 0 && !demoMode && (
            <button
              onClick={() => { resetSimulation(); setTimeout(saveNow, 0); }}
              data-testid="btn-reset-sim"
              title="Reset simulation — clears saved state"
              style={{
                background: 'none', border: '1px solid #E2E6EE', borderRadius: 6,
                color: '#5F6779', fontSize: 16, padding: '5px 10px', cursor: 'pointer',
              }}
            >
              Reset
            </button>
          )}

          {/* Demo mode picker */}
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => demoMode ? deactivateDemo() : setShowDemoPanel(p => !p)}
              data-testid="btn-demo-toggle"
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                background: demoMode ? '#F5F7FB' : '#F5F7FB',
                border: `1px solid ${demoMode ? '#8A5A0B' : '#E2E6EE'}`,
                borderRadius: 7, color: demoMode ? '#8A5A0B' : '#5F6779',
                fontSize: 17, fontWeight: 700, padding: '5px 12px', cursor: 'pointer',
                transition: 'all 0.2s',
              }}
            >
              <DemoIcon size={12} />
              {demoMode ? `Demo: ${DEMO_DATASETS[demoKey].label}` : 'Try Demo'}
              {!demoMode && <span style={{ fontSize: 15, opacity: 0.6 }}>▾</span>}
            </button>

            {showDemoPanel && !demoMode && (
              <div style={{
                position: 'absolute', top: 'calc(100% + 8px)', right: 0,
                background: '#FFFFFF', border: '1px solid #E2E6EE', borderRadius: 10,
                padding: 8, zIndex: 200, minWidth: 230,
                boxShadow: '0 12px 32px rgba(11,20,55,0.24)',
              }}>
                <p style={{ fontSize: 15, fontWeight: 700, color: '#5F6779', textTransform: 'uppercase', letterSpacing: '0.07em', margin: '4px 8px 8px' }}>
                  Pre-computed Demo Datasets
                </p>
                {Object.values(DEMO_DATASETS).map(d => (
                  <button
                    key={d.key}
                    onClick={() => activateDemo(d.key as keyof typeof DEMO_DATASETS)}
                    data-testid={`btn-demo-${d.key}`}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      width: '100%', textAlign: 'left', background: 'none',
                      border: 'none', cursor: 'pointer', borderRadius: 7,
                      padding: '8px 10px', color: '#0B1437',
                    }}
                    onMouseEnter={e => (e.currentTarget.style.background = '#E4ECFB')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                  >
                    <div style={{ width: 28, height: 28, borderRadius: 7, background: '#F5F7FB', border: '1px solid #E2E6EE', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <DemoIcon size={13} color="#0E45A0" />
                    </div>
                    <div>
                      <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.2 }}>{d.label}</div>
                      <div style={{ fontSize: 15.5, color: '#5F6779', marginTop: 1 }}>All 5 stages pre-computed — no API calls</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Close */}
          <button
            onClick={() => { narrationPlayer.stop(); onClose(); }}
            data-testid="btn-close-simulation"
            style={{
              width: 30, height: 30, borderRadius: 7,
              background: '#FFFFFF', border: '1px solid #E2E6EE',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', color: '#5F6779', transition: 'all 0.2s',
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = '#C22C2C'; e.currentTarget.style.color = '#C22C2C'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = '#0B1437'; e.currentTarget.style.color = '#5F6779'; }}
          >
            <X size={14} />
          </button>
        </div>

        {/* Click-away to close demo panel */}
        {showDemoPanel && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setShowDemoPanel(false)} />
        )}
      </div>

      {/* ── Stage Navigation Bar ── */}
      <StageBar
        active={activeStage}
        completed={completedStages}
        failed={failedStages}
        totalRounds={simResult?.totalRounds ?? DEFAULT_SIM_TOTAL_ROUNDS}
        onNavigate={setActiveStage}
      />

      {/* ── Stage Content ── */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {!hydrated && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12 }}>
            <Loader2 size={22} className="animate-spin" color="#0E45A0" />
            <p style={{ fontSize: 16, color: '#5F6779', margin: 0 }}>Restoring your simulation progress…</p>
          </div>
        )}
        {hydrated && activeStage === 1 && (
          <Stage01
            findings={findings}
            inputText={inputText}
            setInputText={setInputText}
            diseaseFilter={diseaseFilter}
            setDiseaseFilter={setDiseaseFilter}
            onComplete={handleOntologyComplete}
            onInvalid={() => setFailedStages(prev => Array.from(new Set([...prev, 1])))}
          />
        )}
        {hydrated && activeStage === 2 && ontologyResult && (
          <Stage02
            ontologyResult={ontologyResult}
            onComplete={handleGraphComplete}
            onInvalid={() => setFailedStages(prev => Array.from(new Set([...prev, 2])))}
          />
        )}
        {hydrated && activeStage === 2 && !ontologyResult && <StagePlaceholder stageNum={2} stageName="Graph Construction" />}
        {/* Simulation Engine depends on Ontology having run at all — NOT on
            Graph Construction succeeding. Graph Construction is a side-branch
            visualization of Ontology's output, not a gate the rest of the
            pipeline sits behind. graphResult is passed through as-is (may be
            null/empty) and Stage03 resolves its own grounding tier. */}
        {hydrated && activeStage === 3 && ontologyResult && (
          <Stage03
            ontologyResult={ontologyResult}
            graphResult={graphResult}
            onComplete={handleSimComplete}
            initialProgress={simInProgress}
            onProgress={setSimInProgress}
          />
        )}
        {hydrated && activeStage === 3 && !ontologyResult && <StagePlaceholder stageNum={3} stageName="Simulation Engine" />}
        {/* Report Generation depends only on a completed simulation run —
            not on Graph Construction at any point. */}
        {hydrated && activeStage === 4 && ontologyResult && simResult && (
          <Stage04
            ontologyResult={ontologyResult}
            graphResult={graphResult}
            simResult={simResult}
            existingReport={simReport}
            onComplete={handleReportComplete}
            reportId={persistedReportId}
            patientName={patientName}
            patientAge={patientAge}
            patientSex={patientSex}
          />
        )}
        {hydrated && activeStage === 4 && !(ontologyResult && simResult) && <StagePlaceholder stageNum={4} stageName="Report Generation" />}
        {hydrated && activeStage === 5 && ontologyResult && simResult && simReport && (
          <Stage05
            ontologyResult={ontologyResult}
            graphResult={graphResult}
            simResult={simResult}
            simReport={simReport}
            messages={interrogateHistory}
            setMessages={setInterrogateHistory}
          />
        )}
        {hydrated && activeStage === 5 && !(ontologyResult && graphResult && simResult && simReport) && <StagePlaceholder stageNum={5} stageName="Interrogate AI" />}
      </div>
      {showBuyCredits && (
        <BuyCreditsModal
          onClose={() => setShowBuyCredits(false)}
          onPurchased={() => credits.refresh()}
        />
      )}
    </div>,
    document.body
  );
}
