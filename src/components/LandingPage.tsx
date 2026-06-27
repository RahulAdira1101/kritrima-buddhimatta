import { useState, useEffect, useRef } from 'react';
import { Upload, FileText, Image, Clock, AlertTriangle, X, History, Brain, ShieldCheck, Languages, BookOpen, Utensils, Stethoscope, ChevronDown, ScanLine, FlaskConical, Microscope, Radiation, HeartPulse, Activity, Lock, Award } from 'lucide-react';
import Footer from './Footer';
import { extractTextFromPdf, convertAllPdfPagesToImages } from '../services/pdfExtractor';
import { extractTextFromImage } from '../services/ocrExtractor';
import { uploadFileToStorage } from '../services/storageService';
import { saveHealthReport } from '../services/reportService';
import ProgressBar from './ProgressBar';
import StepIndicator, { ProcessingStep } from './StepIndicator';
import FilePreview from './FilePreview';
import NameForm from './NameForm';
import EmailForm from './EmailForm';
import LanguageSelection from './LanguageSelection';
import TermsAcceptance from './TermsAcceptance';
import AnimatedBackground from './AnimatedBackground';

interface UserData {
  firstName: string;
  lastName: string;
  email: string;
  language: string;
  password: string;
}

interface LandingPageProps {
  onAnalysisComplete: (results: AnalysisResults, user: UserData) => void;
  isReturningUser: boolean;
  onSignIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
}

export interface AnalysisResults {
  reportType: string;
  findings: Finding[];
  patientName?: string;
  patientAge?: string;
  patientInfo?: {
    name?: string;
    age?: string;
    date?: string;
  };
  reportDate?: string;
  labProvider?: string;
  referredByDoctor?: string;
  aiAccuracy?: number;
  keyInsights?: string[];
}

export interface Finding {
  id: string;
  parameter: string;
  value: string;
  normalRange: string;
  status: 'normal' | 'warning' | 'critical';
  explanation: string;
  cause?: string;
  precautions: string[];
  diet: string[];
  risks: string[];
  futureAnalysis: string;
  severityTag?: 'optimal' | 'normal' | 'average' | 'below_line' | 'danger';
}

type WizardStep = 'preview' | 'name' | 'email' | 'language' | 'terms' | null;

export default function LandingPage({ onAnalysisComplete, isReturningUser, onSignIn }: LandingPageProps) {
  const [selectedType, setSelectedType] = useState<'pdf' | 'photo'>('pdf');
  const [file, setFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [processingStep, setProcessingStep] = useState<string>('');
  const [progressPercentage, setProgressPercentage] = useState(0);
  const [steps, setSteps] = useState<ProcessingStep[]>([]);
  const [startTime, setStartTime] = useState<number>(0);
  const [elapsedTime, setElapsedTime] = useState<number>(0);
  const [currentPageInfo, setCurrentPageInfo] = useState<{ current: number; total: number } | null>(null);

  const [wizardStep, setWizardStep] = useState<WizardStep>(null);
  const [userData, setUserData] = useState<UserData>({
    firstName: '',
    lastName: '',
    email: '',
    language: 'English',
    password: ''
  });

  const [showSignIn, setShowSignIn] = useState(false);
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [showSignInPassword, setShowSignInPassword] = useState(false);
  const [signInError, setSignInError] = useState('');
  const [signInLoading, setSignInLoading] = useState(false);

  const [signInView, setSignInView] = useState<'signin' | 'forgot' | 'forgotSent'>('signin');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');

  const [duplicateReport, setDuplicateReport] = useState<{ analysis_data: AnalysisResults; file_name: string } | null>(null);
  const bypassDuplicateRef = useRef(false);
  const [passwordResetBanner, setPasswordResetBanner] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('passwordReset') === '1') {
      setPasswordResetBanner(true);
      window.history.replaceState({}, '', '/');
      const timer = setTimeout(() => setPasswordResetBanner(false), 5000);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isAnalyzing && startTime > 0) {
      interval = setInterval(() => {
        setElapsedTime(Math.floor((Date.now() - startTime) / 1000));
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isAnalyzing, startTime]);

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  };

  const updateStepStatus = (stepId: string, status: ProcessingStep['status'], subLabel?: string) => {
    setSteps(prevSteps =>
      prevSteps.map(step =>
        step.id === stepId ? { ...step, status, subLabel } : step
      )
    );
  };

  const initializeSteps = () => {
    setSteps([
      { id: 'upload', label: 'Uploading File', status: 'pending' },
      { id: 'extract', label: 'Extracting Text', status: 'pending' },
      { id: 'analyze', label: 'AI Analysis', status: 'pending' },
      { id: 'save', label: 'Saving Report', status: 'pending' }
    ]);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      setWizardStep('preview');
    }
  };

  const handleAnalyze = async () => {
    if (!file) {
      alert('Please upload a file first');
      return;
    }

    if (!bypassDuplicateRef.current && userData.email) {
      try {
        const res = await fetch(`/api/reports?email=${encodeURIComponent(userData.email)}`);
        if (res.ok) {
          const existing = await res.json();
          const dup = Array.isArray(existing) ? existing.find((r: any) => r.file_name === file.name) : null;
          if (dup) {
            setDuplicateReport({ analysis_data: dup.analysis_data, file_name: dup.file_name });
            return;
          }
        }
      } catch {}
    }

    setIsAnalyzing(true);
    setStartTime(Date.now());
    setElapsedTime(0);
    setProgressPercentage(0);
    setCurrentPageInfo(null);
    initializeSteps();
    setProcessingStep('Uploading file...');
    updateStepStatus('upload', 'processing');
    setProgressPercentage(5);

    try {
      const uploadResult = await uploadFileToStorage(file);
      setProgressPercentage(15);
      updateStepStatus('upload', 'completed');

      if (!uploadResult.success) {
        updateStepStatus('upload', 'error');
        throw new Error(uploadResult.error || 'Failed to upload file');
      }

      setProcessingStep('Extracting text from document...');
      updateStepStatus('extract', 'processing');
      setProgressPercentage(20);

      let extractedText = '';
      let isImageBased = false;

      if (selectedType === 'pdf') {
        const pdfResult = await extractTextFromPdf(file);
        setProgressPercentage(30);

        if (pdfResult.success && pdfResult.text.length > 50) {
          extractedText = pdfResult.text;
          setProgressPercentage(45);
        } else {
          setProcessingStep('Converting PDF pages to images for OCR...');
          updateStepStatus('extract', 'processing', 'Converting to images');

          try {
            const imageFiles = await convertAllPdfPagesToImages(file);

            if (imageFiles.length === 0) {
              updateStepStatus('extract', 'error');
              throw new Error('Could not convert PDF pages to images. The PDF might be corrupted or password-protected.');
            }

            const allPagesText: string[] = [];
            setCurrentPageInfo({ current: 0, total: imageFiles.length });

            for (let i = 0; i < imageFiles.length; i++) {
              setCurrentPageInfo({ current: i + 1, total: imageFiles.length });
              setProcessingStep(`Performing OCR on page ${i + 1} of ${imageFiles.length}...`);
              updateStepStatus('extract', 'processing', `OCR on page ${i + 1}/${imageFiles.length}`);

              const pageProgress = 30 + ((i + 1) / imageFiles.length) * 15;
              setProgressPercentage(pageProgress);

              try {
                const ocrResult = await extractTextFromImage(imageFiles[i]);

                if (ocrResult.success && ocrResult.text.trim().length > 0) {
                  allPagesText.push(ocrResult.text);
                } else {
                  console.warn(`Failed to extract text from page ${i + 1}`);
                }
              } catch (ocrError) {
                console.error(`OCR error on page ${i + 1}:`, ocrError);
              }
            }

            if (allPagesText.length > 0) {
              extractedText = allPagesText.join('\n\n');
              isImageBased = true;
              setProgressPercentage(45);
            } else {
              updateStepStatus('extract', 'error');
              throw new Error(`Failed to extract text from the scanned PDF. Successfully converted ${imageFiles.length} page(s) but OCR could not read any text. Please ensure the document is clear and readable.`);
            }
          } catch (conversionError) {
            console.error('Error processing scanned PDF:', conversionError);
            updateStepStatus('extract', 'error');

            const errorMessage = conversionError instanceof Error ? conversionError.message : 'Unknown error occurred';
            throw new Error(`Failed to process scanned PDF: ${errorMessage}. Please try uploading individual pages as images.`);
          }
        }
      } else {
        updateStepStatus('extract', 'processing', 'Performing OCR');
        const ocrResult = await extractTextFromImage(file);
        setProgressPercentage(45);

        if (ocrResult.success) {
          extractedText = ocrResult.text;
          isImageBased = true;
        } else {
          updateStepStatus('extract', 'error');
          throw new Error(ocrResult.error || 'Failed to extract text from image');
        }
      }

      updateStepStatus('extract', 'completed');
      setProgressPercentage(50);

      if (!extractedText || extractedText.trim().length < 20) {
        throw new Error('Could not extract enough text from the document. Please ensure the document is clear and readable.');
      }

      setProcessingStep('Analyzing with AI...');
      updateStepStatus('analyze', 'processing', 'Processing medical data');
      setProgressPercentage(55);

      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          extractedText,
          fileType: selectedType,
          isImageBased,
          preferredLanguage: userData.language
        })
      });

      setProgressPercentage(75);

      if (!response.ok) {
        const errorData = await response.json();
        updateStepStatus('analyze', 'error');
        throw new Error(errorData.error || 'Failed to analyze report');
      }

      const results: AnalysisResults = await response.json();
      updateStepStatus('analyze', 'completed');
      setProgressPercentage(85);

      console.log('Analysis Results:', results);
      console.log('Patient Name:', results.patientName);
      console.log('Patient Age:', results.patientAge);
      console.log('Lab Provider:', results.labProvider);
      console.log('Report Date:', results.reportDate);
      console.log('Referred By Doctor:', results.referredByDoctor);
      console.log('AI Accuracy:', results.aiAccuracy);
      console.log('Key Insights:', results.keyInsights);

      if (!results.findings || results.findings.length === 0) {
        updateStepStatus('analyze', 'error');
        throw new Error('No medical parameters found in the document. Please ensure you uploaded a valid medical report.');
      }

      setProcessingStep('Saving report...');
      updateStepStatus('save', 'processing');
      setProgressPercentage(90);

      const saveResult = await saveHealthReport(
        file.name,
        selectedType,
        uploadResult.fileUrl || '',
        results,
        userData
      );

      if (!saveResult.success) {
        if (saveResult.error === 'EMAIL_EXISTS') {
          setIsAnalyzing(false);
          setProcessingStep('');
          setProgressPercentage(0);
          setCurrentPageInfo(null);
          openSignInModal();
          setSignInEmail(userData.email);
          setSignInError('An account with this email already exists. Please sign in to view your reports.');
          return;
        }
        console.error('Failed to save report to database:', saveResult.error);
      }

      updateStepStatus('save', 'completed');
      setProgressPercentage(100);

      setTimeout(() => {
        setIsAnalyzing(false);
        setProcessingStep('');
        setProgressPercentage(0);
        setCurrentPageInfo(null);
        onAnalysisComplete(results, userData);
      }, 500);

    } catch (error) {
      console.error('Error processing report:', error);
      setIsAnalyzing(false);
      setProcessingStep('');
      setProgressPercentage(0);
      setCurrentPageInfo(null);
      alert(error instanceof Error ? error.message : 'Failed to process the document. Please try again.');
    }
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signInEmail.trim() || !signInPassword.trim()) return;
    setSignInError('');
    setSignInLoading(true);
    const result = await onSignIn(signInEmail.trim(), signInPassword);
    setSignInLoading(false);
    if (!result.success) {
      setSignInError(result.error || 'Sign in failed.');
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail.trim()) return;
    setForgotError('');
    setForgotLoading(true);
    try {
      await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim().toLowerCase() }),
      });
      setSignInView('forgotSent');
    } catch {
      setForgotError('Something went wrong. Please try again.');
    } finally {
      setForgotLoading(false);
    }
  };

  const openSignInModal = () => {
    setSignInView('signin');
    setSignInError('');
    setSignInEmail('');
    setSignInPassword('');
    setForgotEmail('');
    setForgotError('');
    setShowSignIn(true);
  };

  return (
    <div className="min-h-screen relative flex flex-col">
      <AnimatedBackground />

      {passwordResetBanner && (
        <div
          data-testid="banner-password-reset-success"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-medium text-emerald-200 shadow-lg animate-fade-in"
          style={{ background: 'rgba(16,185,129,0.18)', border: '1px solid rgba(52,211,153,0.3)', backdropFilter: 'blur(12px)' }}
        >
          <svg className="w-4 h-4 text-emerald-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
          Password reset successfully. You can now sign in with your new password.
        </div>
      )}

      <div className="absolute top-4 right-4 z-20">
        <button
          data-testid="button-sign-in"
          onClick={() => { if (isReturningUser) { openSignInModal(); } }}
          disabled={!isReturningUser}
          title={!isReturningUser ? 'Complete your first report analysis to sign in' : undefined}
          className={`flex items-center gap-2 px-4 py-2 backdrop-blur-md rounded-full text-sm transition-all duration-200 ${isReturningUser ? 'text-gray-200 hover:text-white cursor-pointer' : 'text-gray-500 cursor-not-allowed opacity-50'}`}
          style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)' }}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          Sign In
        </button>
      </div>

      {showSignIn && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="rounded-2xl shadow-2xl w-full max-w-sm p-8" style={{ background: 'rgba(10,22,40,0.95)', border: '1px solid rgba(255,255,255,0.1)' }}>
            {/* Modal header */}
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold text-white">
                {signInView === 'signin' ? 'Welcome back' : signInView === 'forgot' ? 'Forgot password?' : 'Check your email'}
              </h2>
              <button
                data-testid="button-close-sign-in"
                onClick={() => setShowSignIn(false)}
                className="text-gray-500 hover:text-gray-300 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Sign In view */}
            {signInView === 'signin' && (
              <>
                <p className="text-sm text-gray-400 mb-6">Enter your email and password to access your previous report.</p>
                <form onSubmit={handleSignInSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-1">Email address</label>
                    <input
                      data-testid="input-sign-in-email"
                      type="email"
                      value={signInEmail}
                      onChange={(e) => setSignInEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-4 py-3 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                      style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-1">Password</label>
                    <div className="relative">
                      <input
                        data-testid="input-sign-in-password"
                        type={showSignInPassword ? 'text' : 'password'}
                        value={signInPassword}
                        onChange={(e) => setSignInPassword(e.target.value)}
                        placeholder="Your password"
                        className="w-full px-4 py-3 pr-11 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                        style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignInPassword(!showSignInPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          {showSignInPassword
                            ? <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                            : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          }
                        </svg>
                      </button>
                    </div>
                    <div className="mt-1.5 text-right">
                      <button
                        type="button"
                        data-testid="link-forgot-password"
                        onClick={() => { setSignInView('forgot'); setForgotEmail(signInEmail); setForgotError(''); }}
                        className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors"
                      >
                        Forgot password?
                      </button>
                    </div>
                  </div>
                  {signInError && (
                    <p data-testid="text-sign-in-error" className="text-sm text-red-400">{signInError}</p>
                  )}
                  <button
                    data-testid="button-sign-in-submit"
                    type="submit"
                    disabled={signInLoading}
                    className="w-full py-3 text-white rounded-xl text-sm font-semibold disabled:opacity-60 transition-all hover:scale-[1.02]"
                    style={{ background: 'linear-gradient(135deg, #06b6d4, #6366f1)', boxShadow: '0 0 20px rgba(6,182,212,0.2)' }}
                  >
                    {signInLoading ? 'Verifying…' : 'Sign In'}
                  </button>
                </form>
              </>
            )}

            {/* Forgot password view */}
            {signInView === 'forgot' && (
              <>
                <p className="text-sm text-gray-400 mb-6">Enter your email and we'll send you a reset link if an account exists.</p>
                <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-1">Email address</label>
                    <input
                      data-testid="input-forgot-email"
                      type="email"
                      value={forgotEmail}
                      onChange={(e) => { setForgotEmail(e.target.value); setForgotError(''); }}
                      placeholder="you@example.com"
                      className="w-full px-4 py-3 rounded-xl text-sm text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                      style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}
                      required
                      autoFocus
                    />
                    {forgotError && <p className="mt-1 text-xs text-red-400">{forgotError}</p>}
                  </div>
                  <button
                    data-testid="button-send-reset-link"
                    type="submit"
                    disabled={forgotLoading}
                    className="w-full py-3 text-white rounded-xl text-sm font-semibold disabled:opacity-60 transition-all hover:scale-[1.02]"
                    style={{ background: 'linear-gradient(135deg, #06b6d4, #6366f1)', boxShadow: '0 0 20px rgba(6,182,212,0.2)' }}
                  >
                    {forgotLoading ? 'Sending…' : 'Send Reset Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignInView('signin')}
                    className="w-full py-2 text-sm text-gray-400 hover:text-gray-200 transition-colors"
                  >
                    ← Back to sign in
                  </button>
                </form>
              </>
            )}

            {/* Forgot password sent view */}
            {signInView === 'forgotSent' && (
              <div className="text-center py-2">
                <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4" style={{ background: 'rgba(52,211,153,0.15)' }}>
                  <svg className="w-7 h-7 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </div>
                <p className="text-sm text-gray-300 mb-1">If an account with that email exists,</p>
                <p className="text-sm text-gray-300 mb-6">a reset link has been sent. Check your inbox.</p>
                <p className="text-xs text-gray-500 mb-4">The link expires in 1 hour.</p>
                <button
                  type="button"
                  onClick={() => setSignInView('signin')}
                  className="w-full py-2.5 text-sm rounded-xl text-gray-300 hover:text-white transition-colors"
                  style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}
                >
                  Back to sign in
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── HERO ── */}
      <div className="relative z-10 w-full min-h-screen flex items-center">
        <div className="w-full max-w-7xl mx-auto px-6 py-20 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">

          {/* Left: headline + upload */}
          <div>
            <div className="flex items-center gap-3 mb-4 text-[19px]">
              <img
                src="/KB_ai_health_logo_with_plus-removebg-preview.png"
                alt="Kritrima Buddhimattā Logo"
                className="w-10 h-10 object-contain drop-shadow-[0_0_10px_rgba(56,189,248,0.6)]"
              />
              <span className="text-xs font-semibold tracking-widest uppercase text-cyan-400 border border-cyan-500/30 rounded-full px-3 py-1" style={{ background: 'rgba(6,182,212,0.08)' }}>
                AI-Powered Health Analysis
              </span>
            </div>

            <h1 className="text-5xl md:text-6xl lg:text-7xl font-bold mb-3 leading-tight">
              <span className="bg-gradient-to-r from-cyan-300 via-blue-300 to-indigo-400 bg-clip-text text-transparent">Kritrima</span>{' '}
              <span className="text-white">Buddhimattā</span>
            </h1>

            <p className="text-xl md:text-2xl font-light text-gray-300 mb-6">
              <span className="font-semibold bg-gradient-to-r from-cyan-400 to-blue-400 bg-clip-text text-transparent">Smarter</span> Medical Report Analysis for Everyone
            </p>

            <p className="text-gray-400 text-base leading-relaxed mb-10 max-w-lg">
              Upload any blood test, X-ray, or scan report and get instant AI-powered explanations in plain language — including diet charts, risk insights, and Indian language support.
            </p>

            {/* Upload bar */}
            <div className="relative">
              <div className="flex items-center backdrop-blur-xl border border-white/15 rounded-full shadow-2xl hover:border-cyan-400/30 transition-all duration-300 p-2" style={{ background: 'rgba(255,255,255,0.06)' }}>
                <div className="relative flex-1 flex items-center">
                  <button
                    onClick={() => setShowDropdown(!showDropdown)}
                    className="flex items-center gap-2 px-4 py-3 hover:bg-white/10 rounded-full transition-colors"
                  >
                    {selectedType === 'pdf' ? (
                      <FileText className="w-5 h-5 text-cyan-300" />
                    ) : (
                      <Image className="w-5 h-5 text-cyan-300" />
                    )}
                    <span className="text-sm text-gray-200 capitalize">{selectedType}</span>
                    <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {showDropdown && (
                    <div className="absolute top-full left-0 mt-2 backdrop-blur-xl border border-white/15 rounded-xl shadow-2xl z-10 py-1 min-w-[150px]" style={{ background: 'rgba(10,22,40,0.95)' }}>
                      <button onClick={() => { setSelectedType('pdf'); setShowDropdown(false); setFile(null); }} className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-white/10 transition-colors">
                        <FileText className="w-4 h-4 text-cyan-400" />
                        <span className="text-sm text-gray-200">PDF</span>
                      </button>
                      <button onClick={() => { setSelectedType('photo'); setShowDropdown(false); setFile(null); }} className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-white/10 transition-colors">
                        <Image className="w-4 h-4 text-cyan-400" />
                        <span className="text-sm text-gray-200">Photo</span>
                      </button>
                    </div>
                  )}

                  <div className="flex-1 px-4">
                    <input type="file" id="file-upload" accept={selectedType === 'pdf' ? '.pdf' : 'image/*'} onChange={handleFileChange} className="hidden" />
                    <label htmlFor="file-upload" className="cursor-pointer text-gray-400 text-sm flex items-center gap-2">
                      {file ? <span className="truncate text-gray-200">{file.name}</span> : <span>Upload your medical report...</span>}
                    </label>
                  </div>

                  <label htmlFor="file-upload" className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/15 border border-white/10 rounded-full cursor-pointer transition-colors">
                    <Upload className="w-4 h-4 text-cyan-300" />
                    <span className="text-sm text-gray-200">Upload</span>
                  </label>
                </div>

                <button
                  onClick={() => file && setWizardStep('preview')}
                  disabled={!file || isAnalyzing}
                  className="ml-2 px-6 py-3 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:from-gray-600 disabled:to-gray-700 disabled:cursor-not-allowed text-white rounded-full transition-all font-semibold shadow-lg shadow-cyan-500/25"
                >
                  Continue
                </button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-4">
              {['Blood Test', 'X-Ray', 'Ultrasound', 'MRI / CT'].map(t => (
                <span key={t} className="text-xs text-gray-600 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 inline-block" />{t}
                </span>
              ))}
            </div>

            {/* Trust badges */}
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5 text-xs text-gray-500 border border-white/10 rounded-full px-3 py-1.5" style={{ background: 'rgba(255,255,255,0.04)' }}>
                <Lock className="w-3 h-3 text-emerald-400" /> HTTPS Encrypted
              </span>
              <span className="flex items-center gap-1.5 text-xs text-gray-500 border border-white/10 rounded-full px-3 py-1.5" style={{ background: 'rgba(255,255,255,0.04)' }}>
                <ShieldCheck className="w-3 h-3 text-cyan-400" /> DPDP Act 2023
              </span>
              <span className="flex items-center gap-1.5 text-xs text-gray-500 border border-white/10 rounded-full px-3 py-1.5" style={{ background: 'rgba(255,255,255,0.04)' }}>
                <Award className="w-3 h-3 text-amber-400" /> NDHM/ABDM Aligned
              </span>
            </div>
          </div>

          {/* Right: App screenshot */}
          <div className="relative hidden lg:flex items-center justify-center">
            <div className="absolute inset-0 rounded-3xl" style={{ background: 'radial-gradient(ellipse at center, rgba(6,182,212,0.15) 0%, transparent 70%)' }} />
            <div className="relative w-full max-w-lg rounded-2xl overflow-hidden shadow-2xl" style={{ border: '1px solid rgba(6,182,212,0.25)', boxShadow: '0 0 60px rgba(6,182,212,0.15), 0 25px 50px rgba(0,0,0,0.5)' }}>
              <div className="flex items-center gap-1.5 px-4 py-3" style={{ background: 'rgba(10,22,40,0.9)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <span className="w-3 h-3 rounded-full bg-red-400/70" />
                <span className="w-3 h-3 rounded-full bg-amber-400/70" />
                <span className="w-3 h-3 rounded-full bg-emerald-400/70" />
                <span className="ml-3 text-xs text-gray-500">Kritrima Buddhimattā — AI Health Analysis</span>
              </div>
              <img
                src="/app-screenshot.jpg"
                alt="Kritrima Buddhimattā app screenshot"
                className="w-full block"
              />
            </div>
          </div>
        </div>

        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 text-gray-600 animate-bounce">
          <span className="text-xs tracking-widest uppercase">Scroll to explore</span>
          <ChevronDown className="w-5 h-5" />
        </div>
      </div>

      {/* ── HOW IT HELPS ── */}
      <div className="relative z-10 w-full max-w-6xl mx-auto px-6 py-20">
        <div className="text-center mb-14">
          <span className="inline-block px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase mb-4 border border-cyan-500/30 text-cyan-400" style={{ background: 'rgba(6,182,212,0.08)' }}>Why Kritrima Buddhimattā</span>
          <h2 className="text-3xl md:text-4xl font-light text-white mb-4">Your medical report, <span className="font-semibold bg-gradient-to-r from-cyan-300 to-blue-400 bg-clip-text text-transparent">explained simply</span></h2>
          <p className="text-gray-400 max-w-xl mx-auto text-sm leading-relaxed">
            Medical reports are full of complex terms, abbreviations, and numbers. We translate all of that into plain language so you can understand what's happening in your body.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { icon: Brain, glow: 'rgba(56,189,248,0.12)', border: 'rgba(56,189,248,0.2)', iconBg: 'rgba(56,189,248,0.12)', iconColor: 'text-cyan-400', title: 'AI-Powered Understanding', desc: 'GPT-4o reads your report exactly as a doctor would — identifying every parameter, comparing it to normal ranges, and explaining what deviations mean for your health.' },
            { icon: ShieldCheck, glow: 'rgba(52,211,153,0.12)', border: 'rgba(52,211,153,0.2)', iconBg: 'rgba(52,211,153,0.12)', iconColor: 'text-emerald-400', title: 'Privacy First', desc: 'Your report is analyzed and immediately discarded from our AI pipeline. Only your results are saved — securely encrypted — and only you can access them.' },
            { icon: Languages, glow: 'rgba(167,139,250,0.12)', border: 'rgba(167,139,250,0.2)', iconBg: 'rgba(167,139,250,0.12)', iconColor: 'text-violet-400', title: 'Indian Language Support', desc: 'Receive your full report analysis in Hindi, Bengali, Tamil, Telugu, Gujarati, Marathi, Kannada, and more — so your family can understand too.' }
          ].map(({ icon: Icon, border, iconBg, iconColor, title, desc }) => (
            <div key={title} className="rounded-2xl p-6 backdrop-blur-md hover:translate-y-[-2px] transition-all duration-200" style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${border}` }}>
              <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ background: iconBg }}>
                <Icon className={`w-6 h-6 ${iconColor}`} />
              </div>
              <h3 className="font-semibold text-white mb-2">{title}</h3>
              <p className="text-sm text-gray-400 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── HOW IT WORKS ── */}
      <div className="relative z-10 w-full py-20" style={{ background: 'rgba(255,255,255,0.02)', borderTop: '1px solid rgba(255,255,255,0.06)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-14">
            <span className="inline-block px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase mb-4 border border-indigo-500/30 text-indigo-400" style={{ background: 'rgba(99,102,241,0.08)' }}>Simple Process</span>
            <h2 className="text-3xl md:text-4xl font-light text-white mb-4">How it <span className="font-semibold bg-gradient-to-r from-indigo-300 to-purple-400 bg-clip-text text-transparent">works</span></h2>
            <p className="text-gray-400 max-w-xl mx-auto text-sm">From upload to full analysis in under 60 seconds</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 relative">
            <div className="hidden md:block absolute top-8 left-[12.5%] right-[12.5%] h-px bg-gradient-to-r from-cyan-500/40 via-indigo-500/40 to-purple-500/40" />
            {[
              { step: '01', icon: Upload, iconBg: 'rgba(56,189,248,0.15)', iconColor: 'text-cyan-400', stepColor: 'text-cyan-500', glowColor: 'rgba(56,189,248,0.3)', title: 'Upload Report', desc: 'Upload your PDF lab report or a photo of a physical report. We support blood tests, X-rays, ultrasounds, and more.' },
              { step: '02', icon: ScanLine, iconBg: 'rgba(99,102,241,0.15)', iconColor: 'text-indigo-400', stepColor: 'text-indigo-500', glowColor: 'rgba(99,102,241,0.3)', title: 'Text Extraction', desc: 'Our OCR engine reads every value from your report — even handwritten notes and scanned documents.' },
              { step: '03', icon: Brain, iconBg: 'rgba(167,139,250,0.15)', iconColor: 'text-violet-400', stepColor: 'text-violet-500', glowColor: 'rgba(167,139,250,0.3)', title: 'AI Analysis', desc: 'GPT-4o compares each parameter against medical reference ranges and generates plain-language explanations.' },
              { step: '04', icon: HeartPulse, iconBg: 'rgba(192,132,252,0.15)', iconColor: 'text-purple-400', stepColor: 'text-purple-500', glowColor: 'rgba(192,132,252,0.3)', title: 'View Results', desc: 'See color-coded findings, diet recommendations, risk indicators, and reference range bars — all in your language.' }
            ].map(({ step, icon: Icon, iconBg, iconColor, stepColor, glowColor, title, desc }) => (
              <div key={step} className="relative flex flex-col items-center text-center">
                <div className="w-16 h-16 rounded-full flex items-center justify-center mb-4 relative z-10" style={{ background: iconBg, boxShadow: `0 0 24px ${glowColor}`, border: '1px solid rgba(255,255,255,0.1)' }}>
                  <Icon className={`w-7 h-7 ${iconColor}`} />
                </div>
                <span className={`text-xs font-bold ${stepColor} mb-1`}>{step}</span>
                <h3 className="font-semibold text-white mb-2 text-sm">{title}</h3>
                <p className="text-xs text-gray-400 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── SCREENSHOT COLLAGE ── */}
      <div className="relative z-10 w-full py-20 overflow-hidden" style={{ background: 'linear-gradient(180deg, rgba(6,182,212,0.04) 0%, rgba(99,102,241,0.06) 100%)', borderTop: '1px solid rgba(255,255,255,0.06)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-12">
            <span className="inline-block px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase mb-4 border border-cyan-500/30 text-cyan-400" style={{ background: 'rgba(6,182,212,0.08)' }}>See it in Action</span>
            <h2 className="text-3xl md:text-4xl font-light text-white mb-3">View a <span className="font-semibold bg-gradient-to-r from-cyan-300 to-blue-400 bg-clip-text text-transparent">real example</span></h2>
            <p className="text-gray-400 text-sm max-w-lg mx-auto">From uploading your report to getting a full health breakdown — here's what Kritrima Buddhimattā delivers.</p>
          </div>

          {/* Feature Spotlight rows */}
          <div className="space-y-16">

            {/* Row 1: Dashboard (image left) + Visual Analysis (image right) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              {/* Health Dashboard */}
              <div className="rounded-2xl overflow-hidden relative group flex flex-col" style={{ border: '1px solid rgba(6,182,212,0.3)', boxShadow: '0 16px 48px rgba(0,0,0,0.5)' }}>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2" style={{ background: 'rgba(6,182,212,0.08)' }}>
                  <div className="w-2 h-2 rounded-full bg-cyan-400" />
                  <span className="text-xs font-semibold text-cyan-400 uppercase tracking-wider">Health Dashboard</span>
                </div>
                <div className="relative overflow-hidden flex-1" style={{ height: '340px' }}>
                  <img
                    src="/ss_dashboard.png"
                    alt="Health Dashboard with Parameter Trends"
                    className="w-full object-cover object-top group-hover:scale-110 group-hover:object-[center_30%] transition-all duration-700 ease-in-out"
                    style={{ height: '100%' }}
                  />
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" style={{ background: 'linear-gradient(to bottom, transparent 60%, rgba(2,8,23,0.7))' }} />
                </div>
                <div className="p-4" style={{ background: 'rgba(6,182,212,0.05)' }}>
                  <p className="text-sm text-gray-300 font-medium mb-1">📈 Parameter Trends over time</p>
                  <p className="text-xs text-gray-500">Circular progress rings, category scores, and multi-report trend charts with normal range bands.</p>
                </div>
              </div>

              {/* Visual Analysis */}
              <div className="rounded-2xl overflow-hidden relative group flex flex-col" style={{ border: '1px solid rgba(251,191,36,0.3)', boxShadow: '0 16px 48px rgba(0,0,0,0.5)' }}>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2" style={{ background: 'rgba(251,191,36,0.08)' }}>
                  <div className="w-2 h-2 rounded-full bg-amber-400" />
                  <span className="text-xs font-semibold text-amber-400 uppercase tracking-wider">Visual Analysis</span>
                </div>
                <div className="relative overflow-hidden flex-1" style={{ height: '340px' }}>
                  <img
                    src="/ss_visual.png"
                    alt="Visual Reference Range Analysis"
                    className="w-full object-cover object-top group-hover:scale-110 group-hover:object-[center_20%] transition-all duration-700 ease-in-out"
                    style={{ height: '100%' }}
                  />
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" style={{ background: 'linear-gradient(to bottom, transparent 60%, rgba(2,8,23,0.7))' }} />
                </div>
                <div className="p-4" style={{ background: 'rgba(251,191,36,0.05)' }}>
                  <p className="text-sm text-gray-300 font-medium mb-1">📊 Reference range bar charts</p>
                  <p className="text-xs text-gray-500">Instant visual bars showing your value vs lower/upper limits with colour-coded status — green for healthy, red for concern.</p>
                </div>
              </div>
            </div>

            {/* Row 2: What is (image left) + Diet Chart (image right) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              {/* What is modal */}
              <div className="rounded-2xl overflow-hidden relative group flex flex-col" style={{ border: '1px solid rgba(167,139,250,0.3)', boxShadow: '0 16px 48px rgba(0,0,0,0.5)' }}>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2" style={{ background: 'rgba(167,139,250,0.08)' }}>
                  <div className="w-2 h-2 rounded-full bg-violet-400" />
                  <span className="text-xs font-semibold text-violet-400 uppercase tracking-wider">Interactive Body Diagram</span>
                </div>
                <div className="relative overflow-hidden flex-1" style={{ height: '400px' }}>
                  <img
                    src="/ss_galactose.png"
                    alt="What is Total Galactose modal with body diagram"
                    className="w-full object-cover object-top group-hover:scale-110 group-hover:object-center transition-all duration-700 ease-in-out"
                    style={{ height: '100%' }}
                  />
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" style={{ background: 'linear-gradient(to bottom, transparent 60%, rgba(2,8,23,0.7))' }} />
                </div>
                <div className="p-4" style={{ background: 'rgba(167,139,250,0.05)' }}>
                  <p className="text-sm text-gray-300 font-medium mb-1">🫀 "What is this?" — AI plain-language explainer</p>
                  <p className="text-xs text-gray-500">Tap any parameter for a full explanation with a body diagram, what the value means, where it occurs, and what it means for you.</p>
                </div>
              </div>

              {/* Diet Chart */}
              <div className="rounded-2xl overflow-hidden relative group flex flex-col" style={{ border: '1px solid rgba(52,211,153,0.3)', boxShadow: '0 16px 48px rgba(0,0,0,0.5)' }}>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2" style={{ background: 'rgba(52,211,153,0.08)' }}>
                  <div className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">AI-Generated Diet Chart</span>
                </div>
                <div className="relative overflow-hidden flex-1" style={{ height: '400px' }}>
                  <img
                    src="/ss_diet.png"
                    alt="AI-Generated personalised diet chart"
                    className="w-full object-cover object-top group-hover:scale-110 group-hover:object-[center_25%] transition-all duration-700 ease-in-out"
                    style={{ height: '100%' }}
                  />
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" style={{ background: 'linear-gradient(to bottom, transparent 60%, rgba(2,8,23,0.7))' }} />
                </div>
                <div className="p-4" style={{ background: 'rgba(52,211,153,0.05)' }}>
                  <p className="text-sm text-gray-300 font-medium mb-1">🥗 Personalised 7-day meal plan</p>
                  <p className="text-xs text-gray-500">A downloadable meal plan tailored to your specific report findings — with daily calorie targets, meal timing, and Indian food options.</p>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* ── FEATURES ── */}
      <div className="relative z-10 w-full max-w-6xl mx-auto px-6 py-20">
        <div className="text-center mb-14">
          <span className="inline-block px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase mb-4 border border-emerald-500/30 text-emerald-400" style={{ background: 'rgba(52,211,153,0.08)' }}>What You Get</span>
          <h2 className="text-3xl md:text-4xl font-light text-white mb-4">Packed with <span className="font-semibold bg-gradient-to-r from-emerald-300 to-cyan-400 bg-clip-text text-transparent">powerful features</span></h2>
          <p className="text-gray-400 max-w-xl mx-auto text-sm">Every analysis comes with a full suite of tools to help you understand and act on your results</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            { icon: Activity, iconBg: 'rgba(56,189,248,0.12)', iconColor: 'text-cyan-400', borderColor: 'rgba(56,189,248,0.15)', title: 'Reference Range Bars', desc: 'Visual bars show exactly where your values fall relative to the healthy range — at a glance.' },
            { icon: BookOpen, iconBg: 'rgba(251,191,36,0.12)', iconColor: 'text-amber-400', borderColor: 'rgba(251,191,36,0.15)', title: 'Plain-Language Explanations', desc: 'Every finding explained in simple terms, including what causes it, what to watch, and what to discuss with your doctor.' },
            { icon: Utensils, iconBg: 'rgba(52,211,153,0.12)', iconColor: 'text-emerald-400', borderColor: 'rgba(52,211,153,0.15)', title: 'Personalised Diet Chart', desc: 'Get a 7-day meal plan specifically tailored to your report findings, with Indian food options and timing.' },
            { icon: Brain, iconBg: 'rgba(167,139,250,0.12)', iconColor: 'text-violet-400', borderColor: 'rgba(167,139,250,0.15)', title: 'AI Condition Explainer', desc: '"What is this?" button on every finding opens an interactive body diagram that shows which organ is affected and why.' },
            { icon: Languages, iconBg: 'rgba(99,102,241,0.12)', iconColor: 'text-indigo-400', borderColor: 'rgba(99,102,241,0.15)', title: 'Full Translation', desc: 'Translate the entire results page — every label, finding, and recommendation — into your preferred Indian language.' },
            { icon: Clock, iconBg: 'rgba(251,113,133,0.12)', iconColor: 'text-rose-400', borderColor: 'rgba(251,113,133,0.15)', title: 'Patient History', desc: 'Every report you upload is saved to your secure history. Compare findings over time to track your health progress.' },
          ].map(({ icon: Icon, iconBg, iconColor, borderColor, title, desc }) => (
            <div key={title} className="rounded-2xl p-5 backdrop-blur-md hover:-translate-y-1 transition-all duration-200 cursor-default" style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${borderColor}` }}>
              <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3" style={{ background: iconBg }}>
                <Icon className={`w-5 h-5 ${iconColor}`} />
              </div>
              <h3 className="font-semibold text-white text-sm mb-1.5">{title}</h3>
              <p className="text-xs text-gray-400 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── SUPPORTED REPORT TYPES ── */}
      <div className="relative z-10 w-full py-16" style={{ background: 'rgba(255,255,255,0.02)', borderTop: '1px solid rgba(255,255,255,0.06)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="max-w-4xl mx-auto px-6 text-center">
          <span className="inline-block px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase mb-4 border border-rose-500/30 text-rose-400" style={{ background: 'rgba(251,113,133,0.08)' }}>Supported Reports</span>
          <h2 className="text-3xl font-light text-white mb-3">Works with <span className="font-semibold bg-gradient-to-r from-rose-400 to-pink-400 bg-clip-text text-transparent">all major report types</span></h2>
          <p className="text-gray-400 text-sm mb-10">Upload any standard medical report — we'll figure out what type it is automatically</p>
          <div className="flex flex-wrap justify-center gap-3">
            {[
              { icon: FlaskConical, label: 'Blood Test / CBC' },
              { icon: Microscope, label: 'Pathology Report' },
              { icon: Radiation, label: 'X-Ray Report' },
              { icon: Activity, label: 'ECG / EKG Report' },
              { icon: ScanLine, label: 'Ultrasound / USG' },
              { icon: HeartPulse, label: 'Lipid Profile' },
              { icon: Stethoscope, label: 'Thyroid Panel' },
              { icon: Brain, label: 'MRI / CT Scan' },
              { icon: FlaskConical, label: 'Urine Analysis' },
              { icon: Microscope, label: 'Liver Function' },
              { icon: FlaskConical, label: 'Kidney Function' },
              { icon: Activity, label: 'HbA1c / Diabetes' },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-2 px-4 py-2.5 rounded-full backdrop-blur-sm hover:scale-105 transition-all cursor-default" style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(251,113,133,0.25)' }}>
                <Icon className="w-4 h-4 text-rose-400 flex-shrink-0" />
                <span className="text-sm text-gray-200 font-medium">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── COMPLIANCE ── */}
      <div className="relative z-10 w-full py-16">
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-10">
            <span className="inline-block px-4 py-1.5 rounded-full text-xs font-semibold tracking-widest uppercase mb-4 border border-emerald-500/30 text-emerald-400" style={{ background: 'rgba(52,211,153,0.08)' }}>Compliance &amp; Security</span>
            <h2 className="text-3xl font-light text-white mb-3">Built with <span className="font-semibold bg-gradient-to-r from-emerald-300 to-cyan-400 bg-clip-text text-transparent">trust &amp; compliance</span></h2>
            <p className="text-gray-400 text-sm max-w-lg mx-auto">Your health data is handled with the highest standards of privacy, security, and regulatory compliance.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: ShieldCheck,
                iconBg: 'rgba(52,211,153,0.12)',
                iconColor: 'text-emerald-400',
                border: 'rgba(52,211,153,0.2)',
                badge: 'Legal',
                badgeColor: 'text-emerald-400',
                title: 'Digital Personal Data Protection Act, 2023',
                desc: 'Fully compliant with India\'s DPDP Act, 2023. We collect only the minimum data required, process it with explicit consent, and respect all your data rights — including access, correction, and deletion.'
              },
              {
                icon: Lock,
                iconBg: 'rgba(56,189,248,0.12)',
                iconColor: 'text-cyan-400',
                border: 'rgba(56,189,248,0.2)',
                badge: 'Security',
                badgeColor: 'text-cyan-400',
                title: 'Data Encrypted via HTTPS / TLS',
                desc: 'All data transmitted between your device and our servers is protected by industry-standard TLS encryption. Your medical reports are stored with AES-256 encryption at rest.'
              },
              {
                icon: Award,
                iconBg: 'rgba(251,191,36,0.12)',
                iconColor: 'text-amber-400',
                border: 'rgba(251,191,36,0.2)',
                badge: 'Healthcare',
                badgeColor: 'text-amber-400',
                title: 'National Health Authority — NDHM / ABDM',
                desc: 'Aligned with the National Digital Health Mission (NDHM) and Ayushman Bharat Digital Mission (ABDM) guidelines for digital health data management and patient privacy in India.'
              }
            ].map(({ icon: Icon, iconBg, iconColor, border, badge, badgeColor, title, desc }) => (
              <div key={title} className="rounded-2xl p-6 backdrop-blur-md hover:-translate-y-1 transition-all duration-200" style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${border}` }}>
                <div className="flex items-start justify-between mb-4">
                  <div className="w-12 h-12 rounded-xl flex items-center justify-center" style={{ background: iconBg }}>
                    <Icon className={`w-6 h-6 ${iconColor}`} />
                  </div>
                  <span className={`text-xs font-semibold ${badgeColor} border rounded-full px-2 py-0.5`} style={{ borderColor: border }}>{badge}</span>
                </div>
                <h3 className="font-semibold text-white text-sm mb-2 leading-snug">{title}</h3>
                <p className="text-xs text-gray-400 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── CTA STRIP ── */}
      <div className="relative z-10 w-full py-20 overflow-hidden">
        <div className="absolute inset-0" style={{ background: 'linear-gradient(135deg, rgba(6,182,212,0.15) 0%, rgba(99,102,241,0.15) 50%, rgba(139,92,246,0.15) 100%)', borderTop: '1px solid rgba(255,255,255,0.08)' }} />
        <div className="relative max-w-3xl mx-auto px-6 text-center">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-6" style={{ background: 'linear-gradient(135deg, rgba(6,182,212,0.3), rgba(99,102,241,0.3))', border: '1px solid rgba(255,255,255,0.1)' }}>
            <HeartPulse className="w-7 h-7 text-cyan-300" />
          </div>
          <h2 className="text-2xl md:text-3xl font-semibold text-white mb-3">Ready to understand your health?</h2>
          <p className="text-gray-400 text-sm mb-8">Upload any medical report and get your full AI-powered analysis — free, private, and in your language.</p>
          <button
            onClick={() => document.getElementById('file-upload')?.click()}
            className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full font-semibold text-sm text-white transition-all hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #06b6d4, #6366f1)', boxShadow: '0 0 30px rgba(6,182,212,0.3)' }}
          >
            <Upload className="w-4 h-4" />
            Upload Your Report Now
          </button>
        </div>
      </div>

      {isAnalyzing && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl max-w-2xl w-full p-8 transform transition-all border border-gray-200/50">
            <div className="text-center mb-6">
              <h2 className="text-2xl font-semibold text-gray-900 mb-2">
                Processing Your Report
              </h2>
              <p className="text-gray-600 text-sm">
                Please wait while we analyze your medical document
              </p>
            </div>

            <div className="mb-6">
              <ProgressBar percentage={progressPercentage} color="blue" />
            </div>

            <div className="flex items-center justify-between mb-6 text-sm text-gray-600 bg-gray-50 rounded-lg p-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4" />
                <span>Elapsed: <strong>{formatTime(elapsedTime)}</strong></span>
              </div>
              {currentPageInfo && (
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4" />
                  <span>Page: <strong>{currentPageInfo.current} / {currentPageInfo.total}</strong></span>
                </div>
              )}
            </div>

            <div className="bg-gray-50 rounded-lg p-4">
              <StepIndicator steps={steps} compact />
            </div>

            <div className="mt-6 text-center">
              <p className="text-sm text-gray-500 italic">
                {processingStep || 'Processing...'}
              </p>
            </div>
          </div>
        </div>
      )}

      {wizardStep === 'preview' && file && (
        <FilePreview
          file={file}
          fileType={selectedType}
          onNext={() => setWizardStep('name')}
          onClose={() => {
            setWizardStep(null);
            setFile(null);
          }}
        />
      )}

      {wizardStep === 'name' && (
        <NameForm
          onNext={(firstName, lastName) => {
            setUserData({ ...userData, firstName, lastName });
            setWizardStep('email');
          }}
          onClose={() => setWizardStep(null)}
          initialFirstName={userData.firstName}
          initialLastName={userData.lastName}
        />
      )}

      {wizardStep === 'email' && (
        <EmailForm
          onNext={(email, password) => {
            setUserData({ ...userData, email, password });
            setWizardStep('language');
          }}
          onOpenSignIn={(email) => {
            setWizardStep(null);
            openSignInModal();
            setSignInEmail(email);
          }}
          onClose={() => setWizardStep(null)}
          initialEmail={userData.email}
        />
      )}

      {wizardStep === 'language' && (
        <LanguageSelection
          onNext={(language) => {
            setUserData({ ...userData, language });
            setWizardStep('terms');
          }}
          onClose={() => setWizardStep(null)}
          initialLanguage={userData.language}
        />
      )}

      {wizardStep === 'terms' && (
        <TermsAcceptance
          onAnalyze={() => {
            setWizardStep(null);
            handleAnalyze();
          }}
          onClose={() => setWizardStep(null)}
          isAnalyzing={isAnalyzing}
        />
      )}

      {duplicateReport && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-amber-50 border-b border-amber-100 p-5 flex items-start gap-3">
              <div className="w-10 h-10 bg-amber-100 rounded-full flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Report Already Exists</h3>
                <p className="text-sm text-gray-500 mt-0.5">We found a previous upload with the same name</p>
              </div>
              <button
                onClick={() => { setDuplicateReport(null); setWizardStep('terms'); }}
                className="ml-auto p-1 text-gray-400 hover:text-gray-600 rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <div className="bg-gray-50 rounded-lg p-3 mb-4 flex items-center gap-2">
                <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                <span className="text-sm text-gray-700 font-medium truncate">{duplicateReport.file_name}</span>
              </div>
              <p className="text-sm text-gray-600 mb-5">
                This report has already been analysed and saved to your history. Re-uploading the same report will produce the same results.
                <strong className="text-amber-700"> Your existing analysis is stored in your Patient History.</strong>
              </p>
              <div className="space-y-2">
                <button
                  data-testid="button-view-existing"
                  onClick={() => {
                    setDuplicateReport(null);
                    setWizardStep(null);
                    onAnalysisComplete(duplicateReport.analysis_data, userData);
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors font-medium text-sm"
                >
                  <History className="w-4 h-4" />
                  View Existing Analysis
                </button>
                <button
                  data-testid="button-reanalyze"
                  onClick={() => {
                    bypassDuplicateRef.current = true;
                    setDuplicateReport(null);
                    setTimeout(() => {
                      handleAnalyze();
                      bypassDuplicateRef.current = false;
                    }, 50);
                  }}
                  className="w-full px-4 py-2.5 text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors font-medium text-sm"
                >
                  Re-analyze Anyway
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <Footer />
    </div>
  );
}
