import { useState } from 'react';
import { Eye, EyeOff, Lock, AlertCircle, Loader2 } from 'lucide-react';
import AnimatedBackground from '../components/AnimatedBackground';

function getTokenFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('token');
}

type PageState = 'form' | 'error';

const ERROR_MESSAGES: Record<string, string> = {
  INVALID_TOKEN: 'This reset link is invalid.',
  TOKEN_USED: 'This reset link has already been used.',
  TOKEN_EXPIRED: 'This reset link has expired (links are valid for 1 hour).',
};

export default function ResetPassword() {
  const token = getTokenFromUrl();

  const [pageState, setPageState] = useState<PageState>(token ? 'form' : 'error');
  const [errorMsg, setErrorMsg] = useState<string>(token ? '' : 'No reset token found in the link.');

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirm?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const errs: { password?: string; confirm?: string } = {};
    if (!password) errs.password = 'Password is required';
    else if (password.length < 6) errs.password = 'Password must be at least 6 characters';
    if (!confirm) errs.confirm = 'Please confirm your password';
    else if (password !== confirm) errs.confirm = 'Passwords do not match';
    return errs;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = ERROR_MESSAGES[data.error] || data.error || 'Failed to reset password.';
        setErrorMsg(msg);
        setPageState('error');
      } else {
        window.location.href = '/?passwordReset=1';
        return;
      }
    } catch {
      setErrorMsg('Something went wrong. Please try again.');
      setPageState('error');
    } finally {
      setSubmitting(false);
    }
  };

  const goHome = () => {
    window.location.href = '/';
  };

  return (
    <div className="min-h-screen relative flex flex-col items-center justify-center p-4">
      <AnimatedBackground />

      <div className="relative z-10 w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <h1 className="text-2xl font-light text-white">
            Kritrima <span className="font-semibold bg-gradient-to-r from-cyan-300 to-blue-400 bg-clip-text text-transparent">Buddhimattā</span>
          </h1>
        </div>

        <div className="rounded-2xl shadow-2xl w-full p-8" style={{ background: 'rgba(10,22,40,0.95)', border: '1px solid rgba(255,255,255,0.1)' }}>

          {/* Form state */}
          {pageState === 'form' && (
            <>
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(6,182,212,0.15)' }}>
                  <Lock className="w-5 h-5 text-cyan-400" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-white">Choose a new password</h2>
                  <p className="text-xs text-gray-400">Must be at least 6 characters</p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">New password</label>
                  <div className="relative">
                    <input
                      data-testid="input-new-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); setFieldErrors(p => ({ ...p, password: undefined })); }}
                      placeholder="Minimum 6 characters"
                      className={`w-full px-4 py-3 pr-11 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:ring-2 ${fieldErrors.password ? 'focus:ring-red-500/40' : 'focus:ring-cyan-500/40'}`}
                      style={{ background: 'rgba(255,255,255,0.06)', border: `1px solid ${fieldErrors.password ? 'rgba(239,68,68,0.5)' : 'rgba(255,255,255,0.12)'}` }}
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {fieldErrors.password && <p className="mt-1 text-xs text-red-400">{fieldErrors.password}</p>}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">Confirm new password</label>
                  <div className="relative">
                    <input
                      data-testid="input-confirm-new-password"
                      type={showConfirm ? 'text' : 'password'}
                      value={confirm}
                      onChange={(e) => { setConfirm(e.target.value); setFieldErrors(p => ({ ...p, confirm: undefined })); }}
                      placeholder="Re-enter new password"
                      className={`w-full px-4 py-3 pr-11 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:ring-2 ${fieldErrors.confirm ? 'focus:ring-red-500/40' : 'focus:ring-cyan-500/40'}`}
                      style={{ background: 'rgba(255,255,255,0.06)', border: `1px solid ${fieldErrors.confirm ? 'rgba(239,68,68,0.5)' : 'rgba(255,255,255,0.12)'}` }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm(!showConfirm)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {fieldErrors.confirm && <p className="mt-1 text-xs text-red-400">{fieldErrors.confirm}</p>}
                </div>

                <button
                  data-testid="button-reset-password-submit"
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 text-white rounded-xl text-sm font-semibold disabled:opacity-60 transition-all hover:scale-[1.02] flex items-center justify-center gap-2"
                  style={{ background: 'linear-gradient(135deg, #06b6d4, #6366f1)', boxShadow: '0 0 20px rgba(6,182,212,0.2)' }}
                >
                  {submitting ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Resetting…</>
                  ) : (
                    'Reset Password'
                  )}
                </button>
              </form>
            </>
          )}

          {/* Error state */}
          {pageState === 'error' && (
            <div className="text-center py-4">
              <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4" style={{ background: 'rgba(239,68,68,0.12)' }}>
                <AlertCircle className="w-8 h-8 text-red-400" />
              </div>
              <h2 className="text-xl font-semibold text-white mb-2">Link not valid</h2>
              <p className="text-sm text-gray-400 mb-6">{errorMsg}</p>
              <button
                data-testid="button-request-new-link"
                onClick={goHome}
                className="w-full py-3 rounded-xl text-sm font-medium text-gray-300 hover:text-white transition-colors"
                style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}
              >
                Request a new link
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
