import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, Utensils, Clock, Droplets, AlertCircle, Pill, Star, ChefHat, Download } from 'lucide-react';
import { AnalysisResults } from './LandingPage';

interface DietChartModalProps {
  results: AnalysisResults;
  onClose: () => void;
}

interface MealSlot {
  time: string;
  foods: string[];
  notes?: string;
}

interface DietChart {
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
  avoidFoods: string[];
  supplements: string[];
  specialNotes: string[];
}

const MEAL_CONFIG: { key: keyof DietChart['meals']; label: string; icon: string; color: string }[] = [
  { key: 'earlyMorning', label: 'Early Morning', icon: '🌅', color: 'from-orange-50 to-yellow-50 border-orange-100' },
  { key: 'breakfast', label: 'Breakfast', icon: '🍳', color: 'from-blue-50 to-cyan-50 border-blue-100' },
  { key: 'midMorning', label: 'Mid-Morning Snack', icon: '🍎', color: 'from-green-50 to-emerald-50 border-green-100' },
  { key: 'lunch', label: 'Lunch', icon: '🥗', color: 'from-teal-50 to-green-50 border-teal-100' },
  { key: 'eveningSnack', label: 'Evening Snack', icon: '☕', color: 'from-amber-50 to-orange-50 border-amber-100' },
  { key: 'dinner', label: 'Dinner', icon: '🌙', color: 'from-indigo-50 to-purple-50 border-indigo-100' },
];

export default function DietChartModal({ results, onClose }: DietChartModalProps) {
  const [dietChart, setDietChart] = useState<DietChart | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const downloadDietChart = () => {
    if (!dietChart) return;
    setDownloading(true);
    const patientLabel = results.patientName || 'Patient';
    const mealRows = MEAL_CONFIG.map(({ key, label, icon }) => {
      const meal = dietChart.meals[key];
      if (!meal) return '';
      return `<div style="margin-bottom:16px;padding:16px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
        <div style="font-weight:700;color:#0f172a;margin-bottom:8px;">${icon} ${label} <span style="font-weight:400;color:#64748b;font-size:13px;">${meal.time}</span></div>
        ${meal.foods.map(f => `<div style="padding:3px 0;color:#334155;font-size:14px;">• ${f}</div>`).join('')}
        ${meal.notes ? `<div style="margin-top:8px;font-size:12px;color:#64748b;font-style:italic;">💡 ${meal.notes}</div>` : ''}
      </div>`;
    }).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<title>Diet Chart – ${patientLabel}</title>
<style>body{font-family:'Segoe UI',Arial,sans-serif;margin:0;padding:32px;background:#fff;color:#1e293b;}
h1{font-size:22px;font-weight:700;margin:0 0 4px;}h2{font-size:16px;font-weight:700;margin:16px 0 10px;color:#0f172a;}
.grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-bottom:20px;}
.metric{text-align:center;padding:16px;background:#f0fdf4;border-radius:10px;border:1px solid #bbf7d0;}
.metric-val{font-size:16px;font-weight:700;color:#15803d;}
.metric-lbl{font-size:12px;color:#64748b;margin-top:4px;}
.avoid li{color:#b91c1c;}li{padding:3px 0;}
footer{margin-top:24px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center;}
@media print{body{padding:16px;}}</style></head>
<body>
<div style="padding:20px 24px;background:linear-gradient(135deg,#06b6d4,#6366f1);border-radius:14px;margin-bottom:24px;">
  <div style="color:#fff;font-size:12px;opacity:0.8;margin-bottom:4px;">Kritrima Buddhimattā – AI-Powered Medical Report Analysis</div>
  <h1 style="color:#fff;">Diet Chart for ${patientLabel}</h1>
  <div style="color:rgba(255,255,255,0.8);font-size:13px;">${results.reportType}</div>
</div>
<div class="grid">
  <div class="metric"><div class="metric-val">${dietChart.dailyCalories}</div><div class="metric-lbl">Daily Calories</div></div>
  <div class="metric"><div class="metric-val">${dietChart.duration}</div><div class="metric-lbl">Duration</div></div>
  <div class="metric"><div class="metric-val">${dietChart.waterIntake}</div><div class="metric-lbl">Water Intake</div></div>
</div>
<p style="color:#475569;font-size:14px;line-height:1.7;margin-bottom:24px;">${dietChart.overview}</p>
<h2>🍽️ Daily Meal Plan</h2>${mealRows}
${dietChart.avoidFoods.length ? `<h2 style="color:#b91c1c;">⚠️ Foods to Avoid</h2><ul class="avoid">${dietChart.avoidFoods.map(f => `<li>${f}</li>`).join('')}</ul>` : ''}
${dietChart.supplements.length ? `<h2 style="color:#7c3aed;">💊 Recommended Supplements</h2><ul>${dietChart.supplements.map(s => `<li>${s}</li>`).join('')}</ul>` : ''}
${dietChart.specialNotes.length ? `<h2 style="color:#d97706;">★ Special Medical Notes</h2><ul>${dietChart.specialNotes.map(n => `<li>${n}</li>`).join('')}</ul>` : ''}
<footer>Generated by Kritrima Buddhimattā · AI-Powered Medical Analysis · Made in India<br/>
<em>Disclaimer: This diet chart is AI-generated and for guidance only. Consult your doctor or certified dietitian before making dietary changes.</em></footer>
<script>window.onload=function(){window.print();}</script>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `diet-chart-${patientLabel.replace(/\s+/g, '-').toLowerCase()}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setDownloading(false);
  };

  const generateDietChart = async () => {
    setLoading(true);
    setError(null);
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to generate diet chart. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-gray-100 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-green-100 rounded-full flex items-center justify-center">
              <ChefHat className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">AI-Generated Diet Chart</h2>
              <p className="text-xs text-gray-500">Personalised for {results.patientName || 'Patient'} · {results.reportType}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-5">
          {!generated && !loading && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-20 h-20 bg-green-50 rounded-full flex items-center justify-center mb-5">
                <Utensils className="w-10 h-10 text-green-500" />
              </div>
              <h3 className="text-xl font-semibold text-gray-900 mb-2">Professional Diet Chart</h3>
              <p className="text-gray-500 text-sm max-w-sm mb-2">
                Our AI nutritionist will analyse your {results.findings.length} medical findings and create a complete, doctor-approved therapeutic meal plan.
              </p>
              <p className="text-xs text-gray-400 mb-6">Includes meal timings, portion sizes, foods to avoid, and supplement suggestions.</p>
              <button
                data-testid="button-generate-diet"
                onClick={generateDietChart}
                className="px-8 py-3 bg-green-600 hover:bg-green-700 text-white rounded-xl font-semibold transition-colors flex items-center gap-2"
              >
                <ChefHat className="w-5 h-5" />
                Generate My Diet Chart
              </button>
            </div>
          )}

          {loading && (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Loader2 className="w-10 h-10 text-green-500 animate-spin mb-4" />
              <p className="text-gray-700 font-medium">Generating your personalised diet plan...</p>
              <p className="text-gray-400 text-sm mt-1">Analysing {results.findings.length} findings with our AI nutritionist</p>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-3 p-4 bg-red-50 border border-red-200 rounded-xl mb-4">
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
              <div>
                <p className="text-red-700 text-sm font-medium">{error}</p>
                <button onClick={generateDietChart} className="text-red-600 underline text-xs mt-1">Try again</button>
              </div>
            </div>
          )}

          {dietChart && (
            <div className="space-y-6">
              <div className="bg-gradient-to-r from-green-50 to-teal-50 rounded-xl p-4 border border-green-100">
                <div className="grid grid-cols-3 gap-4 mb-3">
                  <div className="text-center">
                    <p className="text-xs text-gray-500 mb-1">Daily Calories</p>
                    <p className="font-bold text-green-700 text-sm">{dietChart.dailyCalories}</p>
                  </div>
                  <div className="text-center border-x border-green-200">
                    <p className="text-xs text-gray-500 mb-1">Duration</p>
                    <p className="font-bold text-green-700 text-sm">{dietChart.duration}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-xs text-gray-500 mb-1">Water Intake</p>
                    <p className="font-bold text-green-700 text-sm">{dietChart.waterIntake}</p>
                  </div>
                </div>
                <p className="text-sm text-gray-700 leading-relaxed">{dietChart.overview}</p>
              </div>

              <div>
                <h3 className="text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-green-600" />
                  Daily Meal Plan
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
                              <h4 className="font-semibold text-gray-800 text-sm">{label}</h4>
                              <span className="text-xs text-gray-500 bg-white/70 px-2 py-0.5 rounded-full">{meal.time}</span>
                            </div>
                            <ul className="space-y-1">
                              {meal.foods.map((food, idx) => (
                                <li key={idx} className="text-sm text-gray-700 flex items-start gap-1.5">
                                  <span className="text-green-500 mt-0.5 flex-shrink-0">•</span>
                                  {food}
                                </li>
                              ))}
                            </ul>
                            {meal.notes && (
                              <p className="text-xs text-gray-500 mt-2 italic border-t border-white/50 pt-1.5">💡 {meal.notes}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {dietChart.avoidFoods.length > 0 && (
                <div className="bg-red-50 border border-red-100 rounded-xl p-4">
                  <h3 className="text-sm font-bold text-red-800 mb-3 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    Foods to Avoid
                  </h3>
                  <ul className="space-y-1.5">
                    {dietChart.avoidFoods.map((food, idx) => (
                      <li key={idx} className="text-sm text-red-700 flex items-start gap-2">
                        <span className="mt-0.5 flex-shrink-0">✗</span>
                        {food}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {dietChart.supplements.length > 0 && (
                <div className="bg-purple-50 border border-purple-100 rounded-xl p-4">
                  <h3 className="text-sm font-bold text-purple-800 mb-3 flex items-center gap-2">
                    <Pill className="w-4 h-4" />
                    Recommended Supplements
                  </h3>
                  <ul className="space-y-1.5">
                    {dietChart.supplements.map((sup, idx) => (
                      <li key={idx} className="text-sm text-purple-700 flex items-start gap-2">
                        <span className="mt-0.5 flex-shrink-0">💊</span>
                        {sup}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {dietChart.specialNotes.length > 0 && (
                <div className="bg-amber-50 border border-amber-100 rounded-xl p-4">
                  <h3 className="text-sm font-bold text-amber-800 mb-3 flex items-center gap-2">
                    <Star className="w-4 h-4" />
                    Special Medical Notes
                  </h3>
                  <ul className="space-y-1.5">
                    {dietChart.specialNotes.map((note, idx) => (
                      <li key={idx} className="text-sm text-amber-700 flex items-start gap-2">
                        <span className="mt-0.5 flex-shrink-0">★</span>
                        {note}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
                <p className="text-xs text-gray-500 text-center">
                  <strong>Disclaimer:</strong> This diet chart is AI-generated based on your medical findings and is for guidance only. Always consult your doctor or certified dietitian before making significant dietary changes.
                </p>
              </div>
            </div>
          )}
        </div>

        {dietChart && (
          <div className="p-4 border-t border-gray-100 flex-shrink-0 flex items-center justify-between gap-3">
            <button
              data-testid="button-download-diet-chart"
              onClick={downloadDietChart}
              disabled={downloading}
              className="flex items-center gap-2 px-5 py-2 border border-green-300 text-green-700 hover:bg-green-50 rounded-lg font-medium text-sm transition-colors disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Preparing…' : 'Download'}
            </button>
            <button
              onClick={onClose}
              className="px-6 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium text-sm transition-colors"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
