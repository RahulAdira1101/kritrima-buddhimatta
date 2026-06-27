import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, MapPin, Info, Zap } from 'lucide-react';

interface ExplainerData {
  simpleExplanation: string;
  whereInBody: string;
  whatHappens: string;
  highlight: string;
  severity_note: string;
}

interface Props {
  parameterName: string;
  value: string;
  explanation: string;
  onClose: () => void;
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
  left_kidney: 'Left Kidney',
  right_kidney: 'Right Kidney',
  small_intestine: 'Small Intestine',
  large_intestine: 'Large Intestine',
  spine: 'Spine',
  blood: 'Bloodstream',
  uterus: 'Uterus',
  prostate: 'Prostate',
  general: 'Body',
};

function BodyDiagram({ highlight }: { highlight: string }) {
  const isHighlighted = (organ: string) => organ === highlight;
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
          <ellipse cx="100" cy="210" rx="70" ry="160" fill="rgba(239,68,68,0.08)" className="animate-pulse" />
        )}

        <path
          d="M62,82 C55,82 48,88 46,95 L43,120 L38,180 L36,260 L38,340 L45,400 L65,400 L70,340 L74,290 L100,285 L126,290 L130,340 L135,400 L155,400 L162,340 L164,260 L162,180 L157,120 L154,95 C152,88 145,82 138,82 L62,82Z"
          fill="#f0f4f8"
          stroke="#cbd5e1"
          strokeWidth="1.2"
        />
        <line x1="86" y1="82" x2="43" y2="175" stroke="#cbd5e1" strokeWidth="8" strokeLinecap="round" />
        <line x1="114" y1="82" x2="157" y2="175" stroke="#cbd5e1" strokeWidth="8" strokeLinecap="round" />

        <circle cx="100" cy="37" r="28" fill="#f0f4f8" stroke="#cbd5e1" strokeWidth="1.2" />

        <ellipse cx="100" cy="33" rx="10" ry="11"
          fill={isHighlighted('brain') ? '#f87171' : '#dbeafe'}
          stroke={isHighlighted('brain') ? '#ef4444' : '#93c5fd'}
          strokeWidth="1.2"
          className={glow('brain')}
          filter={isHighlighted('brain') ? 'url(#glow-strong)' : ''}
        />
        <path d="M94,28 Q100,23 106,28" fill="none" stroke={isHighlighted('brain') ? '#ef4444' : '#93c5fd'} strokeWidth="0.8" />
        <path d="M92,33 Q96,30 100,33 Q104,30 108,33" fill="none" stroke={isHighlighted('brain') ? '#ef4444' : '#93c5fd'} strokeWidth="0.8" />

        <rect x="93" y="62" width="14" height="20" rx="3"
          fill={isHighlighted('throat') ? '#f87171' : '#e0f2fe'}
          stroke={isHighlighted('throat') ? '#ef4444' : '#7dd3fc'}
          strokeWidth="1"
          className={glow('throat')}
          filter={isHighlighted('throat') ? 'url(#glow-strong)' : ''}
        />

        <line x1="100" y1="80" x2="100" y2="395" stroke="#94a3b8" strokeWidth="3.5" strokeDasharray="3 3" opacity="0.3" />
        <rect x="97" y="80" width="6" height="200" rx="2"
          fill={isHighlighted('spine') ? 'rgba(248,113,113,0.5)' : 'transparent'}
          stroke={isHighlighted('spine') ? '#ef4444' : 'none'}
          strokeWidth="1"
          className={glow('spine')}
          filter={isHighlighted('spine') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="72" cy="126" rx="20" ry="33"
          fill={isHighlighted('right_lung') ? '#fca5a5' : '#dbeafe'}
          stroke={isHighlighted('right_lung') ? '#ef4444' : '#93c5fd'}
          strokeWidth="1.2"
          className={glow('right_lung')}
          filter={isHighlighted('right_lung') ? 'url(#glow-strong)' : ''}
        />
        <ellipse cx="128" cy="126" rx="20" ry="33"
          fill={isHighlighted('left_lung') ? '#fca5a5' : '#dbeafe'}
          stroke={isHighlighted('left_lung') ? '#ef4444' : '#93c5fd'}
          strokeWidth="1.2"
          className={glow('left_lung')}
          filter={isHighlighted('left_lung') ? 'url(#glow-strong)' : ''}
        />

        <path
          d="M103,125 C103,118 110,113 116,116 C122,119 122,126 118,130 C115,133 110,138 103,143 C96,138 91,133 88,130 C84,126 84,119 90,116 C96,113 103,118 103,125Z"
          fill={isHighlighted('heart') ? '#f87171' : '#fecaca'}
          stroke={isHighlighted('heart') ? '#ef4444' : '#f87171'}
          strokeWidth="1.2"
          className={glow('heart')}
          filter={isHighlighted('heart') ? 'url(#glow-strong)' : ''}
        />

        <path
          d="M48,165 C60,155 80,162 100,158 C120,162 140,155 152,165 C148,172 100,174 48,165Z"
          fill={isHighlighted('diaphragm') ? '#f87171' : '#e2e8f0'}
          stroke={isHighlighted('diaphragm') ? '#ef4444' : '#94a3b8'}
          strokeWidth="1.2"
          className={glow('diaphragm')}
          filter={isHighlighted('diaphragm') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="76" cy="193" rx="26" ry="18"
          fill={isHighlighted('liver') ? '#f87171' : '#fed7aa'}
          stroke={isHighlighted('liver') ? '#ef4444' : '#fb923c'}
          strokeWidth="1.2"
          className={glow('liver')}
          filter={isHighlighted('liver') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="120" cy="192" rx="19" ry="16"
          fill={isHighlighted('stomach') ? '#f87171' : '#d1fae5'}
          stroke={isHighlighted('stomach') ? '#ef4444' : '#6ee7b7'}
          strokeWidth="1.2"
          className={glow('stomach')}
          filter={isHighlighted('stomach') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="90" cy="212" rx="8" ry="6"
          fill={isHighlighted('gallbladder') ? '#f87171' : '#fef08a'}
          stroke={isHighlighted('gallbladder') ? '#ef4444' : '#facc15'}
          strokeWidth="1"
          className={glow('gallbladder')}
          filter={isHighlighted('gallbladder') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="100" cy="222" rx="22" ry="7"
          fill={isHighlighted('pancreas') ? '#f87171' : '#fde68a'}
          stroke={isHighlighted('pancreas') ? '#ef4444' : '#f59e0b'}
          strokeWidth="1"
          className={glow('pancreas')}
          filter={isHighlighted('pancreas') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="68" cy="228" rx="11" ry="16"
          fill={isHighlighted('right_kidney') ? '#f87171' : '#e9d5ff'}
          stroke={isHighlighted('right_kidney') ? '#ef4444' : '#c084fc'}
          strokeWidth="1"
          className={glow('right_kidney')}
          filter={isHighlighted('right_kidney') ? 'url(#glow-strong)' : ''}
        />
        <ellipse cx="132" cy="228" rx="11" ry="16"
          fill={isHighlighted('left_kidney') ? '#f87171' : '#e9d5ff'}
          stroke={isHighlighted('left_kidney') ? '#ef4444' : '#c084fc'}
          strokeWidth="1"
          className={glow('left_kidney')}
          filter={isHighlighted('left_kidney') ? 'url(#glow-strong)' : ''}
        />

        <path
          d="M82,242 C82,242 78,258 80,272 C82,286 90,295 100,295 C110,295 118,286 120,272 C122,258 118,242 118,242 C115,252 110,258 100,260 C90,258 85,252 82,242Z"
          fill={isHighlighted('small_intestine') ? '#f87171' : '#fef9c3'}
          stroke={isHighlighted('small_intestine') ? '#ef4444' : '#fde047'}
          strokeWidth="1"
          className={glow('small_intestine')}
          filter={isHighlighted('small_intestine') ? 'url(#glow-strong)' : ''}
        />
        <path d="M86,248 C90,253 95,255 100,254 C105,255 110,253 114,248" fill="none" stroke={isHighlighted('small_intestine') ? '#ef4444' : '#fde047'} strokeWidth="0.8" />
        <path d="M85,255 C90,260 95,262 100,261 C105,262 110,260 115,255" fill="none" stroke={isHighlighted('small_intestine') ? '#ef4444' : '#fde047'} strokeWidth="0.8" />

        <path
          d="M66,240 L66,300 Q66,310 76,310 L124,310 Q134,310 134,300 L134,240 Q120,244 100,244 Q80,244 66,240Z"
          fill={isHighlighted('large_intestine') ? 'rgba(248,113,113,0.3)' : 'rgba(253,224,71,0.2)'}
          stroke={isHighlighted('large_intestine') ? '#ef4444' : '#fbbf24'}
          strokeWidth="1.2"
          strokeDasharray={isHighlighted('large_intestine') ? '0' : '3 2'}
          className={glow('large_intestine')}
          filter={isHighlighted('large_intestine') ? 'url(#glow-strong)' : ''}
        />

        <path
          d="M86,316 C86,316 88,325 92,330 Q100,336 108,330 C112,325 114,316 114,316"
          fill={isHighlighted('uterus') ? '#f87171' : '#fbcfe8'}
          stroke={isHighlighted('uterus') ? '#ef4444' : '#f472b6'}
          strokeWidth="1"
          className={glow('uterus')}
          filter={isHighlighted('uterus') ? 'url(#glow-strong)' : ''}
        />

        <ellipse cx="100" cy="322" rx="11" ry="7"
          fill={isHighlighted('prostate') ? '#f87171' : '#bfdbfe'}
          stroke={isHighlighted('prostate') ? '#ef4444' : '#60a5fa'}
          strokeWidth="1"
          className={glow('prostate')}
          filter={isHighlighted('prostate') ? 'url(#glow-strong)' : ''}
        />

        {highlight && highlight !== 'general' && highlight !== 'blood' && (
          <g>
            {highlight === 'brain' && <line x1="110" y1="30" x2="155" y2="15" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'throat' && <line x1="107" y1="70" x2="155" y2="58" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'heart' && <line x1="103" y1="130" x2="155" y2="120" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'right_lung' && <line x1="52" y1="120" x2="15" y2="108" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'left_lung' && <line x1="148" y1="120" x2="185" y2="108" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'diaphragm' && <line x1="100" y1="165" x2="155" y2="152" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'liver' && <line x1="50" y1="188" x2="15" y2="178" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'stomach' && <line x1="139" y1="188" x2="175" y2="178" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'gallbladder' && <line x1="82" y1="210" x2="15" y2="205" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'pancreas' && <line x1="100" y1="229" x2="155" y2="235" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'right_kidney' && <line x1="57" y1="228" x2="15" y2="228" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'left_kidney' && <line x1="143" y1="228" x2="185" y2="228" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'small_intestine' && <line x1="100" y1="268" x2="155" y2="275" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'large_intestine' && <line x1="66" y1="270" x2="15" y2="270" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'spine' && <line x1="103" y1="180" x2="155" y2="180" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'uterus' && <line x1="86" y1="322" x2="25" y2="332" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
            {highlight === 'prostate' && <line x1="111" y1="322" x2="165" y2="332" stroke="#ef4444" strokeWidth="1" strokeDasharray="3 2" />}
          </g>
        )}
      </svg>

      {highlight && highlight !== 'general' && highlight !== 'blood' && (
        <div className="absolute top-2 right-2 flex items-center gap-1 bg-red-500 text-white text-[10px] font-semibold px-2 py-1 rounded-full shadow-md">
          <MapPin className="w-2.5 h-2.5" />
          {ORGAN_LABELS[highlight] || highlight}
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

export default function ConditionExplainerModal({ parameterName, value, explanation, onClose }: Props) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ExplainerData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchExplanation = async () => {
      try {
        const res = await fetch('/api/explain-condition', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ parameterName, value, explanation }),
        });
        if (!res.ok) throw new Error('Failed to fetch');
        const json = await res.json();
        setData(json);
      } catch {
        setError('Could not load explanation. Please try again.');
      } finally {
        setLoading(false);
      }
    };
    fetchExplanation();
  }, [parameterName, value, explanation]);

  return createPortal(
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 md:pl-64">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 sticky top-0 bg-white z-10 rounded-t-2xl">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Info className="w-5 h-5 text-blue-500" />
              What is <span className="text-blue-600">{parameterName}</span>?
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">AI-powered plain language explanation with body diagram</p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors p-1 rounded-lg hover:bg-gray-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {loading && (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
              <p className="text-gray-500 text-sm">Generating explanation & diagram...</p>
            </div>
          )}

          {error && (
            <div className="text-center py-8 text-red-500 text-sm">{error}</div>
          )}

          {data && !loading && (
            <div className="flex flex-col md:flex-row gap-6">
              <div className="md:w-[200px] flex-shrink-0">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 text-center">
                  Location in Body
                </p>
                <BodyDiagram highlight={data.highlight} />
                {data.highlight && ORGAN_LABELS[data.highlight] && (
                  <p className="text-center text-xs text-gray-500 mt-2">
                    Affected area: <span className="font-medium text-red-500">{ORGAN_LABELS[data.highlight]}</span>
                  </p>
                )}
              </div>

              <div className="flex-1 space-y-4">
                <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-blue-800 mb-1.5 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5" />
                    What is it?
                  </h3>
                  <p className="text-sm text-gray-700 leading-relaxed">{data.simpleExplanation}</p>
                </div>

                <div className="bg-amber-50 border border-amber-100 rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-amber-800 mb-1.5 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    Where in your body?
                  </h3>
                  <p className="text-sm text-gray-700 leading-relaxed">{data.whereInBody}</p>
                </div>

                <div className="bg-orange-50 border border-orange-100 rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-orange-800 mb-1.5 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5" />
                    What happens?
                  </h3>
                  <p className="text-sm text-gray-700 leading-relaxed">{data.whatHappens}</p>
                </div>

                <div className="bg-green-50 border border-green-100 rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-green-800 mb-1.5">What this means for you</h3>
                  <p className="text-sm text-gray-700 leading-relaxed">{data.severity_note}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
