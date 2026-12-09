import { useState } from 'react';
import { Mail, Lock, Eye, EyeOff, ShieldCheck, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface EmailFormProps {
  onNext: (email: string, password: string) => void;
  onOpenSignIn?: (email: string) => void;
  onClose?: () => void;
  initialEmail?: string;
}

export default function EmailForm({ onNext, onOpenSignIn, onClose, initialEmail = '' }: EmailFormProps) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; confirm?: string; emailExists?: boolean; checkFailed?: boolean }>({});
  const [checking, setChecking] = useState(false);
  const dialogRef = useDialogFocus<HTMLDivElement>();

  const validate = () => {
    const newErrors: { email?: string; password?: string; confirm?: string } = {};
    if (!email.trim()) newErrors.email = 'Email address is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) newErrors.email = 'Please enter a valid email address';
    if (!password) newErrors.password = 'Password is required';
    else if (password.length < 6) newErrors.password = 'Password must be at least 6 characters';
    if (!confirmPassword) newErrors.confirm = 'Please confirm your password';
    else if (password !== confirmPassword) newErrors.confirm = 'Passwords do not match';
    return newErrors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentChecked) return;
    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setChecking(true);
    try {
      const res = await fetch(`/api/users/exists?email=${encodeURIComponent(email.trim().toLowerCase())}`);
      if (!res.ok) { setErrors({ checkFailed: true }); setChecking(false); return; }
      const data = await res.json();
      if (data.exists) { setErrors({ emailExists: true }); setChecking(false); return; }
    } catch {
      setErrors({ checkFailed: true }); setChecking(false); return;
    }
    setChecking(false);
    onNext(email.trim().toLowerCase(), password);
  };

  return (
    <div
      ref={dialogRef}
      className="editorial-modal editorial-modal-backdrop fixed inset-0 flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-form-title"
    >
      <div className="editorial-modal-panel max-w-md w-full p-8 relative">
        {onClose && (
          <button
            type="button"
            data-testid="button-close-email-form"
            onClick={onClose}
            aria-label="Close create account"
            className="modal-close absolute top-4 right-4 w-8 h-8 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 border-2 border-ink bg-butter mb-4">
            <Mail className="w-8 h-8 text-poster" />
          </div>
          <h2 className="modal-title text-2xl mb-2" id="email-form-title">Create your account</h2>
          <p className="text-soft text-sm">Set up your email and password to access your reports anytime</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-ink mb-2">Email Address</label>
            <input
              data-testid="input-email"
              type="email"
              id="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setErrors(prev => ({ ...prev, email: undefined, emailExists: false, checkFailed: false })); }}
               className={`modal-input w-full px-4 py-3 ${errors.email || errors.emailExists ? 'border-oxblood' : ''} focus:outline-none transition-colors`}
              placeholder="your.email@example.com"
              autoFocus
            />
            {errors.email && <p className="mt-1.5 text-sm text-clinical-urgent-deep">{errors.email}</p>}
            {errors.checkFailed && <p data-testid="text-email-check-failed" className="mt-1.5 text-sm text-clinical-urgent-deep">Could not verify your email. Please check your connection and try again.</p>}
            {errors.emailExists && (
              <p data-testid="text-email-exists-error" className="mt-1.5 text-sm text-clinical-urgent-deep">
                An account with this email already exists —{' '}
                <button type="button" data-testid="link-sign-in-from-email" onClick={() => onOpenSignIn && onOpenSignIn(email.trim().toLowerCase())} className="underline font-medium hover:text-clinical-ink">
                  please sign in instead
                </button>.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-ink mb-2">Password</label>
            <div className="relative">
              <input
                data-testid="input-password"
                type={showPassword ? 'text' : 'password'}
                id="password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setErrors(prev => ({ ...prev, password: undefined })); }}
                className={`modal-input w-full px-4 py-3 pr-11 ${errors.password ? 'border-oxblood' : ''} focus:outline-none transition-colors`}
                placeholder="Minimum 6 characters"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-soft hover:text-ink"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
            {errors.password && <p className="mt-1.5 text-sm text-clinical-urgent-deep">{errors.password}</p>}
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-ink mb-2">Confirm Password</label>
            <div className="relative">
              <input
                data-testid="input-confirm-password"
                type={showConfirm ? 'text' : 'password'}
                id="confirmPassword"
                value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value); setErrors(prev => ({ ...prev, confirm: undefined })); }}
                className={`modal-input w-full px-4 py-3 pr-11 ${errors.confirm ? 'border-oxblood' : ''} focus:outline-none transition-colors`}
                placeholder="Re-enter your password"
              />
              <button
                type="button"
                onClick={() => setShowConfirm(!showConfirm)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                aria-pressed={showConfirm}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-soft hover:text-ink"
              >
                {showConfirm ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
            {errors.confirm && <p className="mt-1.5 text-sm text-clinical-urgent-deep">{errors.confirm}</p>}
          </div>

          <div className="modal-note p-4">
            <div className="flex items-start gap-2">
              <Lock className="w-4 h-4 text-poster mt-0.5 flex-shrink-0" />
              <p className="text-xs text-ink">Your password is securely stored. Use it to sign in and access your previous reports at any time.</p>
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
            data-testid="label-consent"
            className={`modal-card p-4 block cursor-pointer transition-colors ${consentChecked ? 'border-signal bg-clinical-normal/10' : 'hover:border-poster'} focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-clinical-primary`}
          >
            <div className="flex items-start gap-3">
              <input
                data-testid="input-consent"
                type="checkbox"
                id="consent"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="sr-only-focusable-checkbox"
              />
              <div
                aria-hidden="true"
                className={`mt-0.5 w-5 h-5 flex items-center justify-center flex-shrink-0 border-2 transition-colors ${consentChecked ? 'bg-signal border-signal' : 'border-ink bg-white'}`}
              >
                {consentChecked && <ShieldCheck className="w-3.5 h-3.5 text-white" />}
              </div>
              <span className="text-sm text-ink cursor-pointer select-none leading-snug">
                I understand that <span className="font-semibold text-signal-deep">Kritrima Buddhimattā</span> provides AI-powered analysis for informational purposes only. This is <span className="font-semibold">not a medical diagnosis</span>, and I will consult a licensed doctor for any medical decisions. I consent to my health data being used for analysis.
              </span>
            </div>
          </label>

          <button
            data-testid="button-email-next"
            type="submit"
            disabled={checking || !consentChecked}
            className="modal-primary w-full px-6 py-3 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {checking ? 'Checking…' : 'Next →'}
          </button>
        </form>
      </div>
    </div>
  );
}
