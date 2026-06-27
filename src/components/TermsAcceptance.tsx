import { useState } from 'react';
import { Shield, ShieldCheck, X } from 'lucide-react';

interface TermsAcceptanceProps {
  onAnalyze: () => void;
  onClose?: () => void;
  isAnalyzing: boolean;
}

export default function TermsAcceptance({ onAnalyze, onClose, isAnalyzing }: TermsAcceptanceProps) {
  const [termsAccepted, setTermsAccepted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (termsAccepted && !isAnalyzing) onAnalyze();
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8 relative">
        {onClose && (
          <button
            data-testid="button-close-terms"
            onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-blue-100 rounded-full mb-4">
            <Shield className="w-8 h-8 text-blue-600" />
          </div>
          <h2 className="text-2xl font-semibold text-gray-900 mb-1">Privacy &amp; Disclaimer</h2>
          <p className="text-gray-500 text-sm">Please review before we analyse your report</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="rounded-xl border border-gray-200 overflow-hidden">
            <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-200">
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Privacy Policy — Kritrima Buddhimattā</span>
            </div>
            <div className="max-h-52 overflow-y-auto px-4 py-3 space-y-2.5 text-sm text-gray-700">
              <p><span className="font-semibold">Information we collect:</span> Your name, email, and the medical reports you upload. We also collect technical data (device info, IP address) to operate the service.</p>
              <p><span className="font-semibold">Why we collect it:</span> To analyse your reports, provide easy-to-understand health insights, and improve our AI models.</p>
              <p><span className="font-semibold">Storage &amp; security:</span> All data is encrypted in transit (HTTPS/TLS) and stored with industry-standard encryption. Access is restricted to authorised systems only.</p>
              <p><span className="font-semibold">Retention:</span> Medical reports are stored for up to 90 days unless you request deletion earlier. You can delete your data at any time.</p>
              <p><span className="font-semibold">Data sharing:</span> We <span className="font-semibold">do not sell your data.</span> We may share it only with your consent, with healthcare professionals you opt in to, or when required by law.</p>
              <p><span className="font-semibold">Your rights:</span> You have the right to access, correct, or delete your data and to withdraw consent at any time.</p>
              <p><span className="font-semibold">Children:</span> Our services are not intended for users under 18 without parental consent.</p>
              <p><span className="font-semibold">Legal basis:</span> We comply with the Digital Personal Data Protection Act, 2023, and applicable healthcare data standards in India.</p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 overflow-hidden">
            <div className="bg-amber-50 px-4 py-2.5 border-b border-amber-200">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-700">⚠ Medical Disclaimer</span>
            </div>
            <div className="max-h-44 overflow-y-auto px-4 py-3 space-y-2 text-sm text-gray-700">
              <p><span className="font-semibold">Not a medical diagnosis:</span> Kritrima Buddhimattā provides AI-powered interpretations of your uploaded reports <span className="font-semibold">for informational purposes only.</span></p>
              <p><span className="font-semibold">Always consult a doctor:</span> For any diagnosis, treatment decision, or medical emergency, please contact a licensed medical professional.</p>
              <p><span className="font-semibold">Accuracy limitation:</span> AI analysis may not be 100% accurate. Do not rely solely on our results for medical decisions.</p>
              <p><span className="font-semibold">No doctor-patient relationship:</span> Using this platform does not create a doctor-patient relationship.</p>
              <p><span className="font-semibold">Emergency:</span> If you are experiencing a medical emergency, contact a hospital or emergency service immediately.</p>
            </div>
          </div>

          <div
            className={`rounded-xl border-2 p-4 cursor-pointer transition-colors ${termsAccepted ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-gray-50 hover:border-blue-300'}`}
            onClick={() => setTermsAccepted(v => !v)}
          >
            <div className="flex items-start gap-3">
              <div className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center flex-shrink-0 border-2 transition-colors ${termsAccepted ? 'bg-blue-600 border-blue-600' : 'border-gray-400 bg-white'}`}>
                {termsAccepted && <ShieldCheck className="w-3.5 h-3.5 text-white" />}
              </div>
              <label data-testid="label-terms-consent" className="text-sm text-gray-700 cursor-pointer select-none leading-snug">
                I understand that this is <span className="font-semibold">not a medical diagnosis</span> and I consent to my health data being processed by <span className="font-semibold text-blue-700">Kritrima Buddhimattā</span> for analysis purposes. I will consult a licensed doctor for any medical decisions.
              </label>
            </div>
          </div>

          <button
            data-testid="button-analyze"
            type="submit"
            disabled={!termsAccepted || isAnalyzing}
            className="w-full px-6 py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-full transition-colors font-semibold shadow-md hover:shadow-lg text-lg"
          >
            {isAnalyzing ? 'Analysing…' : 'Analyse My Report'}
          </button>
        </form>

        <p className="mt-4 text-xs text-center text-gray-400">
          Compliant with the Digital Personal Data Protection Act, 2023 · India
        </p>
      </div>
    </div>
  );
}
