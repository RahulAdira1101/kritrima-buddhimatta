import { useState } from 'react';
import { Shield, ShieldCheck, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface TermsAcceptanceProps {
  onAnalyze: () => void;
  onClose?: () => void;
  isAnalyzing: boolean;
}

export default function TermsAcceptance({ onAnalyze, onClose, isAnalyzing }: TermsAcceptanceProps) {
  const [termsAccepted, setTermsAccepted] = useState(false);
  const dialogRef = useDialogFocus<HTMLDivElement>();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (termsAccepted && !isAnalyzing) onAnalyze();
  };

  return (
    <div
      ref={dialogRef}
      className="editorial-modal editorial-modal-backdrop fixed inset-0 flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-acceptance-title"
    >
      <div className="editorial-modal-panel max-w-md w-full p-8 relative">
        {onClose && (
          <button
            type="button"
            data-testid="button-close-terms"
            onClick={onClose}
            aria-label="Close privacy and disclaimer"
            className="modal-close absolute top-4 right-4 w-8 h-8 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 border-2 border-ink bg-butter mb-4">
            <Shield className="w-8 h-8 text-poster" />
          </div>
          <h2 className="modal-title text-2xl mb-1" id="terms-acceptance-title">Privacy &amp; Disclaimer</h2>
          <p className="text-soft text-sm">Please review before we analyse your report</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="modal-card overflow-hidden">
            <div className="modal-header px-4 py-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-soft">Privacy Policy — Kritrima Buddhimattā</span>
            </div>
            <div className="max-h-52 overflow-y-auto px-4 py-3 space-y-2.5 text-sm text-ink">
              <p><span className="font-semibold">Information we collect:</span> Your name, email, and the medical reports you upload. We also collect technical data (device info, IP address) to operate the service.</p>
              <p><span className="font-semibold">Why we collect it:</span> To analyse the report you choose, save it in your account, and provide health insights and other features you request. Model-provider terms and retention limits require separate operator verification.</p>
              <p><span className="font-semibold">Storage &amp; security:</span> Uploaded files and selected medical fields are encrypted at rest. Account and routing metadata are not all field-encrypted. AI processors receive the information needed for your requested analysis.</p>
              <p><span className="font-semibold">Retention:</span> Saved reports remain until deletion. The approved inactivity policy is 12 months with 30 days advance warning; automatic inactivity deletion is not yet enabled. Temporary uploads and caches have a 24-hour policy; see the full notice for enforcement and backup limits.</p>
              <p><span className="font-semibold">Data sharing:</span> We <span className="font-semibold">do not sell your data.</span> We may share it only with your consent, with healthcare professionals you opt in to, or when required by law.</p>
              <p><span className="font-semibold">Your rights:</span> You have the right to access, correct, or delete your data and to withdraw consent at any time.</p>
              <p><span className="font-semibold">Children:</span> Accounts must be operated by adults. Children’s reports require independently verified guardian authority before processing; checking this box is not verification.</p>
              <p><span className="font-semibold">Your choices:</span> Processing requires a separate, current consent notice. You can withdraw, request correction, nominate a representative, export or erase your data through <a href="/data-rights">Data rights</a>. Read the <a href="/privacy">full privacy notice</a> for pending operator details and implementation limits. This is not a certification of legal compliance.</p>
            </div>
          </div>

          <div className="modal-danger overflow-hidden">
            <div className="bg-[#FDECC8] px-4 py-2.5 border-b-2 border-oxblood">
              <span className="text-xs font-semibold uppercase tracking-wider">⚠ Medical Disclaimer</span>
            </div>
            <div className="max-h-44 overflow-y-auto px-4 py-3 space-y-2 text-sm text-ink">
              <p><span className="font-semibold">Not a medical diagnosis:</span> Kritrima Buddhimattā provides AI-powered interpretations of your uploaded reports <span className="font-semibold">for informational purposes only.</span></p>
              <p><span className="font-semibold">Always consult a doctor:</span> For any diagnosis, treatment decision, or medical emergency, please contact a licensed medical professional.</p>
              <p><span className="font-semibold">Accuracy limitation:</span> AI analysis may not be 100% accurate. Do not rely solely on our results for medical decisions.</p>
              <p><span className="font-semibold">No doctor-patient relationship:</span> Using this platform does not create a doctor-patient relationship.</p>
              <p><span className="font-semibold">Emergency:</span> If you are experiencing a medical emergency, contact a hospital or emergency service immediately.</p>
            </div>
          </div>

          {/* Native checkbox wrapped in its own <label>: the whole card stays
              clickable exactly as before, but the control is now keyboard
              operable and exposes a real checked state. The checkbox is
              visually hidden (not display:none — it must stay focusable) and
              the styled box below mirrors its state. */}
          {/* The input is nested inside the label, so no `htmlFor` is needed —
              adding one alongside nesting can double-toggle the checkbox. */}
          <label
            data-testid="label-terms-consent"
            className={`modal-card p-4 block cursor-pointer transition-colors ${termsAccepted ? 'border-signal bg-[#E7F7F0]' : 'bg-deep hover:border-poster'} focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#0E45A0]`}
          >
            <div className="flex items-start gap-3">
              <input
                data-testid="input-terms-consent"
                type="checkbox"
                id="terms-consent"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="sr-only-focusable-checkbox"
              />
              <div
                aria-hidden="true"
                className={`mt-0.5 w-5 h-5 flex items-center justify-center flex-shrink-0 border-2 transition-colors ${termsAccepted ? 'bg-signal border-signal' : 'border-ink bg-white'}`}
              >
                {termsAccepted && <ShieldCheck className="w-3.5 h-3.5 text-white" />}
              </div>
              <span className="text-sm text-ink cursor-pointer select-none leading-snug">
                I understand that this is <span className="font-semibold">not a medical diagnosis</span> and I consent to my health data being processed by <span className="font-semibold text-signal-deep">Kritrima Buddhimattā</span> for analysis purposes. I will consult a licensed doctor for any medical decisions.
              </span>
            </div>
          </label>

          <button
            data-testid="button-analyze"
            type="submit"
            disabled={!termsAccepted || isAnalyzing}
            className="modal-primary w-full px-6 py-4 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-lg"
          >
            {isAnalyzing ? 'Analysing…' : 'Analyse My Report'}
          </button>
        </form>

        <p className="mt-4 text-xs text-center text-soft">
          Compliant with the Digital Personal Data Protection Act, 2023 · India
        </p>
      </div>
    </div>
  );
}
