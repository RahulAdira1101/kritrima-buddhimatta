import { useState } from 'react';
import { Mail, Lock, Eye, EyeOff, ShieldCheck, X } from 'lucide-react';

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
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8 relative">
        {onClose && (
          <button
            data-testid="button-close-email-form"
            onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-blue-100 rounded-full mb-4">
            <Mail className="w-8 h-8 text-blue-600" />
          </div>
          <h2 className="text-2xl font-semibold text-gray-900 mb-2">Create your account</h2>
          <p className="text-gray-600 text-sm">Set up your email and password to access your reports anytime</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">Email Address</label>
            <input
              data-testid="input-email"
              type="email"
              id="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setErrors(prev => ({ ...prev, email: undefined, emailExists: false, checkFailed: false })); }}
              className={`w-full px-4 py-3 rounded-lg border ${errors.email || errors.emailExists ? 'border-red-300 focus:border-red-500' : 'border-gray-300 focus:border-blue-500'} focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors`}
              placeholder="your.email@example.com"
              autoFocus
            />
            {errors.email && <p className="mt-1.5 text-sm text-red-600">{errors.email}</p>}
            {errors.checkFailed && <p data-testid="text-email-check-failed" className="mt-1.5 text-sm text-red-600">Could not verify your email. Please check your connection and try again.</p>}
            {errors.emailExists && (
              <p data-testid="text-email-exists-error" className="mt-1.5 text-sm text-red-600">
                An account with this email already exists —{' '}
                <button type="button" data-testid="link-sign-in-from-email" onClick={() => onOpenSignIn && onOpenSignIn(email.trim().toLowerCase())} className="underline font-medium hover:text-red-700">
                  please sign in instead
                </button>.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">Password</label>
            <div className="relative">
              <input
                data-testid="input-password"
                type={showPassword ? 'text' : 'password'}
                id="password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setErrors(prev => ({ ...prev, password: undefined })); }}
                className={`w-full px-4 py-3 pr-11 rounded-lg border ${errors.password ? 'border-red-300 focus:border-red-500' : 'border-gray-300 focus:border-blue-500'} focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors`}
                placeholder="Minimum 6 characters"
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
            {errors.password && <p className="mt-1.5 text-sm text-red-600">{errors.password}</p>}
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-2">Confirm Password</label>
            <div className="relative">
              <input
                data-testid="input-confirm-password"
                type={showConfirm ? 'text' : 'password'}
                id="confirmPassword"
                value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value); setErrors(prev => ({ ...prev, confirm: undefined })); }}
                className={`w-full px-4 py-3 pr-11 rounded-lg border ${errors.confirm ? 'border-red-300 focus:border-red-500' : 'border-gray-300 focus:border-blue-500'} focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors`}
                placeholder="Re-enter your password"
              />
              <button type="button" onClick={() => setShowConfirm(!showConfirm)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                {showConfirm ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
            {errors.confirm && <p className="mt-1.5 text-sm text-red-600">{errors.confirm}</p>}
          </div>

          <div className="bg-blue-50 rounded-lg p-4">
            <div className="flex items-start gap-2">
              <Lock className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" />
              <p className="text-xs text-blue-800">Your password is securely stored. Use it to sign in and access your previous reports at any time.</p>
            </div>
          </div>

          <div
            className={`rounded-xl border-2 p-4 cursor-pointer transition-colors ${consentChecked ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-gray-50 hover:border-blue-300'}`}
            onClick={() => setConsentChecked(v => !v)}
          >
            <div className="flex items-start gap-3">
              <div className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center flex-shrink-0 border-2 transition-colors ${consentChecked ? 'bg-blue-600 border-blue-600' : 'border-gray-400 bg-white'}`}>
                {consentChecked && <ShieldCheck className="w-3.5 h-3.5 text-white" />}
              </div>
              <label data-testid="label-consent" className="text-sm text-gray-700 cursor-pointer select-none leading-snug">
                I understand that <span className="font-semibold text-blue-700">Kritrima Buddhimattā</span> provides AI-powered analysis for informational purposes only. This is <span className="font-semibold">not a medical diagnosis</span>, and I will consult a licensed doctor for any medical decisions. I consent to my health data being used for analysis.
              </label>
            </div>
          </div>

          <button
            data-testid="button-email-next"
            type="submit"
            disabled={checking || !consentChecked}
            className="w-full px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-full transition-colors font-medium shadow-sm hover:shadow-md"
          >
            {checking ? 'Checking…' : 'Next →'}
          </button>
        </form>
      </div>
    </div>
  );
}
