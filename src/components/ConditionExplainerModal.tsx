import { useState, useEffect } from 'react';
import { privacyFetch as fetch } from '../privacy/client';
import { createPortal } from 'react-dom';
import { X, Loader2, MapPin, Info, Zap, PlayCircle } from 'lucide-react';
import LockedSection from './credits/LockedSection';

/** Sources the SERVER reports (see POST /api/explain-condition's layered
 *  fallback) plus the client-side outcomes below, which the server never
 *  sends because the request never produced a usable 200. Keeping them in
 *  one union is deliberate: whatever went wrong, the modal renders the same
 *  shape and always shows the report's own wording. */
type ExplanationSource =
  | 'ai_generated'
  | 'glossary'
  | 'unavailable'
  | 'locked'
  | 'signed_out'
  | 'access_denied'
  | 'not_found'
  | 'server_error'
  | 'offline';

export interface ExplainerData {
  simpleExplanation: string;
  whereInBody: string;
  whatHappens: string;
  highlight: string;
  severity_note: string;
  source?: ExplanationSource;
}

const SOURCE_NOTE: Record<ExplanationSource, string | null> = {
  ai_generated: null,
  glossary: "General explanation — not specific to your report.",
  unavailable: "We couldn't generate a simpler explanation right now. Here's the original wording from your report.",
  locked: "The plain-language explainer is part of Premium Insights. Here's the original wording from your report.",
  signed_out: "You're signed out, so the explainer couldn't run. Here's the original wording from your report.",
  access_denied: "The server wouldn't run the explainer on this report. Here's the original wording from your report.",
  not_found: "The server doesn't have this report any more. Here's the original wording from your report.",
  server_error: "The server refused this request. Here's the original wording from your report.",
  offline: "We couldn't reach the server. Here's the original wording from your report.",
};

/** Only the outcomes that could plausibly succeed on a second attempt get a
 *  "Try again" link. Offering it for a paywall or a foreign report would be
 *  the same lie in a different shape — the request will fail identically. */
const RETRYABLE_SOURCES: ReadonlySet<ExplanationSource> = new Set<ExplanationSource>([
  'unavailable',
  'server_error',
  'offline',
]);

interface Props {
  parameterName: string;
  value: string;
  explanation: string;
  severityTag?: string;
  onClose: () => void;
  /** Same per-report Premium Insights lock used for cause/diet/risks — the
   *  condition explainer calls a paid AI endpoint, so it is gated the same
   *  way instead of being unlimited/free. Omitted reportId (e.g. a
   *  demo/no-account preview) is treated as never-locked. */
  locked?: boolean;
  reportId?: string;
  onUnlocked?: (updatedReport: any) => void;
  onNeedCredits?: () => void;
  /** An explanation already generated earlier in this session for this same
   *  finding (kept by the parent across modal open/close, since this
   *  component unmounts on close) — when present, skip the AI call entirely
   *  and show it immediately. Explicit "Try again" retries still refetch. */
  cachedData?: ExplainerData;
  /** Called once an explanation is available (success or fallback) so the
   *  parent can cache it for next time this finding's modal opens. */
  onLoaded?: (data: ExplainerData) => void;
}

const ORGAN_LABELS: Record<string, string> = {
  brain: 'Brain',
  throat: 'Throat / Trachea',
  heart: 'Heart',
  left_lung: 'Left Lung',
  right_lung: 'Right Lung',
  diaphragm: 'Diaphragm',
  liver: 'Liver',
  stomach: 'Stomach',
  gallbladder: 'Gallbladder',
  pancreas: 'Pancreas',
  spleen: 'Spleen',
  left_kidney: 'Left Kidney',
  right_kidney: 'Right Kidney',
  adrenal_glands: 'Adrenal Glands',
  bladder: 'Bladder',
  small_intestine: 'Small Intestine',
  large_intestine: 'Large Intestine',
  esophagus: 'Esophagus',
  spine: 'Spine',
  blood: 'Bloodstream',
  skin: 'Skin',
  uterus: 'Uterus',
  prostate: 'Prostate',
  general: 'Body',
  /** Unsided variants: used when a finding names an organ without specifying
   *  left/right (e.g. a fallback keyword match on "kidney stone" with no
   *  side mentioned). Deliberately distinct from left_kidney/right_kidney —
   *  never guess a side that isn't in the source text. */
  kidney: 'Kidney',
  lung: 'Lung',
};

/** Highlights that don't correspond to one clickable organ on the diagram —
 *  bloodstream, skin, and the catch-all "general" all apply body-wide (or,
 *  for "general", nowhere specific). Pointing a badge at a random spot on
 *  the silhouette for these would be misleading, so the UI shows a written
 *  note instead of relying on the picture to carry the information. */
const DIFFUSE_HIGHLIGHTS = new Set(['general', 'blood', 'skin']);

/**
 * Short, honest explanation of why a finding isn't tied to a single organ,
 * used whenever the diagram can't localize it (see DIFFUSE_HIGHLIGHTS above)
 * — including the safety-net fallback layers on the server, which always
 * report highlight: "general" and leave whereInBody blank because they have
 * no way to infer anatomy. Reuses the same keyword categories as
 * detectAnimType so the two stay consistent with each other.
 */
function diffuseSystemNote(parameterName: string, highlight: string): string {
  if (highlight === 'skin') {
    return 'This is a skin-level finding — it can show up anywhere on the body\u2019s surface rather than inside one specific organ.';
  }
  if (highlight === 'blood') {
    const type = detectAnimType(parameterName);
    const byType: Partial<Record<AnimType, string>> = {
      anemia: 'This relates to red blood cells, which circulate through your entire bloodstream rather than sitting in one organ.',
      sugar: 'This relates to blood sugar levels, which affect your whole body\u2019s energy supply rather than one organ.',
      cholesterol: 'This relates to fats carried in your bloodstream, which can affect blood vessels throughout the body.',
      platelet: 'This relates to clotting cells that circulate throughout your bloodstream.',
      immune: 'This relates to white blood cells, part of your immune system, which circulate throughout your body.',
    };
    return byType[type] || 'This is a blood finding — it reflects something carried throughout your bloodstream rather than one specific organ.';
  }
  return 'We couldn\u2019t pinpoint one specific body location for this finding — it may involve more than one area, or the report simply doesn\u2019t specify. Ask your doctor if you\u2019d like this narrowed down.';
}

// ─── Condition Animation ──────────────────────────────────────────────────────

type AnimType = 'anemia' | 'sugar' | 'cholesterol' | 'kidney' | 'liver' | 'thyroid' | 'platelet' | 'immune' | 'generic';

function detectAnimType(parameterName: string): AnimType {
  const lower = parameterName.toLowerCase();
  if (/hemoglobin|hgb|haemoglobin|hematocrit|rbc|red blood|iron|ferritin|mcv|mch|b12|b 12|vitamin b|folate|anemia|anaemia/.test(lower)) return 'anemia';
  if (/glucose|blood sugar|hba1c|glycat|diabet|fasting sugar|pp glucose|postprandial|random blood/.test(lower)) return 'sugar';
  if (/cholesterol|ldl|hdl|triglycer|lipid|vldl/.test(lower)) return 'cholesterol';
  if (/creatinine|urea|\bbun\b|kidney|renal|\bgfr\b|uric acid/.test(lower)) return 'kidney';
  if (/sgpt|sgot|\balt\b|\bast\b|liver|bilirubin|alkaline phosph|alp\b|gamma.gt|ggt/.test(lower)) return 'liver';
  if (/\btsh\b|thyroid|\bt3\b|\bt4\b/.test(lower)) return 'thyroid';
  if (/platelet|thrombocyt|\bpt\b|\binr\b|coagul|bleeding time/.test(lower)) return 'platelet';
  if (/wbc|white blood|neutrophil|lymphocyte|leukocyt|monocyte|eosinophil|basophil/.test(lower)) return 'immune';
  return 'generic';
}

function AnemiaAnimation() {
  return (
    <div className="relative overflow-hidden">
      <style>{`
        @keyframes rbc-flow {
          0%   { transform: translateX(0px); }
          100% { transform: translateX(-72px); }
        }
        .rbc-group { animation: rbc-flow 4s linear infinite; }
        @keyframes rbc-wobble {
          0%, 100% { transform: scaleY(1); }
          50%       { transform: scaleY(0.88); }
        }
        .rbc { animation: rbc-wobble 2s ease-in-out infinite; }
      `}</style>
      <svg viewBox="0 0 280 110" width="100%" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <clipPath id="vessel-a"><rect x="0" y="22" width="280" height="66" rx="33"/></clipPath>
          <radialGradient id="rbc-grad" cx="50%" cy="45%" r="50%">
            <stop offset="0%" stopColor="#FF6B6B" stopOpacity="0.35"/>
            <stop offset="60%" stopColor="#FF6B6B" stopOpacity="0.7"/>
            <stop offset="100%" stopColor="#C22C2C"/>
          </radialGradient>
        </defs>
        <rect x="0" y="22" width="280" height="66" rx="33" fill="#C22C2C" opacity="0.25"/>
        <rect x="4" y="26" width="272" height="58" rx="29" fill="#FF6B6B" opacity="0.08"/>
        <text x="140" y="14" textAnchor="middle" fontSize="10" fill="#C22C2C" fontWeight="700" fontFamily="Consolas, Inconsolata, Menlo, monospace">LOW HEMOGLOBIN</text>
        <g clipPath="url(#vessel-a)">
          <g className="rbc-group">
            {[0,72,144,216,288,360].map((x, i) => (
              <g key={i} transform={`translate(${x + 16},55)`}>
                <ellipse rx="18" ry="13" fill="url(#rbc-grad)" className="rbc" opacity="0.75"/>
                <ellipse rx="7" ry="4.5" fill="#FFFFFF" opacity="0.8" className="rbc"/>
              </g>
            ))}
          </g>
        </g>
        <text x="140" y="104" textAnchor="middle" fontSize="9.5" fill="#5F6779" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">↓ Fewer, pale red blood cells → less oxygen reaching your organs</text>
      </svg>
    </div>
  );
}

function SugarAnimation() {
  return (
    <div className="relative overflow-hidden">
      <style>{`
        @keyframes glucose-drift {
          0%   { transform: translateY(0px) rotate(0deg); }
          33%  { transform: translateY(-4px) rotate(60deg); }
          66%  { transform: translateY(3px) rotate(120deg); }
          100% { transform: translateY(0px) rotate(180deg); }
        }
        @keyframes vessel-pulse {
          0%,100% { opacity:1; }
          50%      { opacity:0.7; }
        }
        .glucose { animation: glucose-drift 3s ease-in-out infinite; }
        .vessel-wall { animation: vessel-pulse 2s ease-in-out infinite; }
      `}</style>
      <svg viewBox="0 0 280 110" width="100%" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <clipPath id="vessel-s"><ellipse cx="140" cy="55" rx="130" ry="38"/></clipPath>
        </defs>
        <text x="140" y="14" textAnchor="middle" fontSize="10" fill="#8A5A0B" fontWeight="700" fontFamily="Consolas, Inconsolata, Menlo, monospace">HIGH BLOOD GLUCOSE</text>
        <ellipse cx="140" cy="55" rx="130" ry="38" fill="#F59E0B" fillOpacity="0.18" stroke="#F59E0B" strokeWidth="3.5" className="vessel-wall"/>
        <ellipse cx="140" cy="55" rx="126" ry="34" fill="#F5F7FB"/>
        <g clipPath="url(#vessel-s)">
          {[
            [70,45],[100,62],[130,40],[160,68],[190,48],[220,60],
            [85,58],[115,45],[145,62],[175,44],[205,55],
            [60,55],[250,52],[50,48],[265,62]
          ].map(([cx,cy],i) => (
            <g key={i} transform={`translate(${cx},${cy})`} style={{ animation: `glucose-drift ${2.2 + (i % 5)*0.4}s ease-in-out ${i*0.3}s infinite` }}>
              <polygon points="0,-7 6,-3.5 6,3.5 0,7 -6,3.5 -6,-3.5" fill="#F59E0B" stroke="#8A5A0B" strokeWidth="0.8" opacity="0.9"/>
              <text y="2.5" textAnchor="middle" fontSize="4" fill="#0B1437" fontWeight="700">G</text>
            </g>
          ))}
          <ellipse cx="95" cy="55" rx="9" ry="6" fill="#FF6B6B" stroke="#C22C2C" strokeWidth="1" opacity="0.7"/>
          <ellipse cx="185" cy="55" rx="9" ry="6" fill="#FF6B6B" stroke="#C22C2C" strokeWidth="1" opacity="0.7"/>
        </g>
        <text x="140" y="104" textAnchor="middle" fontSize="9.5" fill="#5F6779" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">↑ Excess glucose crowding your blood → damages vessels over time</text>
      </svg>
    </div>
  );
}

function CholesterolAnimation() {
  return (
    <div className="relative overflow-hidden">
      <style>{`
        @keyframes plaque-grow {
          0%,100% { rx: 12; ry: 10; }
          50%      { rx: 14; ry: 12; }
        }
        @keyframes blood-flow {
          0%   { transform: translateX(0); }
          100% { transform: translateX(-40px); }
        }
        .blood-drop { animation: blood-flow 2.5s linear infinite; }
      `}</style>
      <svg viewBox="0 0 280 120" width="100%" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <clipPath id="artery-c">
            <rect x="20" y="18" width="240" height="74" rx="10"/>
          </clipPath>
          <linearGradient id="plaque-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F59E0B"/>
            <stop offset="100%" stopColor="#D97706"/>
          </linearGradient>
        </defs>
        <text x="140" y="12" textAnchor="middle" fontSize="10" fill="#92400E" fontWeight="700" fontFamily="Consolas, Inconsolata, Menlo, monospace">HIGH CHOLESTEROL</text>
        <rect x="20" y="18" width="240" height="74" rx="10" fill="#FF6B6B" fillOpacity="0.16" stroke="#C22C2C" strokeWidth="3"/>
        <rect x="23" y="21" width="234" height="68" rx="8" fill="#FFFFFF"/>
        <g clipPath="url(#artery-c)">
          <rect x="20" y="18" width="240" height="22" fill="url(#plaque-grad)" opacity="0.8"/>
          <path d="M20,40 Q60,34 100,38 Q140,42 180,36 Q220,30 260,38 L260,18 L20,18Z" fill="#F59E0B" opacity="0.2"/>
          <rect x="20" y="80" width="240" height="12" fill="url(#plaque-grad)" opacity="0.8"/>
          <path d="M20,80 Q60,86 100,82 Q140,78 180,84 Q220,90 260,82 L260,92 L20,92Z" fill="#F59E0B" opacity="0.2"/>
          <g className="blood-drop">
            {[60,100,140,180,220,260,300].map((x,i) => (
              <ellipse key={i} cx={x} cy="55" rx="8" ry="5" fill="#FF6B6B" opacity="0.75"/>
            ))}
          </g>
        </g>
        <line x1="20" y1="55" x2="20" y2="18" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" opacity="0.5"/>
        <line x1="20" y1="55" x2="20" y2="92" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" opacity="0.5"/>
        <text x="9" y="58" textAnchor="middle" fontSize="8" fill="#C22C2C" fontWeight="700" fontFamily="Consolas, Inconsolata, Menlo, monospace" transform="rotate(-90,9,58)">NARROW</text>
        <text x="140" y="112" textAnchor="middle" fontSize="9.5" fill="#5F6779" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">↑ Plaque narrows arteries → heart works harder, clot risk rises</text>
      </svg>
    </div>
  );
}

function KidneyAnimation() {
  return (
    <div className="relative overflow-hidden">
      <style>{`
        @keyframes particle-in {
          0%   { transform: translateX(0); opacity:1; }
          100% { transform: translateX(52px); opacity:0.3; }
        }
        @keyframes filter-block {
          0%,100% { opacity:1; }
          50%      { opacity:0.4; }
        }
        .particle { animation: particle-in 2s ease-in-out infinite; }
        .filter-mesh { animation: filter-block 1.6s ease-in-out infinite; }
      `}</style>
      <svg viewBox="0 0 280 120" width="100%" xmlns="http://www.w3.org/2000/svg">
        <text x="140" y="13" textAnchor="middle" fontSize="10" fill="#7A2FC0" fontWeight="700" fontFamily="Consolas, Inconsolata, Menlo, monospace">IMPAIRED KIDNEY FILTRATION</text>
        <path d="M105,22 C70,22 48,42 48,65 C48,88 68,108 95,108 C110,108 122,100 128,88 C134,76 134,54 128,42 C122,30 115,22 105,22Z" fill="#7A2FC0" fillOpacity="0.18" stroke="#7A2FC0" strokeWidth="2"/>
        <path d="M105,30 C76,30 58,48 58,65 C58,82 74,100 96,100 C108,100 118,93 123,82 C128,71 128,52 123,42 C118,32 113,30 105,30Z" fill="#F5F7FB"/>
        {[38,50,62,74].map((y,i) => (
          <line key={i} x1="78" y1={y} x2="110" y2={y} stroke="#7A2FC0" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="3 2" className="filter-mesh" style={{ animationDelay: `${i*0.2}s` }}/>
        ))}
        {[[30,45],[30,58],[30,71],[30,84]].map(([x,y],i) => (
          <g key={i} style={{ animation: `particle-in ${1.8 + i*0.3}s ease-in-out ${i*0.4}s infinite` }}>
            <circle cx={x} cy={y} r="4.5" fill="#7A2FC0" opacity="0.5"/>
            <circle cx={x} cy={y} r="2" fill="#7A2FC0" opacity="0.9"/>
          </g>
        ))}
        <path d="M128,65 L175,65" stroke="#7A2FC0" strokeOpacity="0.4" strokeWidth="2" strokeDasharray="4 3" markerEnd="url(#arrow-k)"/>
        <text x="152" y="58" fontSize="8" fill="#7A2FC0" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">very little</text>
        <text x="152" y="69" fontSize="8" fill="#7A2FC0" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">filtered out</text>
        <text x="140" y="115" textAnchor="middle" fontSize="9.5" fill="#5F6779" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">↑ Waste builds up in blood → kidneys can't clean it fast enough</text>
      </svg>
    </div>
  );
}

function LiverAnimation() {
  return (
    <div className="relative overflow-hidden">
      <style>{`
        @keyframes cell-inflame {
          0%,100% { fill: #D97706; opacity:0.65; }
          50%      { fill: #FF6B6B; opacity:1; }
        }
        @keyframes leak-spread {
          0%   { r: 2; opacity:0.8; }
          100% { r: 7; opacity:0; }
        }
        .liver-cell-bad  { animation: cell-inflame 1.8s ease-in-out infinite; }
        .leak { animation: leak-spread 2s ease-out infinite; }
      `}</style>
      <svg viewBox="0 0 280 120" width="100%" xmlns="http://www.w3.org/2000/svg">
        <text x="140" y="13" textAnchor="middle" fontSize="10" fill="#92400E" fontWeight="700" fontFamily="Consolas, Inconsolata, Menlo, monospace">LIVER CELL STRESS (ELEVATED ENZYMES)</text>
        <ellipse cx="130" cy="65" rx="96" ry="50" fill="#D97706" fillOpacity="0.22" stroke="#D97706" strokeWidth="2"/>
        <ellipse cx="130" cy="65" rx="90" ry="44" fill="#F5F7FB"/>
        {([
          [98,52,'ok'],[120,52,'bad'],[142,52,'ok'],[164,52,'bad'],
          [87,68,'ok'],[109,68,'ok'],[131,68,'bad'],[153,68,'ok'],[175,68,'ok'],
          [98,84,'bad'],[120,84,'ok'],[142,84,'ok'],[164,84,'bad'],
        ] as [number, number, string][]).map(([cx,cy,state],i) => (
          <g key={i}>
            <polygon
              points={`${cx},${Number(cy)-9} ${cx+8},${Number(cy)-4.5} ${cx+8},${Number(cy)+4.5} ${cx},${Number(cy)+9} ${cx-8},${Number(cy)+4.5} ${cx-8},${Number(cy)-4.5}`}
              fill={state === 'bad' ? '#D97706' : '#F59E0B'}
              stroke={state === 'bad' ? '#92400E' : '#8A5A0B'}
              strokeWidth="0.8"
              className={state === 'bad' ? 'liver-cell-bad' : ''}
              style={state === 'bad' ? { animationDelay: `${i * 0.3}s` } : {}}
            />
            {state === 'bad' && (
              <circle cx={cx} cy={cy} r="2" fill="#FF6B6B" className="leak" style={{ animationDelay: `${i * 0.5}s` }}/>
            )}
          </g>
        ))}
        <text x="140" y="115" textAnchor="middle" fontSize="9.5" fill="#5F6779" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">↑ Inflamed liver cells leak enzymes into blood → SGPT/SGOT rise</text>
      </svg>
    </div>
  );
}

function ThyroidAnimation() {
  return (
    <div className="relative overflow-hidden">
      <style>{`
        @keyframes thyroid-over {
          0%,100% { transform: scale(1); opacity:1; }
          40%      { transform: scale(1.08); opacity:0.8; }
        }
        @keyframes signal-shoot {
          0%   { opacity:0; transform: translateY(0); }
          30%  { opacity:1; }
          100% { opacity:0; transform: translateY(-22px); }
        }
        .thyroid-lobe { animation: thyroid-over 1.2s ease-in-out infinite; transform-origin: center; }
        .signal { animation: signal-shoot 1.5s ease-in-out infinite; }
      `}</style>
      <svg viewBox="0 0 280 120" width="100%" xmlns="http://www.w3.org/2000/svg">
        <text x="140" y="13" textAnchor="middle" fontSize="10" fill="#0E45A0" fontWeight="700" fontFamily="Consolas, Inconsolata, Menlo, monospace">THYROID GLAND IMBALANCE</text>
        <rect x="125" y="24" width="30" height="32" rx="6" fill="#1153C0" fillOpacity="0.2" stroke="#1153C0" strokeWidth="1.5"/>
        <ellipse cx="104" cy="72" rx="32" ry="26" fill="#1153C0" fillOpacity="0.55" stroke="#1153C0" strokeWidth="2" className="thyroid-lobe"/>
        <ellipse cx="176" cy="72" rx="32" ry="26" fill="#1153C0" fillOpacity="0.55" stroke="#1153C0" strokeWidth="2" className="thyroid-lobe" style={{ animationDelay: '0.2s' }}/>
        <rect x="128" y="52" width="24" height="10" rx="4" fill="#1153C0" fillOpacity="0.2" stroke="#1153C0" strokeWidth="1.2"/>
        {[0, 0.4, 0.8].map((delay, i) => (
          <g key={i}>
            <circle cx={104 + i * 36} cy={66} r="3" fill="#FFFFFF" stroke="#0E45A0" strokeWidth="1" className="signal" style={{ animationDelay: `${delay}s` }}/>
            <text x={104 + i * 36} y={69} textAnchor="middle" fontSize="5" fill="#0E45A0" className="signal" style={{ animationDelay: `${delay}s` }}>T</text>
          </g>
        ))}
        <text x="140" y="115" textAnchor="middle" fontSize="9.5" fill="#5F6779" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">Thyroid sends too many/few hormone signals → affects metabolism</text>
      </svg>
    </div>
  );
}

function PlateletAnimation() {
  return (
    <div className="relative overflow-hidden">
      <style>{`
        @keyframes platelet-drift {
          0%   { transform: translateX(0); }
          100% { transform: translateX(-50px); }
        }
        @keyframes wound-pulse {
          0%,100% { fill:#FF6B6B; opacity:0.55; }
          50%      { fill:#FF6B6B; opacity:1; }
        }
        .plt { animation: platelet-drift 3.5s linear infinite; }
        .wound { animation: wound-pulse 1s ease-in-out infinite; }
      `}</style>
      <svg viewBox="0 0 280 120" width="100%" xmlns="http://www.w3.org/2000/svg">
        <defs><clipPath id="vessel-p"><rect x="0" y="24" width="280" height="62" rx="31"/></clipPath></defs>
        <text x="140" y="14" textAnchor="middle" fontSize="10" fill="#C22C2C" fontWeight="700" fontFamily="Consolas, Inconsolata, Menlo, monospace">LOW PLATELET COUNT</text>
        <rect x="0" y="24" width="280" height="62" rx="31" fill="#FF6B6B" fillOpacity="0.18" stroke="#C22C2C" strokeWidth="3"/>
        <rect x="4" y="28" width="272" height="54" rx="27" fill="#FFFFFF"/>
        <g clipPath="url(#vessel-p)">
          <g className="plt">
            {[55,130,205,280].map((x,i) => (
              <g key={i} transform={`translate(${x},55)`}>
                <ellipse rx="7" ry="4.5" fill="#FF6B6B" stroke="#C22C2C" strokeWidth="0.8" opacity="0.55"/>
                <circle r="2" fill="#C22C2C" opacity="0.7"/>
              </g>
            ))}
          </g>
          <ellipse cx="185" cy="55" rx="10" ry="7" fill="#FF6B6B" className="wound"/>
          <text x="185" y="43" textAnchor="middle" fontSize="8" fill="#C22C2C" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">leak!</text>
        </g>
        <text x="140" y="112" textAnchor="middle" fontSize="9.5" fill="#5F6779" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">↓ Too few platelets → bleeding won't stop easily</text>
      </svg>
    </div>
  );
}

function ImmuneAnimation() {
  return (
    <div className="relative overflow-hidden">
      <style>{`
        @keyframes wbc-hunt {
          0%,100% { transform: translate(0,0); }
          25%      { transform: translate(5px,-4px); }
          50%      { transform: translate(-3px,5px); }
          75%      { transform: translate(4px,3px); }
        }
        @keyframes germ-tremble {
          0%,100% { transform: scale(1); }
          50%      { transform: scale(1.12); }
        }
        .wbc { animation: wbc-hunt 2s ease-in-out infinite; }
        .germ { animation: germ-tremble 1.2s ease-in-out infinite; }
      `}</style>
      <svg viewBox="0 0 280 120" width="100%" xmlns="http://www.w3.org/2000/svg">
        <defs><clipPath id="vessel-w"><rect x="0" y="24" width="280" height="62" rx="31"/></clipPath></defs>
        <text x="140" y="14" textAnchor="middle" fontSize="10" fill="#0B7A6E" fontWeight="700" fontFamily="Consolas, Inconsolata, Menlo, monospace">ABNORMAL WHITE BLOOD CELL COUNT</text>
        <rect x="0" y="24" width="280" height="62" rx="31" fill="#14B8A6" fillOpacity="0.18" stroke="#0B7A6E" strokeWidth="3"/>
        <rect x="4" y="28" width="272" height="54" rx="27" fill="#FFFFFF"/>
        <g clipPath="url(#vessel-w)">
          {[[55,55],[115,48],[175,62],[235,52]].map(([cx,cy],i) => (
            <g key={i} transform={`translate(${cx},${cy})`} className="wbc" style={{ animationDelay:`${i*0.5}s` }}>
              <circle r="11" fill="#14B8A6" stroke="#0B7A6E" strokeWidth="1.5" opacity="0.55"/>
              <circle r="4.5" fill="#0B7A6E" opacity="0.7"/>
            </g>
          ))}
          {[[80,55],[200,50]].map(([cx,cy],i) => (
            <g key={i} transform={`translate(${cx},${cy})`} className="germ" style={{ animationDelay:`${i*0.7}s` }}>
              {[0,60,120,180,240,300].map((deg,j) => (
                <line key={j} x1="0" y1="0" x2={Math.cos(deg*Math.PI/180)*7} y2={Math.sin(deg*Math.PI/180)*7} stroke="#C22C2C" strokeWidth="1.5" strokeLinecap="round"/>
              ))}
              <circle r="4" fill="#FF6B6B" stroke="#C22C2C" strokeWidth="1"/>
            </g>
          ))}
        </g>
        <text x="140" y="112" textAnchor="middle" fontSize="9.5" fill="#5F6779" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">WBCs fighting infection/inflammation — count signal matters</text>
      </svg>
    </div>
  );
}

function GenericAnimation() {
  return (
    <div className="relative overflow-hidden">
      <style>{`
        @keyframes pulse-line {
          0%,100% { stroke-dashoffset: 0; }
          50%      { stroke-dashoffset: -30; }
        }
        @keyframes alert-pop {
          0%,100% { transform: scale(1); }
          50%      { transform: scale(1.15); }
        }
        .ecg-line { animation: pulse-line 1.5s linear infinite; stroke-dasharray: 6 3; }
        .alert-icon { animation: alert-pop 1.2s ease-in-out infinite; }
      `}</style>
      <svg viewBox="0 0 280 110" width="100%" xmlns="http://www.w3.org/2000/svg">
        <text x="140" y="13" textAnchor="middle" fontSize="10" fill="#C22C2C" fontWeight="700" fontFamily="Consolas, Inconsolata, Menlo, monospace">ABNORMAL READING DETECTED</text>
        <rect x="20" y="20" width="240" height="70" rx="12" fill="#FF6B6B" fillOpacity="0.08" stroke="#FF6B6B" strokeWidth="1.5"/>
        <path d="M30,55 L70,55 L80,30 L90,80 L100,40 L110,70 L120,55 L250,55" stroke="#C22C2C" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="90" cy="80" r="4" fill="#FFFFFF" stroke="#C22C2C" strokeWidth="1.5" className="alert-icon"/>
        <line x1="30" y1="55" x2="250" y2="55" stroke="#FF6B6B" strokeWidth="1" strokeDasharray="4 3" opacity="0.5"/>
        <g transform="translate(220,38)" className="alert-icon">
          <circle r="14" fill="#FFFFFF" stroke="#C22C2C" strokeWidth="2"/>
          <text y="1" textAnchor="middle" dominantBaseline="middle" fontSize="14" fill="#C22C2C" fontWeight="700">!</text>
        </g>
        <text x="140" y="104" textAnchor="middle" fontSize="9.5" fill="#5F6779" fontFamily="Calibri, Carlito, Segoe UI, system-ui, sans-serif">This parameter is outside the healthy range — consult your doctor</text>
      </svg>
    </div>
  );
}

function ConditionAnimation({ parameterName }: { parameterName: string }) {
  const type = detectAnimType(parameterName);
  const labels: Record<AnimType, string> = {
    anemia: 'Inside your bloodstream',
    sugar: 'Inside your blood vessels',
    cholesterol: 'Inside an artery',
    kidney: 'Inside your kidneys',
    liver: 'Inside your liver',
    thyroid: 'Your thyroid gland',
    platelet: 'Inside your blood vessels',
    immune: 'Inside your bloodstream',
    generic: 'What this means',
  };

  return (
    <div className="rounded-xl border border-brand-violet/20 bg-brand-violet/10 overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-brand-violet/20 bg-clinical-surface/60">
        <PlayCircle className="w-3.5 h-3.5 text-brand-violet" />
        <span className="text-xs font-semibold text-brand-violet">See what happens in your body</span>
        <span className="ml-auto text-xs text-clinical-muted">{labels[type]}</span>
      </div>
      <div className="px-3 py-3">
        {type === 'anemia'      && <AnemiaAnimation />}
        {type === 'sugar'       && <SugarAnimation />}
        {type === 'cholesterol' && <CholesterolAnimation />}
        {type === 'kidney'      && <KidneyAnimation />}
        {type === 'liver'       && <LiverAnimation />}
        {type === 'thyroid'     && <ThyroidAnimation />}
        {type === 'platelet'    && <PlateletAnimation />}
        {type === 'immune'      && <ImmuneAnimation />}
        {type === 'generic'     && <GenericAnimation />}
      </div>
    </div>
  );
}

// ─── Body Diagram ─────────────────────────────────────────────────────────────

function BodyDiagram({ highlight }: { highlight: string }) {
  // "kidney"/"lung" are unsided fallback highlights (see ORGAN_LABELS) — they
  // light up both organs on the diagram rather than guessing a side.
  const isHighlighted = (organ: string) =>
    organ === highlight ||
    (highlight === 'kidney' && (organ === 'left_kidney' || organ === 'right_kidney')) ||
    (highlight === 'lung' && (organ === 'left_lung' || organ === 'right_lung'));
  const glow = (organ: string) =>
    isHighlighted(organ)
      ? 'organ-highlight'
      : 'organ-normal';

  return (
    <div className="relative flex items-center justify-center">
      <svg
        viewBox="0 0 200 420"
        className="w-full max-w-[200px]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter id="glow-filter">
            <feGaussianBlur stdDeviation="3" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="glow-strong">
            <feGaussianBlur stdDeviation="4" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {highlight === 'blood' && (
          <ellipse cx="100" cy="210" rx="70" ry="160" fill="#FF6B6B" opacity="0.08" className="animate-pulse" />
        )}

        <path
          d="M62,82 C55,82 48,88 46,95 L43,120 L38,180 L36,260 L38,340 L45,400 L65,400 L70,340 L74,290 L100,285 L126,290 L130,340 L135,400 L155,400 L162,340 L164,260 L162,180 L157,120 L154,95 C152,88 145,82 138,82 L62,82Z"
          fill="#F5F7FB"
          stroke={highlight === 'skin' ? '#C22C2C' : '#C2C9D8'}
          strokeWidth={highlight === 'skin' ? 2.5 : 1.2}
          strokeDasharray={highlight === 'skin' ? '4 3' : undefined}
          className={highlight === 'skin' ? 'organ-highlight' : undefined}
          filter={highlight === 'skin' ? 'url(#glow-strong)' : undefined}
        />
        <line x1="86" y1="82" x2="43" y2="175" stroke="#C2C9D8" strokeWidth="8" strokeLinecap="round" />
        <line x1="114" y1="82" x2="157" y2="175" stroke="#C2C9D8" strokeWidth="8" strokeLinecap="round" />

        <circle cx="100" cy="37" r="28" fill="#F5F7FB" stroke="#C2C9D8" strokeWidth="1.2" />

        <ellipse cx="100" cy="33" rx="10" ry="11"
          fill={isHighlighted('brain') ? '#FF6B6B' : '#1153C0'}
          stroke={isHighlighted('brain') ? '#C22C2C' : '#0E45A0'}
          strokeWidth="1.2"
          className={glow('brain')}
          filter={isHighlighted('brain') ? 'url(#glow-strong)' : ''}
        />
        <path d="M94,28 Q100,23 106,28" fill="none" stroke={isHighlighted('brain') ? '#C22C2C' : '#0E45A0'} strokeWidth="0.8" />
        <path d="M92,33 Q96,30 100,33 Q104,30 108,33" fill="none" stroke={isHighlighted('brain') ? '#C22C2C' : '#0E45A0'} strokeWidth="0.8" />

        <rect x="93" y="62" width="14" height="20" rx="3"
          fill={isHighlighted('throat') ? '#FF6B6B' : '#1153C0'}
          stroke={isHighlighted('throat') ? '#C22C2C' : '#0E45A0'}
          strokeWidth="1"
          className={glow('throat')}
          filter={isHighlighted('throat') ? 'url(#glow-strong)' : ''}
        />

        <rect x="90" y="83" width="6" height="95" rx="3"
          fill={isHighlighted('esophagus') ? '#FF6B6B' : '#C99AA0'}
          stroke={isHighlighted('esophagus') ? '#C22C2C' : '#8A5A66'}
          strokeWidth="1"
          className={glow('esophagus')}
          filter={isHighlighted('esophagus') ? 'url(#glow-strong)' : ''}
        />

        <line x1="100" y1="80" x2="100" y2="395" stroke="#98A0B3" strokeWidth="3.5" strokeDasharray="3 3" opacity="0.3" />
        <rect x="97" y="80" width="6" height="200" rx="2"
          fill={isHighlighted('spine') ? '#FF6B6B' : 'transparent'}
          fillOpacity={isHighlighted('spine') ? 0.5 : 1}
          stroke={isHighlighted('spine') ? '#C22C2C' : 'none'}
          strokeWidth="1"
          className={glow('spine')}
          filter={isHighlighted('spine') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="72" cy="126" rx="20" ry="33"
          fill={isHighlighted('right_lung') ? '#FF6B6B' : '#1153C0'}
          stroke={isHighlighted('right_lung') ? '#C22C2C' : '#0E45A0'}
          strokeWidth="1.2"
          className={glow('right_lung')}
          filter={isHighlighted('right_lung') ? 'url(#glow-strong)' : ''}
        />
        <ellipse cx="128" cy="126" rx="20" ry="33"
          fill={isHighlighted('left_lung') ? '#FF6B6B' : '#1153C0'}
          stroke={isHighlighted('left_lung') ? '#C22C2C' : '#0E45A0'}
          strokeWidth="1.2"
          className={glow('left_lung')}
          filter={isHighlighted('left_lung') ? 'url(#glow-strong)' : ''}
        />

        <path
          d="M103,125 C103,118 110,113 116,116 C122,119 122,126 118,130 C115,133 110,138 103,143 C96,138 91,133 88,130 C84,126 84,119 90,116 C96,113 103,118 103,125Z"
          fill={isHighlighted('heart') ? '#FF6B6B' : '#F3B7BD'}
          stroke={isHighlighted('heart') ? '#C22C2C' : '#C99AA0'}
          strokeWidth="1.2"
          className={glow('heart')}
          filter={isHighlighted('heart') ? 'url(#glow-strong)' : ''}
        />

        <path
          d="M48,165 C60,155 80,162 100,158 C120,162 140,155 152,165 C148,172 100,174 48,165Z"
          fill={isHighlighted('diaphragm') ? '#FF6B6B' : '#E2E6EE'}
          stroke={isHighlighted('diaphragm') ? '#C22C2C' : '#98A0B3'}
          strokeWidth="1.2"
          className={glow('diaphragm')}
          filter={isHighlighted('diaphragm') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="76" cy="193" rx="26" ry="18"
          fill={isHighlighted('liver') ? '#FF6B6B' : '#D97706'}
          stroke={isHighlighted('liver') ? '#C22C2C' : '#92400E'}
          strokeWidth="1.2"
          className={glow('liver')}
          filter={isHighlighted('liver') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="120" cy="192" rx="19" ry="16"
          fill={isHighlighted('stomach') ? '#FF6B6B' : '#10B981'}
          stroke={isHighlighted('stomach') ? '#C22C2C' : '#0A7D5A'}
          strokeWidth="1.2"
          className={glow('stomach')}
          filter={isHighlighted('stomach') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="145" cy="184" rx="10" ry="15"
          fill={isHighlighted('spleen') ? '#FF6B6B' : '#7A2F4A'}
          stroke={isHighlighted('spleen') ? '#C22C2C' : '#5C2338'}
          strokeWidth="1"
          className={glow('spleen')}
          filter={isHighlighted('spleen') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="90" cy="212" rx="8" ry="6"
          fill={isHighlighted('gallbladder') ? '#FF6B6B' : '#F59E0B'}
          stroke={isHighlighted('gallbladder') ? '#C22C2C' : '#8A5A0B'}
          strokeWidth="1"
          className={glow('gallbladder')}
          filter={isHighlighted('gallbladder') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="100" cy="222" rx="22" ry="7"
          fill={isHighlighted('pancreas') ? '#FF6B6B' : '#F59E0B'}
          stroke={isHighlighted('pancreas') ? '#C22C2C' : '#8A5A0B'}
          strokeWidth="1"
          className={glow('pancreas')}
          filter={isHighlighted('pancreas') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="68" cy="228" rx="11" ry="16"
          fill={isHighlighted('right_kidney') ? '#FF6B6B' : '#7A2FC0'}
          stroke={isHighlighted('right_kidney') ? '#C22C2C' : '#7A2FC0'}
          strokeWidth="1"
          className={glow('right_kidney')}
          filter={isHighlighted('right_kidney') ? 'url(#glow-strong)' : ''}
        />
        <ellipse cx="132" cy="228" rx="11" ry="16"
          fill={isHighlighted('left_kidney') ? '#FF6B6B' : '#7A2FC0'}
          stroke={isHighlighted('left_kidney') ? '#C22C2C' : '#7A2FC0'}
          strokeWidth="1"
          className={glow('left_kidney')}
          filter={isHighlighted('left_kidney') ? 'url(#glow-strong)' : ''}
        />

        {/* Adrenal glands sit atop each kidney — always drawn together since
            lab findings (cortisol, aldosterone) are never reported per side. */}
        <path d="M62,210 L68,203 L74,210 C74,214 70,216 68,216 C66,216 62,214 62,210Z"
          fill={isHighlighted('adrenal_glands') ? '#FF6B6B' : '#F5A623'}
          stroke={isHighlighted('adrenal_glands') ? '#C22C2C' : '#8A5A0B'}
          strokeWidth="1"
          className={glow('adrenal_glands')}
          filter={isHighlighted('adrenal_glands') ? 'url(#glow-strong)' : ''}
        />
        <path d="M126,210 L132,203 L138,210 C138,214 134,216 132,216 C130,216 126,214 126,210Z"
          fill={isHighlighted('adrenal_glands') ? '#FF6B6B' : '#F5A623'}
          stroke={isHighlighted('adrenal_glands') ? '#C22C2C' : '#8A5A0B'}
          strokeWidth="1"
          className={glow('adrenal_glands')}
          filter={isHighlighted('adrenal_glands') ? 'url(#glow-strong)' : ''}
        />

        <path
          d="M82,242 C82,242 78,258 80,272 C82,286 90,295 100,295 C110,295 118,286 120,272 C122,258 118,242 118,242 C115,252 110,258 100,260 C90,258 85,252 82,242Z"
          fill={isHighlighted('small_intestine') ? '#FF6B6B' : '#F59E0B'}
          stroke={isHighlighted('small_intestine') ? '#C22C2C' : '#8A5A0B'}
          strokeWidth="1"
          className={glow('small_intestine')}
          filter={isHighlighted('small_intestine') ? 'url(#glow-strong)' : ''}
        />
        <path d="M86,248 C90,253 95,255 100,254 C105,255 110,253 114,248" fill="none" stroke={isHighlighted('small_intestine') ? '#C22C2C' : '#8A5A0B'} strokeWidth="0.8" />
        <path d="M85,255 C90,260 95,262 100,261 C105,262 110,260 115,255" fill="none" stroke={isHighlighted('small_intestine') ? '#C22C2C' : '#8A5A0B'} strokeWidth="0.8" />

        <path
          d="M66,240 L66,300 Q66,310 76,310 L124,310 Q134,310 134,300 L134,240 Q120,244 100,244 Q80,244 66,240Z"
          fill={isHighlighted('large_intestine') ? '#FF6B6B' : '#F59E0B'}
          fillOpacity={isHighlighted('large_intestine') ? 0.3 : 0.2}
          stroke={isHighlighted('large_intestine') ? '#C22C2C' : '#8A5A0B'}
          strokeWidth="1.2"
          strokeDasharray={isHighlighted('large_intestine') ? '0' : '3 2'}
          className={glow('large_intestine')}
          filter={isHighlighted('large_intestine') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="100" cy="306" rx="15" ry="10"
          fill={isHighlighted('bladder') ? '#FF6B6B' : '#F0C419'}
          stroke={isHighlighted('bladder') ? '#C22C2C' : '#8A6D0B'}
          strokeWidth="1"
          className={glow('bladder')}
          filter={isHighlighted('bladder') ? 'url(#glow-strong)' : ''}
        />

        <path
          d="M86,316 C86,316 88,325 92,330 Q100,336 108,330 C112,325 114,316 114,316"
          fill={isHighlighted('uterus') ? '#FF6B6B' : '#E24D66'}
          stroke={isHighlighted('uterus') ? '#C22C2C' : '#E24D66'}
          strokeWidth="1"
          className={glow('uterus')}
          filter={isHighlighted('uterus') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="100" cy="322" rx="11" ry="7"
          fill={isHighlighted('prostate') ? '#FF6B6B' : '#1153C0'}
          stroke={isHighlighted('prostate') ? '#C22C2C' : '#0E45A0'}
          strokeWidth="1"
          className={glow('prostate')}
          filter={isHighlighted('prostate') ? 'url(#glow-strong)' : ''}
        />

        {highlight && highlight !== 'general' && highlight !== 'blood' && (
          <g>
            {highlight === 'brain' && <line x1="110" y1="30" x2="155" y2="15" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'throat' && <line x1="107" y1="70" x2="155" y2="58" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'heart' && <line x1="103" y1="130" x2="155" y2="120" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {(highlight === 'right_lung' || highlight === 'lung') && <line x1="52" y1="120" x2="15" y2="108" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {(highlight === 'left_lung' || highlight === 'lung') && <line x1="148" y1="120" x2="185" y2="108" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'diaphragm' && <line x1="100" y1="165" x2="155" y2="152" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'liver' && <line x1="50" y1="188" x2="15" y2="178" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'stomach' && <line x1="139" y1="188" x2="175" y2="178" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'gallbladder' && <line x1="82" y1="210" x2="15" y2="205" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'pancreas' && <line x1="100" y1="229" x2="155" y2="235" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'spleen' && <line x1="153" y1="184" x2="185" y2="170" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {(highlight === 'right_kidney' || highlight === 'kidney') && <line x1="57" y1="228" x2="15" y2="228" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {(highlight === 'left_kidney' || highlight === 'kidney') && <line x1="143" y1="228" x2="185" y2="228" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'adrenal_glands' && <line x1="68" y1="205" x2="20" y2="190" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'small_intestine' && <line x1="100" y1="268" x2="155" y2="275" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'large_intestine' && <line x1="66" y1="270" x2="15" y2="270" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'esophagus' && <line x1="96" y1="120" x2="20" y2="110" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'bladder' && <line x1="115" y1="306" x2="165" y2="300" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'spine' && <line x1="103" y1="180" x2="155" y2="180" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'uterus' && <line x1="86" y1="322" x2="25" y2="332" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'prostate' && <line x1="111" y1="322" x2="165" y2="332" stroke="#C22C2C" strokeWidth="1" strokeDasharray="3 2" />}
          </g>
        )}
      </svg>

      {highlight && !DIFFUSE_HIGHLIGHTS.has(highlight) && (
        <div className="absolute top-2 right-2 flex items-center gap-1 bg-clinical-urgent-deep text-white text-[10px] font-semibold px-2 py-1 rounded-full shadow-md">
          <MapPin className="w-2.5 h-2.5" />
          {ORGAN_LABELS[highlight] || highlight}
        </div>
      )}
      {highlight === 'blood' && (
        <div className="absolute top-2 right-2 flex items-center gap-1 bg-clinical-urgent-deep text-white text-[10px] font-semibold px-2 py-1 rounded-full shadow-md">
          <MapPin className="w-2.5 h-2.5" />
          Whole bloodstream
        </div>
      )}
      {highlight === 'skin' && (
        <div className="absolute top-2 right-2 flex items-center gap-1 bg-clinical-urgent-deep text-white text-[10px] font-semibold px-2 py-1 rounded-full shadow-md">
          <MapPin className="w-2.5 h-2.5" />
          Skin surface
        </div>
      )}

      <style>{`
        .organ-highlight {
          animation: organ-pulse 1.4s ease-in-out infinite;
        }
        @keyframes organ-pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.65; }
        }
      `}</style>
    </div>
  );
}

// ─── Main Modal ───────────────────────────────────────────────────────────────

/**
 * Whatever went wrong, the patient still sees the technical wording the
 * client already holds — the explainer is never a dead end. Only the note
 * changes, and it must describe what ACTUALLY happened: telling somebody the
 * server was unreachable when it answered with a paywall (or refused the
 * report outright) sends them hunting for a connection or upload problem
 * that doesn't exist.
 */
function fallbackExplainer(
  parameterName: string,
  explanation: string,
  source: ExplanationSource,
  severityNote: string,
): ExplainerData {
  return {
    simpleExplanation: explanation || `"${parameterName}" is a finding from your report.`,
    whereInBody: '',
    whatHappens: '',
    highlight: 'general',
    severity_note: severityNote,
    source,
  };
}

export default function ConditionExplainerModal({ parameterName, value, explanation, severityTag, onClose, locked, reportId, onUnlocked, onNeedCredits, cachedData, onLoaded }: Props) {
  const [loading, setLoading] = useState(!cachedData);
  const [data, setData] = useState<ExplainerData | null>(cachedData ?? null);
  // The server answered 402 even though the client believed this finding was
  // unlocked (a stale `locked` prop, or the report was re-locked elsewhere).
  // Surfacing the unlock control is the only honest response to that.
  const [serverLocked, setServerLocked] = useState(false);

  const showAnimation = severityTag === 'below_line' || severityTag === 'danger';

  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (locked) { setLoading(false); return; }
    // Already have an explanation for this exact finding from earlier in the
    // session (retryCount === 0 means this isn't an explicit "Try again") —
    // reuse it instead of spending another AI call to regenerate the same
    // answer.
    if (cachedData && retryCount === 0) {
      setData(cachedData);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setServerLocked(false);

    const fail = (source: ExplanationSource, note: string) => {
      if (cancelled) return;
      const fallback = fallbackExplainer(parameterName, explanation, source, note);
      setData(fallback);
      onLoaded?.(fallback);
    };

    const fetchExplanation = async () => {
      let res: Response;
      try {
        res = await fetch('/api/explain-condition', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ parameterName, value, explanation, reportId }),
        });
      } catch {
        // fetch() only rejects when no response ever arrived — this is the
        // ONE case where blaming the network is true.
        fail(
          'offline',
          "We couldn't reach the server — you may be offline. Check your connection and try again. This is the original wording from your report.",
        );
        if (!cancelled) setLoading(false);
        return;
      }

      try {
        // A response DID arrive: from here on the reason is the server's, and
        // each status gets wording that matches it.
        if (res.status === 402) {
          if (!cancelled) setServerLocked(true);
          fail(
            'locked',
            'The plain-language explainer is part of Premium Insights for this report. Unlock it above to generate one — there is nothing wrong with your report or your upload.',
          );
          return;
        }
        if (res.status === 401) {
          fail(
            'signed_out',
            'Your session has expired, so the explainer could not run. Sign in again and re-open this finding. This is the original wording from your report.',
          );
          return;
        }
        if (res.status === 403) {
          fail(
            'access_denied',
            "This report belongs to a different account than the one you're signed in with, so the server wouldn't explain it. Sign in with the account that uploaded it. This is the original wording from your report.",
          );
          return;
        }
        if (res.status === 404) {
          fail(
            'not_found',
            "The server no longer has this report, so it couldn't generate a simpler explanation for it. This is the original wording from your report.",
          );
          return;
        }
        if (!res.ok) {
          fail(
            'server_error',
            `The server refused this request (error ${res.status}) — this is not a problem with your connection or your report. This is the original wording from your report.`,
          );
          return;
        }
        const json = await res.json();
        if (cancelled) return;
        setData(json);
        onLoaded?.(json);
      } catch {
        // The response arrived but couldn't be read as JSON — still a
        // server-side fault, not a connectivity one.
        fail(
          'server_error',
          "The server's reply couldn't be read, so we couldn't generate a simpler explanation. This is the original wording from your report.",
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchExplanation();
    return () => { cancelled = true; };
  }, [parameterName, value, explanation, retryCount, locked]);

  return createPortal(
    <div className="clinical-modal clinical-modal-backdrop fixed inset-0 z-[9999] flex items-center justify-center p-4 md:pl-64">
      <div className="clinical-modal-panel w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="modal-header flex items-center justify-between px-6 py-4 sticky top-0 z-10">
          <div>
            <h2 className="modal-title text-lg flex items-center gap-2">
              <Info className="w-5 h-5 text-clinical-primary" />
              What is <span className="text-clinical-teal-deep">{parameterName}</span>?
            </h2>
            <p className="modal-kicker mt-0.5">AI-powered plain language explanation with body diagram</p>
          </div>
          <button
            onClick={onClose}
            className="modal-close transition-colors p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {locked && (
            <LockedSection
              locked
              cost={0.5}
              reportId={reportId ?? ''}
              label="Condition explainer is part of Premium Insights"
              onUnlocked={(r) => onUnlocked?.(r)}
              onNeedCredits={() => onNeedCredits?.()}
            >
              {null}
            </LockedSection>
          )}

          {!locked && serverLocked && reportId && (
            <div className="mb-5">
              <LockedSection
                locked
                cost={0.5}
                reportId={reportId}
                label="Condition explainer is part of Premium Insights"
                onUnlocked={(r) => {
                  onUnlocked?.(r);
                  // The gate is gone — fetch the real explanation instead of
                  // leaving the patient on the fallback wording.
                  setServerLocked(false);
                  setRetryCount((c) => c + 1);
                }}
                onNeedCredits={() => onNeedCredits?.()}
              >
                {null}
              </LockedSection>
            </div>
          )}

          {!locked && loading && (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-8 h-8 text-clinical-primary animate-spin" />
              <p className="text-clinical-muted text-sm">Generating explanation & diagram...</p>
            </div>
          )}

          {!locked && data && !loading && (
            <div className="flex flex-col md:flex-row gap-6">
              <div className="md:w-[200px] flex-shrink-0">
                <p className="text-xs font-semibold font-mono text-clinical-muted uppercase tracking-wide mb-2 text-center">
                  Location in Body
                </p>
                <BodyDiagram highlight={data.highlight} />
                {data.highlight && ORGAN_LABELS[data.highlight] && !DIFFUSE_HIGHLIGHTS.has(data.highlight) && (
                  <p className="text-center text-xs text-clinical-muted mt-2">
                    Affected area: <span className="font-medium text-clinical-urgent-deep">{ORGAN_LABELS[data.highlight]}</span>
                  </p>
                )}
                {data.highlight === 'blood' && (
                  <p className="text-center text-xs text-clinical-muted mt-2">
                    Affects your <span className="font-medium text-clinical-urgent-deep">whole bloodstream</span>, not one organ
                  </p>
                )}
                {data.highlight === 'skin' && (
                  <p className="text-center text-xs text-clinical-muted mt-2">
                    Affects the <span className="font-medium text-clinical-urgent-deep">skin surface</span>, not one organ
                  </p>
                )}
              </div>

              <div className="flex-1 space-y-4">
                <div className="bg-clinical-primary/10 border border-clinical-primary/20 rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-clinical-primary-deep mb-1.5 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5" />
                    What is it?
                  </h3>
                  <p className="text-sm text-clinical-muted leading-relaxed">{data.simpleExplanation}</p>
                </div>

                <div className="bg-clinical-monitor/10 border border-clinical-monitor/20 rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-clinical-monitor-deep mb-1.5 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    Where in your body?
                  </h3>
                  <p className="text-sm text-clinical-muted leading-relaxed">
                    {data.whereInBody || diffuseSystemNote(parameterName, data.highlight)}
                  </p>
                </div>

                {showAnimation && (
                  <ConditionAnimation parameterName={parameterName} />
                )}

                {data.whatHappens && (
                  <div className="bg-clinical-discuss/10 border border-clinical-discuss/20 rounded-xl p-4">
                    <h3 className="text-sm font-semibold text-clinical-discuss-deep mb-1.5 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5" />
                      What happens?
                    </h3>
                    <p className="text-sm text-clinical-muted leading-relaxed">{data.whatHappens}</p>
                  </div>
                )}

                <div className="bg-clinical-teal/10 border border-clinical-teal/20 rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-clinical-teal-deep mb-1.5">What this means for you</h3>
                  <p className="text-sm text-clinical-muted leading-relaxed">{data.severity_note}</p>
                </div>

                {data.source && SOURCE_NOTE[data.source] && (
                  <p className="text-xs text-clinical-muted pt-2 border-t border-clinical-border">
                    {SOURCE_NOTE[data.source]}
                    {RETRYABLE_SOURCES.has(data.source) && (
                      <button
                        onClick={() => setRetryCount((c) => c + 1)}
                        className="ml-2 underline hover:text-clinical-ink"
                      >
                        Try again
                      </button>
                    )}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
