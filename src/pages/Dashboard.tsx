import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ReferenceLine,
  ReferenceArea, ResponsiveContainer, CartesianGrid, Dot
} from 'recharts';
import { ArrowLeft, TrendingUp, TrendingDown, Minus, Mail, CheckCircle, X, Loader2, Activity, AlertCircle, Upload } from 'lucide-react';
import { AnalysisResults, Finding } from '../components/LandingPage';

interface DashboardProps {
  user: { firstName: string; lastName: string; email: string };
  currentResults: AnalysisResults | null;
  onBack: () => void;
  onUploadNew: () => void;
}

interface HistoryReport {
  id: string;
  report_type: string;
  file_name: string;
  analysis_data: AnalysisResults;
  created_at: string;
}

interface TrendPoint {
  date: string;
  value: number;
  status: string;
  label: string;
  normalRange: string;
  unit: string;
}

interface TrendSeries {
  param: string;
  points: TrendPoint[];
  range: { min: number; max: number } | null;
  unit: string;
}

const CATEGORIES = [
  { name: 'Blood Count', keywords: ['hemoglobin', 'wbc', 'rbc', 'platelet', 'hematocrit', 'mcv', 'mch', 'mchc', 'neutrophil', 'lymphocyte', 'eosinophil', 'basophil', 'monocyte', 'blood count', 'leukocyte', 'esr', 'packed cell'], color: '#06b6d4', bg: '#ecfeff', border: '#a5f3fc', emoji: '🩸' },
  { name: 'Metabolic', keywords: ['glucose', 'hba1c', 'cholesterol', 'triglyceride', 'hdl', 'ldl', 'vldl', 'insulin', 'sugar', 'lipid', 'fasting'], color: '#f59e0b', bg: '#fffbeb', border: '#fde68a', emoji: '⚡' },
  { name: 'Liver', keywords: ['alt', 'sgpt', 'ast', 'sgot', 'bilirubin', 'albumin', 'alkaline phosphatase', 'ggt', 'total protein', 'liver', 'indirect bilirubin', 'direct bilirubin'], color: '#8b5cf6', bg: '#f5f3ff', border: '#ddd6fe', emoji: '🫀' },
  { name: 'Kidney', keywords: ['creatinine', 'urea', 'bun', 'egfr', 'kidney', 'potassium', 'sodium', 'chloride', 'bicarbonate', 'uric acid'], color: '#10b981', bg: '#f0fdf4', border: '#a7f3d0', emoji: '💚' },
  { name: 'Thyroid', keywords: ['tsh', 't3', 't4', 'thyroid', 'triiodothyronine', 'thyroxine', 'free t3', 'free t4'], color: '#f43f5e', bg: '#fff1f2', border: '#fecdd3', emoji: '🦋' },
  { name: 'Vitamins & Minerals', keywords: ['vitamin', 'b12', 'folate', 'iron', 'ferritin', 'calcium', 'd3', 'd2', 'zinc', 'magnesium', 'phosphorus', 'folic acid'], color: '#3b82f6', bg: '#eff6ff', border: '#bfdbfe', emoji: '💊' },
];

function getCategory(parameter: string) {
  const lower = parameter.toLowerCase();
  for (const cat of CATEGORIES) {
    if (cat.keywords.some(k => lower.includes(k))) return cat;
  }
  return null;
}

function parseNumber(val: string): number | null {
  if (!val) return null;
  const match = val.match(/[\d]+\.?[\d]*/);
  return match ? parseFloat(match[0]) : null;
}

function parseRange(range: string): { min: number; max: number } | null {
  if (!range) return null;
  const m1 = range.match(/([\d.]+)\s*[-–]\s*([\d.]+)/);
  if (m1) return { min: parseFloat(m1[1]), max: parseFloat(m1[2]) };
  const m2 = range.match(/[<≤]\s*([\d.]+)/);
  if (m2) return { min: 0, max: parseFloat(m2[1]) };
  const m3 = range.match(/[>≥]\s*([\d.]+)/);
  if (m3) return { min: parseFloat(m3[1]), max: parseFloat(m3[1]) * 3 };
  return null;
}

function formatDate(dateStr: string) {
  try {
    return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
  } catch { return dateStr; }
}

function CircleRing({ percentage, label, color, bg, border, emoji, normal, total }: {
  percentage: number; label: string; color: string; bg: string; border: string; emoji: string; normal: number; total: number;
}) {
  const r = 32;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.min(percentage, 100) / 100);
  return (
    <div className="flex items-center gap-4 p-4 rounded-2xl border" style={{ background: bg, borderColor: border }}>
      <div className="relative flex-shrink-0">
        <svg width="84" height="84" viewBox="0 0 84 84">
          <circle cx="42" cy="42" r={r} fill="none" stroke="#e5e7eb" strokeWidth="7" />
          <circle cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="7"
            strokeDasharray={circ} strokeDashoffset={offset}
            strokeLinecap="round" transform="rotate(-90 42 42)"
            style={{ transition: 'stroke-dashoffset 1s ease' }} />
          <text x="42" y="38" textAnchor="middle" fontSize="13" fontWeight="800" fill={color}>{Math.round(percentage)}%</text>
          <text x="42" y="53" textAnchor="middle" fontSize="18">{emoji}</text>
        </svg>
      </div>
      <div>
        <div className="font-bold text-gray-900 text-sm">{label}</div>
        <div className="text-xs text-gray-500 mt-0.5">{normal}/{total} normal</div>
        <div className="text-xs font-medium mt-1" style={{ color }}>
          {percentage >= 80 ? 'Excellent' : percentage >= 60 ? 'Good' : percentage >= 40 ? 'Fair' : 'Needs attention'}
        </div>
      </div>
    </div>
  );
}

interface CustomDotProps {
  cx?: number;
  cy?: number;
  payload?: { status?: string; value?: number };
}

function CustomDot({ cx, cy, payload }: CustomDotProps) {
  if (cx === undefined || cy === undefined || !payload) return null;
  const color = payload.status === 'normal' ? '#10b981' : payload.status === 'critical' ? '#ef4444' : '#f59e0b';
  return <circle cx={cx} cy={cy} r={5} fill={color} stroke="#fff" strokeWidth={2} />;
}

interface TrendChartProps {
  paramName: string;
  dataPoints: TrendPoint[];
  range: { min: number; max: number } | null;
  unit: string;
}

function TrendChart({ paramName, dataPoints, range, unit }: TrendChartProps) {
  const latest = dataPoints[dataPoints.length - 1];
  const prev = dataPoints[dataPoints.length - 2];
  const improved = prev && latest && latest.status !== 'critical' && (
    (prev.status === 'critical' && latest.status !== 'critical') ||
    (prev.status === 'warning' && latest.status === 'normal')
  );
  const worsened = prev && latest && (
    (prev.status === 'normal' && latest.status !== 'normal') ||
    (prev.status !== 'critical' && latest.status === 'critical')
  );

  const initial = range?.min ?? Math.min(...dataPoints.map(d => d.value)) * 0.8;
  const limit = range?.max ?? Math.max(...dataPoints.map(d => d.value)) * 1.2;
  const yMin = Math.min(initial * 0.9, ...dataPoints.map(d => d.value * 0.9));
  const yMax = Math.max(limit * 1.1, ...dataPoints.map(d => d.value * 1.1));

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-5 shadow-sm">
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
              style={{ background: 'linear-gradient(135deg, #06b6d4, #6366f1)' }}>
              {paramName.charAt(0).toUpperCase()}
            </div>
            <span className="font-bold text-gray-900">{paramName}</span>
          </div>
          <div className="text-xs text-gray-500 mt-1 ml-10">
            Current: <span className="font-semibold text-gray-800">{latest.value} {unit}</span>
          </div>
        </div>
        {improved && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-green-50 border border-green-200 rounded-full">
            <TrendingUp className="w-3.5 h-3.5 text-green-600" />
            <span className="text-xs font-semibold text-green-700">Improving!</span>
          </div>
        )}
        {worsened && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-200 rounded-full">
            <TrendingDown className="w-3.5 h-3.5 text-red-500" />
            <span className="text-xs font-semibold text-red-600">Needs attention</span>
          </div>
        )}
        {!improved && !worsened && prev && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-full">
            <Minus className="w-3.5 h-3.5 text-gray-500" />
            <span className="text-xs font-semibold text-gray-600">Stable</span>
          </div>
        )}
      </div>
      <ResponsiveContainer width="100%" height={160}>
        <LineChart data={dataPoints} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          {range && (
            <ReferenceArea y1={range.min} y2={range.max} fill="#dcfce7" fillOpacity={0.5} />
          )}
          {range && <ReferenceLine y={range.min} stroke="#86efac" strokeDasharray="4 2" strokeWidth={1} />}
          {range && <ReferenceLine y={range.max} stroke="#86efac" strokeDasharray="4 2" strokeWidth={1} />}
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
          <YAxis domain={[yMin, yMax]} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}
            formatter={(val: number) => [`${val} ${unit}`, paramName]}
            labelFormatter={(l) => `Date: ${l}`}
          />
          <Line type="monotone" dataKey="value" stroke="#6366f1" strokeWidth={2.5}
            dot={<CustomDot />} activeDot={{ r: 6 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

interface ReminderModalProps {
  email: string;
  patientName: string;
  followUpItems: string[];
  doctorName: string;
  reportDate: string;
  onClose: () => void;
}

function ReminderModal({ email, patientName, followUpItems, doctorName, reportDate, onClose }: ReminderModalProps) {
  const [recipientEmail, setRecipientEmail] = useState(email);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');

  const sendReminder = async () => {
    if (!recipientEmail.trim()) { setErr('Email is required'); return; }
    setSending(true);
    setErr('');
    try {
      const res = await fetch('/api/followup-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recipientEmail.trim(), patientName, followUpItems, doctorName, reportDate }),
      });
      if (res.ok) {
        setSent(true);
      } else {
        const d = await res.json();
        setErr(d.error || 'Failed to send reminder');
      }
    } catch {
      setErr('Something went wrong. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-cyan-50 rounded-xl flex items-center justify-center">
              <Mail className="w-4 h-4 text-cyan-600" />
            </div>
            <div>
              <h3 className="font-bold text-gray-900">Follow-up Reminder</h3>
              <p className="text-xs text-gray-500">Send a reminder to your email</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">
          {sent ? (
            <div className="text-center py-6">
              <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-3" />
              <h4 className="font-bold text-gray-900 mb-1">Reminder sent!</h4>
              <p className="text-sm text-gray-500">Check your inbox at <strong>{recipientEmail}</strong></p>
              <button onClick={onClose} className="mt-4 px-6 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl text-sm font-semibold transition-colors">Done</button>
            </div>
          ) : (
            <>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-4">
                <p className="text-xs font-semibold text-amber-800 mb-2">Follow-up tests included:</p>
                <ul className="space-y-1">
                  {followUpItems.slice(0, 5).map((item, i) => (
                    <li key={i} className="text-xs text-amber-700 flex items-start gap-1.5">
                      <span className="flex-shrink-0 mt-0.5">🔬</span>{item}
                    </li>
                  ))}
                  {followUpItems.length > 5 && <li className="text-xs text-amber-600">+{followUpItems.length - 5} more</li>}
                </ul>
              </div>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Send to email</label>
                <input
                  data-testid="input-reminder-email"
                  type="email"
                  value={recipientEmail}
                  onChange={e => { setRecipientEmail(e.target.value); setErr(''); }}
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  placeholder="your@email.com"
                />
                {err && <p className="mt-1 text-xs text-red-500">{err}</p>}
              </div>
              <button
                data-testid="button-send-reminder"
                onClick={sendReminder}
                disabled={sending}
                className="w-full py-3 text-white rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                style={{ background: 'linear-gradient(135deg, #06b6d4, #6366f1)' }}
              >
                {sending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending…</> : <><Mail className="w-4 h-4" /> Send Reminder</>}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function Dashboard({ user, currentResults, onBack, onUploadNew }: DashboardProps) {
  const [reports, setReports] = useState<HistoryReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [showReminderModal, setShowReminderModal] = useState(false);

  useEffect(() => {
    fetch(`/api/reports?email=${encodeURIComponent(user.email)}`)
      .then(r => r.ok ? r.json() : [])
      .then(setReports)
      .catch(() => setReports([]))
      .finally(() => setLoading(false));
  }, [user.email]);

  const latestReport = useMemo(() => reports[0] ?? null, [reports]);
  const prevReport = useMemo(() => reports[1] ?? null, [reports]);

  const latestFindings: Finding[] = useMemo(() => latestReport?.analysis_data?.findings ?? currentResults?.findings ?? [], [latestReport, currentResults]);
  const prevFindings: Finding[] = useMemo(() => prevReport?.analysis_data?.findings ?? [], [prevReport]);

  const categoryStats = useMemo(() => {
    return CATEGORIES.map(cat => {
      const matching = latestFindings.filter(f => getCategory(f.parameter) === cat);
      if (matching.length === 0) return null;
      const normal = matching.filter(f => f.status === 'normal').length;
      return { ...cat, normal, total: matching.length, percentage: Math.round((normal / matching.length) * 100) };
    }).filter(Boolean) as (typeof CATEGORIES[0] & { normal: number; total: number; percentage: number })[];
  }, [latestFindings]);

  const improvement = useMemo(() => {
    if (!prevFindings.length) return null;
    const prevMap = new Map(prevFindings.map(f => [f.parameter.toLowerCase(), f]));
    let improved = 0, worsened = 0, total = 0;
    for (const f of latestFindings) {
      const prev = prevMap.get(f.parameter.toLowerCase());
      if (!prev) continue;
      total++;
      if (prev.status !== 'normal' && f.status === 'normal') improved++;
      if (prev.status === 'normal' && f.status !== 'normal') worsened++;
    }
    return total > 0 ? { improved, worsened, total } : null;
  }, [latestFindings, prevFindings]);

  const trendData = useMemo(() => {
    if (reports.length < 2) return [];
    const paramMap = new Map<string, { date: string; value: number; status: string; label: string; normalRange: string; unit: string }[]>();
    const sorted = [...reports].reverse();
    for (const report of sorted) {
      const label = formatDate(report.created_at);
      for (const f of (report.analysis_data?.findings ?? [])) {
        const val = parseNumber(f.value);
        if (val === null) continue;
        const unit = f.value.replace(/[\d.,\s]+/, '').trim();
        const key = f.parameter.toLowerCase();
        if (!paramMap.has(key)) paramMap.set(key, []);
        paramMap.get(key)!.push({ date: report.created_at, value: val, status: f.status, label, normalRange: f.normalRange ?? '', unit });
      }
    }
    const result: TrendSeries[] = [];
    paramMap.forEach((points, param) => {
      if (points.length < 2) return;
      const range = parseRange(points[0].normalRange);
      const unit = points[0].unit;
      const displayName = (reports[reports.length - 1].analysis_data?.findings ?? [])
        .find(f => f.parameter.toLowerCase() === param)?.parameter ?? param;
      result.push({ param: displayName, points, range, unit });
    });
    return result.slice(0, 8);
  }, [reports]);

  const followUpItems = useMemo(() => {
    const items: string[] = [];
    const seen = new Set<string>();
    for (const f of latestFindings) {
      if (f.status !== 'normal' && f.futureAnalysis) {
        const text = f.futureAnalysis.trim();
        if (text && !seen.has(text)) {
          seen.add(text);
          items.push(text);
        }
      }
    }
    return items;
  }, [latestFindings]);

  const doctorName = latestReport?.analysis_data?.referredByDoctor ?? currentResults?.referredByDoctor ?? '';
  const reportDate = latestReport ? formatDate(latestReport.created_at) : formatDate(new Date().toISOString());

  const improvedPct = improvement ? Math.round((improvement.improved / improvement.total) * 100) : 0;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center gap-4">
          <button
            data-testid="button-back-to-results"
            onClick={onBack}
            className="flex items-center gap-2 px-3 py-1.5 border border-gray-200 rounded-full text-sm text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Report
          </button>
          <div className="flex items-center gap-2 ml-2">
            <Activity className="w-4 h-4 text-cyan-600" />
            <span className="font-bold text-gray-900">Health Dashboard</span>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <span className="text-sm text-gray-500 hidden sm:block">{user.firstName} {user.lastName}</span>
            <button
              data-testid="button-upload-new"
              onClick={onUploadNew}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-semibold text-white transition-all hover:scale-[1.02] shadow-sm"
              style={{ background: 'linear-gradient(135deg, #06b6d4, #3b82f6)' }}
            >
              <Upload className="w-3.5 h-3.5" />
              Upload New Report
            </button>
            <button
              data-testid="button-remind-me"
              onClick={() => setShowReminderModal(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-semibold text-white transition-all hover:scale-[1.02]"
              style={{ background: 'linear-gradient(135deg, #06b6d4, #6366f1)' }}
            >
              <Mail className="w-3.5 h-3.5" />
              Remind Me
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
          </div>
        ) : (
          <>
            {improvement && improvement.improved > 0 && (
              <div
                data-testid="banner-good-job"
                className="flex items-center gap-4 p-5 rounded-2xl border border-green-200"
                style={{ background: 'linear-gradient(135deg, #f0fdf4, #dcfce7)' }}
              >
                <div className="w-10 h-10 bg-green-500 rounded-full flex items-center justify-center flex-shrink-0">
                  <CheckCircle className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="font-bold text-green-800 text-lg">Good Job!</div>
                  <div className="text-green-700 text-sm">{improvedPct}% of your biomarkers improved since your last report!</div>
                </div>
              </div>
            )}

            {reports.length === 0 && (
              <div className="text-center py-10 bg-white rounded-2xl border border-gray-100">
                <AlertCircle className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500 text-sm">No reports found. Upload a report to see your dashboard.</p>
              </div>
            )}

            {categoryStats.length > 0 && (
              <div>
                <h2 className="font-bold text-gray-900 text-lg mb-4 flex items-center gap-2">
                  <span className="w-1 h-5 rounded-full bg-gradient-to-b from-cyan-400 to-indigo-500 inline-block" />
                  Parameter Categories
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {categoryStats.map(cat => (
                    <CircleRing
                      key={cat.name}
                      percentage={cat.percentage}
                      label={cat.name}
                      color={cat.color}
                      bg={cat.bg}
                      border={cat.border}
                      emoji={cat.emoji}
                      normal={cat.normal}
                      total={cat.total}
                    />
                  ))}
                </div>
              </div>
            )}

            {trendData.length > 0 && (
              <div>
                <h2 className="font-bold text-gray-900 text-lg mb-4 flex items-center gap-2">
                  <span className="w-1 h-5 rounded-full bg-gradient-to-b from-cyan-400 to-indigo-500 inline-block" />
                  Parameter Trends
                  <span className="text-xs font-normal text-gray-400 ml-1">(across {reports.length} reports)</span>
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {trendData.map(t => (
                    <TrendChart
                      key={t.param}
                      paramName={t.param}
                      dataPoints={t.points}
                      range={t.range}
                      unit={t.unit}
                    />
                  ))}
                </div>
              </div>
            )}

            {reports.length === 1 && trendData.length === 0 && (
              <div className="bg-white border border-gray-100 rounded-2xl p-6 text-center">
                <TrendingUp className="w-8 h-8 text-gray-300 mx-auto mb-3" />
                <p className="font-semibold text-gray-700 mb-1">Trend charts coming soon</p>
                <p className="text-sm text-gray-500">Upload a second report to see how your parameters have changed over time.</p>
              </div>
            )}

            {followUpItems.length > 0 && (
              <div className="bg-white border border-gray-100 rounded-2xl p-6">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-7 h-7 bg-amber-100 rounded-lg flex items-center justify-center">
                    <span className="text-sm">⏰</span>
                  </div>
                  <h2 className="font-bold text-gray-900">Follow-up Testing</h2>
                </div>
                {doctorName && (
                  <p className="text-xs text-gray-500 mb-3 ml-9">As recommended by Dr. {doctorName}</p>
                )}
                <ul className="space-y-2 mt-3">
                  {followUpItems.map((item, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                      <span className="text-amber-500 flex-shrink-0 mt-0.5">🔬</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      {showReminderModal && (
        <ReminderModal
          email={user.email}
          patientName={`${user.firstName} ${user.lastName}`.trim()}
          followUpItems={followUpItems}
          doctorName={doctorName}
          reportDate={reportDate}
          onClose={() => setShowReminderModal(false)}
        />
      )}
    </div>
  );
}
