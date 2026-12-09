import { useState, useEffect, useRef } from 'react';
import { Upload, FileText, Image, Clock, AlertTriangle, X, History, Brain, ShieldCheck, Languages, BookOpen, Utensils, Stethoscope, ChevronDown, ScanLine, FlaskConical, Microscope, Radiation, HeartPulse, Activity, Lock, Award } from 'lucide-react';
import Footer from './Footer';
import { extractTextFromPdf, convertAllPdfPagesToImages } from '../services/pdfExtractor';
import { extractTextFromImage } from '../services/ocrExtractor';
import { uploadFileToStorage } from '../services/storageService';
import { privacyFetch as fetch } from '../privacy/client';
import { saveHealthReport, queuePendingReport, getReportAnalysisStatus, type IdentityReview } from '../services/reportService';
import IdentityMismatchDialog, { type PendingIdentityReview } from './IdentityMismatchDialog';
import { getProfiles } from '../services/profileService';
import ProgressBar from './ProgressBar';
import StepIndicator, { ProcessingStep } from './StepIndicator';
import FilePreview from './FilePreview';
import NameForm from './NameForm';
import EmailForm from './EmailForm';
import LanguageSelection from './LanguageSelection';
import TermsAcceptance from './TermsAcceptance';
import PhotoSlideshow from './PhotoSlideshow';
import { useDialogFocus } from '../hooks/useDialogFocus';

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

/** Record of the Tier-3 safety re-read of a critical finding (mirrors
 *  VerificationRecord in server/analyze.ts). Reporting only: it can never
 *  change, downgrade or remove a finding. */
export interface VerificationRecord {
  status: 'passed' | 'flagged' | 'skipped';
  provider?: string;
  degraded?: boolean;
  issues?: string[];
  reason?: string;
}

export interface AnalysisResults {
  reportType: string;
  findings: Finding[];
  patientName?: string;
  patientAge?: string;
  /** Free-form sex/gender exactly as extracted from the report, when explicitly stated. */
  patientSex?: string;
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
  /** Outcome of the critical-finding safety re-read, recorded by the server
   *  only when the report had an urgent finding (absent on older reports). */
  verification?: VerificationRecord;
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
  // Plain-language redesign (FINDING-CARD-PLAIN-LANGUAGE.md) — additive, only
  // populated for categorical/descriptive findings (e.g. imaging) that have no
  // numeric value to gauge. `band` mirrors the same normal/monitor/discuss/urgent
  // vocabulary already computed server-side in server/lib/severity.ts.
  band?: 'normal' | 'monitor' | 'discuss' | 'urgent';
  plainHeadline?: string;
  // Pay-per-use credits: true when the server withheld cause/diet/risks/
  // futureAnalysis for this finding because the report isn't unlocked yet.
  // Severity, explanation, and precautions are always sent regardless.
  locked?: boolean;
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
  // These overlays are conditionally rendered inside this always-mounted
  // component, so the focus trap has to be told when each one is open.
  const signInDialogRef = useDialogFocus<HTMLDivElement>(showSignIn);
  const duplicateDialogRef = useDialogFocus<HTMLDivElement>(duplicateReport !== null);
  const analyzingDialogRef = useDialogFocus<HTMLDivElement>(isAnalyzing);
  const [passwordResetBanner, setPasswordResetBanner] = useState(false);
  const analysisPollRef = useRef<number | null>(null);
  const [pendingIdentityReview, setPendingIdentityReview] = useState<PendingIdentityReview | null>(null);
  const [pendingCompletion, setPendingCompletion] = useState<{ results: AnalysisResults; user: UserData } | null>(null);

  /** Shared by the synchronous and queued/background upload paths: only
   * hands control to onAnalysisComplete once any identity mismatch has been
   * resolved (or the account has no other profiles to conflict with). */
  const finishAnalysis = async (results: AnalysisResults, completedUserData: UserData, reportId: string | undefined, identityReview: IdentityReview | null | undefined) => {
    if (identityReview && reportId) {
      let matchedProfileName: string | undefined;
      let activeProfileId: number | null = null;
      let activeProfileName: string | undefined;
      const profilesData = await getProfiles();
      if (profilesData) {
        activeProfileId = profilesData.activeProfileId;
        activeProfileName = profilesData.profiles.find((p) => p.id === profilesData.activeProfileId)?.displayName;
        if (identityReview.matchedProfileId) {
          matchedProfileName = profilesData.profiles.find((p) => p.id === identityReview.matchedProfileId)?.displayName;
        }
      }
      setPendingCompletion({ results, user: completedUserData });
      setPendingIdentityReview({
        reportId,
        confidence: identityReview.confidence,
        matchedProfileId: identityReview.matchedProfileId,
        matchedProfileName,
        extractedName: identityReview.extractedName,
        reasons: identityReview.reasons,
        activeProfileId,
        activeProfileName,
      });
      return;
    }
    onAnalysisComplete(results, completedUserData);
  };

  useEffect(() => () => { if (analysisPollRef.current) window.clearInterval(analysisPollRef.current); }, []);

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
        // Identity comes from the session server-side — the email query param
        // is ignored by the server, so it's not sent.
        const res = await fetch(`/api/reports`);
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
        if (errorData.transient) {
          // AI is temporarily out of capacity — create the account now and
          // finish analysis in the background instead of failing signup.
          updateStepStatus('analyze', 'processing', "Queued — we'll finish this automatically");
          setProcessingStep("We're preparing your explanation — this can take a few minutes during high demand.");
          setProgressPercentage(80);

          const queued = await queuePendingReport({
            fileName: file.name,
            fileType: selectedType,
            fileUrl: uploadResult.fileUrl || '',
            extractedText,
            isImageBased,
            userData,
            reportId: errorData.reportId,
          });

          if (!queued.success || !queued.reportId) {
            if (queued.error === 'EMAIL_EXISTS') {
              setIsAnalyzing(false);
              setProcessingStep('');
              setProgressPercentage(0);
              setCurrentPageInfo(null);
              openSignInModal();
              setSignInEmail(userData.email);
              setSignInError('An account with this email already exists. Please sign in to view your reports.');
              return;
            }
            updateStepStatus('analyze', 'error');
            throw new Error(queued.error || 'Your report could not be saved.');
          }

          updateStepStatus('save', 'processing', 'Waiting for your explanation');
          const reportId = queued.reportId;
          analysisPollRef.current = window.setInterval(async () => {
            const status = await getReportAnalysisStatus(reportId);
            if (!status) return;
            if (status.status === 'complete' && status.analysisData) {
              if (analysisPollRef.current) window.clearInterval(analysisPollRef.current);
              updateStepStatus('analyze', 'completed');
              updateStepStatus('save', 'completed');
              setProgressPercentage(100);
              setTimeout(() => {
                setIsAnalyzing(false);
                setProcessingStep('');
                setProgressPercentage(0);
                setCurrentPageInfo(null);
                finishAnalysis(status.analysisData!, userData, reportId, status.identityReview);
              }, 500);
            } else if (status.status === 'failed') {
              if (analysisPollRef.current) window.clearInterval(analysisPollRef.current);
              updateStepStatus('analyze', 'error');
              setIsAnalyzing(false);
              setProcessingStep('');
              setProgressPercentage(0);
              alert(status.message || 'We could not finish analysing that report. Please try again.');
            }
            // "queued" / "processing" — keep waiting silently.
          }, 4000);
          return;
        }
        updateStepStatus('analyze', 'error');
        throw new Error(errorData.error || 'Failed to analyze report');
      }

      const results: AnalysisResults & { reportId?: string } = await response.json();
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
        userData,
        results.reportId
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
        finishAnalysis(results, userData, saveResult.reportId, saveResult.identityReview);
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
    <div className="min-h-screen relative flex flex-col font-body text-clinical-ink">
      <PhotoSlideshow />

      {passwordResetBanner && (
        <div
          data-testid="banner-password-reset-success"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-medium text-clinical-normal-deep bg-clinical-normal/20 border border-clinical-normal/30 shadow-lg backdrop-blur-xl animate-fade-in"
        >
          <svg className="w-4 h-4 text-clinical-normal-deep flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
          Password reset successfully. You can now sign in with your new password.
        </div>
      )}

      <div className="absolute top-4 right-4 z-20">
        <button
          data-testid="button-sign-in"
          onClick={() => { if (isReturningUser) { openSignInModal(); } }}
          disabled={!isReturningUser}
          title={!isReturningUser ? 'Complete your first report analysis to sign in' : undefined}
          className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm transition-all duration-200 bg-clinical-surface/90 border border-clinical-border shadow-sm ${isReturningUser ? 'text-clinical-muted hover:text-clinical-ink hover:bg-clinical-surface cursor-pointer' : 'text-clinical-slate cursor-not-allowed opacity-50'}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          Sign In
        </button>
      </div>

      {showSignIn && (
        <div
          ref={signInDialogRef}
          className="fixed inset-0 bg-brand-navy/70 backdrop-blur-md z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="landing-signin-title"
        >
          <div className="rounded-2xl shadow-2xl w-full max-w-sm p-8 bg-brand-navy/95 border border-clinical-surface/10">
            {/* Modal header */}
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-display font-bold text-clinical-surface" id="landing-signin-title">
                {signInView === 'signin' ? 'Welcome back' : signInView === 'forgot' ? 'Forgot password?' : 'Check your email'}
              </h2>
              <button
                type="button"
                data-testid="button-close-sign-in"
                onClick={() => setShowSignIn(false)}
                aria-label="Close sign in"
                className="text-clinical-slate hover:text-clinical-border-strong transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Sign In view */}
            {signInView === 'signin' && (
              <>
                <p className="text-sm text-clinical-border-strong mb-6">Enter your email and password to access your previous report.</p>
                <form onSubmit={handleSignInSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-clinical-border mb-1">Email address</label>
                    <input
                      data-testid="input-sign-in-email"
                      type="email"
                      value={signInEmail}
                      onChange={(e) => setSignInEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-4 py-3 rounded-xl text-sm text-clinical-surface placeholder-clinical-slate bg-clinical-surface/5 border border-clinical-surface/10 focus:outline-none focus:ring-2 focus:ring-clinical-primary/40"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-clinical-border mb-1">Password</label>
                    <div className="relative">
                      <input
                        data-testid="input-sign-in-password"
                        type={showSignInPassword ? 'text' : 'password'}
                        value={signInPassword}
                        onChange={(e) => setSignInPassword(e.target.value)}
                        placeholder="Your password"
                        className="w-full px-4 py-3 pr-11 rounded-xl text-sm text-clinical-surface placeholder-clinical-slate bg-clinical-surface/5 border border-clinical-surface/10 focus:outline-none focus:ring-2 focus:ring-clinical-primary/40"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignInPassword(!showSignInPassword)}
                        aria-label={showSignInPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showSignInPassword}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-clinical-slate hover:text-clinical-border-strong"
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
                        className="text-xs text-clinical-primary hover:text-clinical-border-strong transition-colors"
                      >
                        Forgot password?
                      </button>
                    </div>
                  </div>
                  {signInError && (
                    <p data-testid="text-sign-in-error" className="text-sm text-clinical-urgent">{signInError}</p>
                  )}
                  <button
                    data-testid="button-sign-in-submit"
                    type="submit"
                    disabled={signInLoading}
                    className="w-full py-3 bg-clinical-primary hover:bg-clinical-primary-deep text-clinical-surface rounded-xl text-sm font-semibold disabled:opacity-60 transition-all hover:scale-[1.02] shadow-lg"
                  >
                    {signInLoading ? 'Verifying…' : 'Sign In'}
                  </button>
                </form>
              </>
            )}

            {/* Forgot password view */}
            {signInView === 'forgot' && (
              <>
                <p className="text-sm text-clinical-border-strong mb-6">Enter your email and we'll send you a reset link if an account exists.</p>
                <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-clinical-border mb-1">Email address</label>
                    <input
                      data-testid="input-forgot-email"
                      type="email"
                      value={forgotEmail}
                      onChange={(e) => { setForgotEmail(e.target.value); setForgotError(''); }}
                      placeholder="you@example.com"
                      className="w-full px-4 py-3 rounded-xl text-sm text-clinical-surface placeholder-clinical-slate bg-clinical-surface/5 border border-clinical-surface/10 focus:outline-none focus:ring-2 focus:ring-clinical-primary/40"
                      required
                      autoFocus
                    />
                    {forgotError && <p className="mt-1 text-xs text-clinical-urgent">{forgotError}</p>}
                  </div>
                  <button
                    data-testid="button-send-reset-link"
                    type="submit"
                    disabled={forgotLoading}
                    className="w-full py-3 bg-clinical-primary hover:bg-clinical-primary-deep text-clinical-surface rounded-xl text-sm font-semibold disabled:opacity-60 transition-all hover:scale-[1.02] shadow-lg"
                  >
                    {forgotLoading ? 'Sending…' : 'Send Reset Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignInView('signin')}
                    className="w-full py-2 text-sm text-clinical-border-strong hover:text-clinical-surface transition-colors"
                  >
                    ← Back to sign in
                  </button>
                </form>
              </>
            )}

            {/* Forgot password sent view */}
            {signInView === 'forgotSent' && (
              <div className="text-center py-2">
                <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4 bg-clinical-normal/15">
                  <svg className="w-7 h-7 text-clinical-normal" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </div>
                <p className="text-sm text-clinical-border mb-1">If an account with that email exists,</p>
                <p className="text-sm text-clinical-border mb-6">a reset link has been sent. Check your inbox.</p>
                <p className="text-xs text-clinical-slate mb-4">The link expires in 1 hour.</p>
                <button
                  type="button"
                  onClick={() => setSignInView('signin')}
                  className="w-full py-2.5 text-sm rounded-xl text-clinical-border hover:text-clinical-surface bg-clinical-surface/5 border border-clinical-surface/10 transition-colors"
                >
                  Back to sign in
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── HERO ── */}
      <div className="relative w-full min-h-screen flex">

        {/* Left: frosted white panel */}
        <div
          className="hero-left-panel relative z-10 w-full lg:w-[52%] min-h-screen flex flex-col justify-center px-8 md:px-14 py-28"
        >
          {/* Logo + badge */}
          <div className="flex items-center gap-3 mb-5">
            <img
              src="/KB_ai_health_logo_with_plus-removebg-preview.png"
              alt="Kritrima Buddhimattā Logo"
              className="w-10 h-10 object-contain"
            />
            <span className="whitespace-nowrap text-xs font-mono font-semibold tracking-widest uppercase text-clinical-primary-deep border border-clinical-primary/30 rounded-full px-3 py-1 bg-clinical-primary/10">
              AI-Powered Health Analysis
            </span>
          </div>

          <h1 className="text-5xl md:text-6xl lg:text-7xl font-display font-bold mb-3 leading-tight">
            <span className="brand-gradient-text">Kritrima</span>{' '}
            <span className="text-clinical-ink">Buddhimattā</span>
          </h1>

          <p className="text-xl md:text-2xl font-light text-clinical-muted mb-4">
            <span className="font-semibold brand-gradient-text">Smarter</span> Medical Report Analysis for Everyone
          </p>

          <p className="text-clinical-muted text-base leading-relaxed mb-8 max-w-lg">
            Upload any blood test, X-ray, or scan report and get instant AI-powered explanations in plain language — including diet charts, risk insights, and Indian language support.
          </p>

          {/* Upload bar */}
          <div className="relative">
            <div className="flex items-center bg-clinical-surface border border-clinical-border rounded-full shadow-md hover:shadow-lg hover:border-clinical-primary/30 transition-all duration-300 p-2">
              <div className="relative flex-1 flex items-center">
                <button
                  onClick={() => setShowDropdown(!showDropdown)}
                  className="flex items-center gap-2 px-4 py-3 hover:bg-clinical-bg rounded-full transition-colors"
                >
                  {selectedType === 'pdf' ? (
                    <FileText className="w-5 h-5 text-clinical-primary" />
                  ) : (
                    <Image className="w-5 h-5 text-clinical-primary" />
                  )}
                  <span className="text-sm text-clinical-muted capitalize">{selectedType}</span>
                  <svg className="w-4 h-4 text-clinical-slate" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {showDropdown && (
                  <div className="absolute top-full left-0 mt-2 bg-clinical-surface border border-clinical-border rounded-xl shadow-xl z-10 py-1 min-w-[150px]">
                    <button onClick={() => { setSelectedType('pdf'); setShowDropdown(false); setFile(null); }} className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-clinical-bg transition-colors">
                      <FileText className="w-4 h-4 text-clinical-primary" />
                      <span className="text-sm text-clinical-muted">PDF</span>
                    </button>
                    <button onClick={() => { setSelectedType('photo'); setShowDropdown(false); setFile(null); }} className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-clinical-bg transition-colors">
                      <Image className="w-4 h-4 text-clinical-primary" />
                      <span className="text-sm text-clinical-muted">Photo</span>
                    </button>
                  </div>
                )}

                <div className="flex-1 px-4">
                  <input type="file" id="file-upload" accept={selectedType === 'pdf' ? '.pdf' : 'image/*'} onChange={handleFileChange} className="hidden" />
                  <label htmlFor="file-upload" className="cursor-pointer text-sm flex items-center gap-2">
                    {file ? <span className="truncate text-clinical-ink">{file.name}</span> : <span className="text-clinical-slate">Upload your medical report...</span>}
                  </label>
                </div>

                <label htmlFor="file-upload" className="flex items-center gap-2 px-4 py-2 bg-clinical-bg hover:bg-clinical-border border border-clinical-border rounded-full cursor-pointer transition-colors">
                  <Upload className="w-4 h-4 text-clinical-muted" />
                  <span className="text-sm text-clinical-muted">Upload</span>
                </label>
              </div>

              <button
                onClick={() => file && setWizardStep('preview')}
                disabled={!file || isAnalyzing}
                className="ml-2 px-6 py-3 bg-clinical-primary hover:bg-clinical-primary-deep disabled:bg-clinical-border-strong disabled:cursor-not-allowed text-clinical-surface rounded-full transition-all font-semibold shadow-md"
              >
                Continue
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-nowrap overflow-x-auto items-center gap-4 pb-1 scrollbar-none">
            {['Blood Test', 'X-Ray', 'Ultrasound', 'MRI / CT'].map(t => (
              <span key={t} className="whitespace-nowrap text-xs text-clinical-muted flex items-center gap-1 flex-shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-clinical-primary inline-block" />{t}
              </span>
            ))}
          </div>

          {/* Trust badges */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 text-xs text-clinical-muted border border-clinical-border rounded-full px-3 py-1.5 bg-clinical-bg">
              <Lock className="w-3 h-3 text-clinical-normal-deep" /> HTTPS Encrypted
            </span>
            <span className="flex items-center gap-1.5 text-xs text-clinical-muted border border-clinical-border rounded-full px-3 py-1.5 bg-clinical-bg">
              <ShieldCheck className="w-3 h-3 text-clinical-primary" /> DPDP Act 2023
            </span>
            <span className="flex items-center gap-1.5 text-xs text-clinical-muted border border-clinical-border rounded-full px-3 py-1.5 bg-clinical-bg">
              <Award className="w-3 h-3 text-clinical-monitor-deep" /> NDHM/ABDM Aligned
            </span>
          </div>
        </div>

        {/* Right: transparent — photo shows through; ripple accent in corner */}
        <div className="hidden lg:block flex-1 relative overflow-hidden">
          {/* Square derivatives of the original 3840×2160 pattern, which was
              8 MB for a 384px box. 768w covers 2× displays. */}
          <picture>
            <source type="image/webp" srcSet="/bg-pattern-384.webp 384w, /bg-pattern-768.webp 768w" sizes="384px" />
            <img
              src="/bg-pattern-384.png"
              alt=""
              width={384}
              height={384}
              loading="lazy"
              decoding="async"
              className="absolute top-0 right-0 w-96 h-96 object-cover pointer-events-none select-none"
              style={{ opacity: 0.18, mixBlendMode: 'multiply' }}
            />
          </picture>
        </div>

        {/* Scroll indicator */}
        <div className="absolute bottom-8 left-1/4 -translate-x-1/2 flex flex-col items-center gap-1 animate-bounce text-clinical-muted">
          <span className="text-xs font-mono tracking-widest uppercase">Scroll to explore</span>
          <ChevronDown className="w-5 h-5" />
        </div>
      </div>

      {/* ── BELOW-FOLD WRAPPER (light background) ── */}
      <div className="relative z-10 bg-clinical-surface">

      {/* ── HOW IT HELPS ── */}
      <div className="w-full max-w-6xl mx-auto px-6 py-20">
        <div className="text-center mb-14">
          <span className="inline-block px-4 py-1.5 rounded-full text-xs font-mono font-semibold tracking-widest uppercase mb-4 border border-clinical-primary/30 text-clinical-primary-deep bg-clinical-primary/10">Why Kritrima Buddhimattā</span>
          <h2 className="text-3xl md:text-4xl font-display font-bold text-clinical-ink mb-4">Your medical report, <span className="brand-gradient-text">explained simply</span></h2>
          <p className="text-clinical-muted max-w-xl mx-auto text-sm leading-relaxed">
            Medical reports are full of complex terms, abbreviations, and numbers. We translate all of that into plain language so you can understand what's happening in your body.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { icon: Brain, iconBg: 'bg-clinical-primary/10', iconColor: 'text-clinical-primary', title: 'AI-Powered Understanding', desc: 'GPT-4o reads your report exactly as a doctor would — identifying every parameter, comparing it to normal ranges, and explaining what deviations mean for your health.' },
            { icon: ShieldCheck, iconBg: 'bg-clinical-normal/10', iconColor: 'text-clinical-normal-deep', title: 'Privacy First', desc: 'Your report is analyzed and immediately discarded from our AI pipeline. Only your results are saved — securely encrypted — and only you can access them.' },
            { icon: Languages, iconBg: 'bg-brand-violet/10', iconColor: 'text-brand-violet', title: 'Indian Language Support', desc: 'Receive your full report analysis in Hindi, Bengali, Tamil, Telugu, Gujarati, Marathi, Kannada, and more — so your family can understand too.' }
          ].map(({ icon: Icon, iconBg, iconColor, title, desc }) => (
            <div key={title} className="rounded-2xl p-6 bg-clinical-surface border border-clinical-border shadow-sm hover:-translate-y-0.5 transition-all duration-200">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${iconBg}`}>
                <Icon className={`w-6 h-6 ${iconColor}`} />
              </div>
              <h3 className="font-display font-bold text-clinical-ink mb-2">{title}</h3>
              <p className="text-sm text-clinical-muted leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── HOW IT WORKS ── */}
      <div className="w-full py-20 bg-clinical-bg border-t border-b border-clinical-border">
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-14">
            <span className="inline-block px-4 py-1.5 rounded-full text-xs font-mono font-semibold tracking-widest uppercase mb-4 border border-clinical-primary/30 text-clinical-primary-deep bg-clinical-primary/10">Simple Process</span>
            <h2 className="text-3xl md:text-4xl font-display font-bold text-clinical-ink mb-4">How it <span className="brand-gradient-text">works</span></h2>
            <p className="text-clinical-muted max-w-xl mx-auto text-sm">From upload to full analysis in under 60 seconds</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 relative">
            <div className="hidden md:block absolute top-8 left-[12.5%] right-[12.5%] h-px brand-gradient opacity-50" />
            {[
              { step: '01', icon: Upload, iconBg: 'bg-clinical-primary/10', iconColor: 'text-clinical-primary', stepColor: 'text-clinical-primary-deep', title: 'Upload Report', desc: 'Upload your PDF lab report or a photo of a physical report. We support blood tests, X-rays, ultrasounds, and more.' },
              { step: '02', icon: ScanLine, iconBg: 'bg-clinical-primary/10', iconColor: 'text-clinical-primary', stepColor: 'text-clinical-primary-deep', title: 'Text Extraction', desc: 'Our OCR engine reads every value from your report — even handwritten notes and scanned documents.' },
              { step: '03', icon: Brain, iconBg: 'bg-brand-violet/10', iconColor: 'text-brand-violet', stepColor: 'text-brand-violet', title: 'AI Analysis', desc: 'GPT-4o compares each parameter against medical reference ranges and generates plain-language explanations.' },
              { step: '04', icon: HeartPulse, iconBg: 'bg-brand-violet/10', iconColor: 'text-brand-violet', stepColor: 'text-brand-violet', title: 'View Results', desc: 'See color-coded findings, diet recommendations, risk indicators, and reference range bars — all in your language.' }
            ].map(({ step, icon: Icon, iconBg, iconColor, stepColor, title, desc }) => (
              <div key={step} className="relative flex flex-col items-center text-center">
                <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 relative z-10 shadow-sm border border-clinical-border ${iconBg}`}>
                  <Icon className={`w-7 h-7 ${iconColor}`} />
                </div>
                <span className={`text-xs font-bold ${stepColor} mb-1`}>{step}</span>
                <h3 className="font-display font-bold text-clinical-ink mb-2 text-sm">{title}</h3>
                <p className="text-xs text-clinical-muted leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── SCREENSHOT COLLAGE ── */}
      <div className="w-full py-20 overflow-hidden bg-clinical-surface border-t border-clinical-border">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-12">
            <span className="inline-block px-4 py-1.5 rounded-full text-xs font-mono font-semibold tracking-widest uppercase mb-4 border border-clinical-primary/30 text-clinical-primary-deep bg-clinical-primary/10">See it in Action</span>
            <h2 className="text-3xl md:text-4xl font-display font-bold text-clinical-ink mb-3">View a <span className="brand-gradient-text">real example</span></h2>
            <p className="text-clinical-muted text-sm max-w-lg mx-auto">From uploading your report to getting a full health breakdown — here's what Kritrima Buddhimattā delivers.</p>
          </div>

          {/* Feature Spotlight rows */}
          <div className="space-y-16">

            {/* Row 1: Dashboard (image left) + Visual Analysis (image right) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              {/* Health Dashboard */}
              <div className="rounded-2xl overflow-hidden relative group flex flex-col border border-clinical-primary/30 shadow-2xl">
                <div className="px-4 pt-4 pb-2 flex items-center gap-2 bg-clinical-primary/10">
                  <div className="w-2 h-2 rounded-full bg-clinical-primary" />
                  <span className="text-xs font-mono font-semibold text-clinical-primary-deep uppercase tracking-wider">Health Dashboard</span>
                </div>
                <div className="relative overflow-hidden flex-1" style={{ height: '340px' }}>
                  <img
                    src="/ss_dashboard.png"
                    alt="Health Dashboard with Parameter Trends"
                    className="w-full object-cover object-top group-hover:scale-110 group-hover:object-[center_30%] transition-all duration-700 ease-in-out"
                    style={{ height: '100%' }}
                  />
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none bg-gradient-to-b from-transparent via-transparent to-brand-navy/70" />
                </div>
                <div className="p-4 bg-clinical-bg">
                  <p className="text-sm text-clinical-muted font-medium mb-1">📈 Parameter Trends over time</p>
                  <p className="text-xs text-clinical-muted">Circular progress rings, category scores, and multi-report trend charts with normal range bands.</p>
                </div>
              </div>

              {/* Visual Analysis */}
              <div className="rounded-2xl overflow-hidden relative group flex flex-col border border-clinical-monitor/30 shadow-2xl">
                <div className="px-4 pt-4 pb-2 flex items-center gap-2 bg-clinical-monitor/10">
                  <div className="w-2 h-2 rounded-full bg-clinical-monitor" />
                  <span className="text-xs font-mono font-semibold text-clinical-monitor-deep uppercase tracking-wider">Visual Analysis</span>
                </div>
                <div className="relative overflow-hidden flex-1" style={{ height: '340px' }}>
                  <img
                    src="/ss_visual.png"
                    alt="Visual Reference Range Analysis"
                    className="w-full object-cover object-top group-hover:scale-110 group-hover:object-[center_20%] transition-all duration-700 ease-in-out"
                    style={{ height: '100%' }}
                  />
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none bg-gradient-to-b from-transparent via-transparent to-brand-navy/70" />
                </div>
                <div className="p-4 bg-clinical-bg">
                  <p className="text-sm text-clinical-muted font-medium mb-1">📊 Reference range bar charts</p>
                  <p className="text-xs text-clinical-muted">Instant visual bars showing your value vs lower/upper limits with colour-coded status — green for healthy, red for concern.</p>
                </div>
              </div>
            </div>

            {/* Row 2: What is (image left) + Diet Chart (image right) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              {/* What is modal */}
              <div className="rounded-2xl overflow-hidden relative group flex flex-col border border-brand-violet/30 shadow-2xl">
                <div className="px-4 pt-4 pb-2 flex items-center gap-2 bg-brand-violet/10">
                  <div className="w-2 h-2 rounded-full bg-brand-violet" />
                  <span className="text-xs font-mono font-semibold text-brand-violet uppercase tracking-wider">Interactive Body Diagram</span>
                </div>
                <div className="relative overflow-hidden flex-1" style={{ height: '400px' }}>
                  <img
                    src="/ss_galactose.png"
                    alt="What is Total Galactose modal with body diagram"
                    className="w-full object-cover object-top group-hover:scale-110 group-hover:object-center transition-all duration-700 ease-in-out"
                    style={{ height: '100%' }}
                  />
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none bg-gradient-to-b from-transparent via-transparent to-brand-navy/70" />
                </div>
                <div className="p-4 bg-clinical-bg">
                  <p className="text-sm text-clinical-muted font-medium mb-1">🫀 "What is this?" — AI plain-language explainer</p>
                  <p className="text-xs text-clinical-muted">Tap any parameter for a full explanation with a body diagram, what the value means, where it occurs, and what it means for you.</p>
                </div>
              </div>

              {/* Diet Chart */}
              <div className="rounded-2xl overflow-hidden relative group flex flex-col border border-clinical-normal/30 shadow-2xl">
                <div className="px-4 pt-4 pb-2 flex items-center gap-2 bg-clinical-normal/10">
                  <div className="w-2 h-2 rounded-full bg-clinical-normal" />
                  <span className="text-xs font-mono font-semibold text-clinical-normal-deep uppercase tracking-wider">AI-Generated Diet Chart</span>
                </div>
                <div className="relative overflow-hidden flex-1" style={{ height: '400px' }}>
                  <img
                    src="/ss_diet.png"
                    alt="AI-Generated personalised diet chart"
                    className="w-full object-cover object-top group-hover:scale-110 group-hover:object-[center_25%] transition-all duration-700 ease-in-out"
                    style={{ height: '100%' }}
                  />
                  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none bg-gradient-to-b from-transparent via-transparent to-brand-navy/70" />
                </div>
                <div className="p-4 bg-clinical-bg">
                  <p className="text-sm text-clinical-muted font-medium mb-1">🥗 Personalised 7-day meal plan</p>
                  <p className="text-xs text-clinical-muted">A downloadable meal plan tailored to your specific report findings — with daily calorie targets, meal timing, and Indian food options.</p>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* ── FEATURES ── */}
      <div className="w-full max-w-6xl mx-auto px-6 py-20">
        <div className="text-center mb-14">
          <span className="inline-block px-4 py-1.5 rounded-full text-xs font-mono font-semibold tracking-widest uppercase mb-4 border border-clinical-primary/30 text-clinical-primary-deep bg-clinical-primary/10">What You Get</span>
          <h2 className="text-3xl md:text-4xl font-display font-bold text-clinical-ink mb-4">Packed with <span className="brand-gradient-text">powerful features</span></h2>
          <p className="text-clinical-muted max-w-xl mx-auto text-sm">Every analysis comes with a full suite of tools to help you understand and act on your results</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            { icon: Activity, iconBg: 'bg-clinical-primary/10', iconColor: 'text-clinical-primary', title: 'Reference Range Bars', desc: 'Visual bars show exactly where your values fall relative to the healthy range — at a glance.' },
            { icon: BookOpen, iconBg: 'bg-clinical-monitor/10', iconColor: 'text-clinical-monitor-deep', title: 'Plain-Language Explanations', desc: 'Every finding explained in simple terms, including what causes it, what to watch, and what to discuss with your doctor.' },
            { icon: Utensils, iconBg: 'bg-clinical-normal/10', iconColor: 'text-clinical-normal-deep', title: 'Personalised Diet Chart', desc: 'Get a 7-day meal plan specifically tailored to your report findings, with Indian food options and timing.' },
            { icon: Brain, iconBg: 'bg-brand-violet/10', iconColor: 'text-brand-violet', title: 'AI Condition Explainer', desc: '"What is this?" button on every finding opens an interactive body diagram that shows which organ is affected and why.' },
            { icon: Languages, iconBg: 'bg-clinical-primary/10', iconColor: 'text-clinical-primary', title: 'Full Translation', desc: 'Translate the entire results page — every label, finding, and recommendation — into your preferred Indian language.' },
            { icon: Clock, iconBg: 'bg-brand-violet/10', iconColor: 'text-brand-violet', title: 'Patient History', desc: 'Every report you upload is saved to your secure history. Compare findings over time to track your health progress.' },
          ].map(({ icon: Icon, iconBg, iconColor, title, desc }) => (
            <div key={title} className="rounded-2xl p-5 bg-clinical-surface border border-clinical-border shadow-sm hover:-translate-y-1 transition-all duration-200 cursor-default">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-3 ${iconBg}`}>
                <Icon className={`w-5 h-5 ${iconColor}`} />
              </div>
              <h3 className="font-display font-bold text-clinical-ink text-sm mb-1.5">{title}</h3>
              <p className="text-xs text-clinical-muted leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── SUPPORTED REPORT TYPES ── */}
      <div className="w-full py-16 bg-clinical-bg border-t border-b border-clinical-border">
        <div className="max-w-4xl mx-auto px-6 text-center">
          <span className="inline-block px-4 py-1.5 rounded-full text-xs font-mono font-semibold tracking-widest uppercase mb-4 border border-brand-violet/30 text-brand-violet bg-brand-violet/10">Supported Reports</span>
          <h2 className="text-3xl font-display font-bold text-clinical-ink mb-3">Works with <span className="brand-gradient-text">all major report types</span></h2>
          <p className="text-clinical-muted text-sm mb-10">Upload any standard medical report — we'll figure out what type it is automatically</p>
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
              <div key={label} className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-clinical-surface border border-brand-violet/20 hover:scale-105 transition-all cursor-default shadow-sm">
                <Icon className="w-4 h-4 text-brand-violet flex-shrink-0" />
                <span className="text-sm text-clinical-muted font-medium">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── COMPLIANCE ── */}
      <div className="w-full py-16 bg-clinical-surface">
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-10">
            <span className="inline-block px-4 py-1.5 rounded-full text-xs font-mono font-semibold tracking-widest uppercase mb-4 border border-clinical-normal/30 text-clinical-normal-deep bg-clinical-normal/10">Compliance &amp; Security</span>
            <h2 className="text-3xl font-display font-bold text-clinical-ink mb-3">Built with <span className="brand-gradient-text">trust &amp; compliance</span></h2>
            <p className="text-clinical-muted text-sm max-w-lg mx-auto">Your health data is handled with the highest standards of privacy, security, and regulatory compliance.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: ShieldCheck,
                iconBg: 'bg-clinical-normal/10',
                iconColor: 'text-clinical-normal-deep',
                badgeBg: 'bg-clinical-normal/10',
                badgeBorder: 'border-clinical-normal/20',
                badge: 'Legal',
                badgeColor: 'text-clinical-normal-deep',
                title: 'Digital Personal Data Protection Act, 2023',
                desc: 'Fully compliant with India\'s DPDP Act, 2023. We collect only the minimum data required, process it with explicit consent, and respect all your data rights — including access, correction, and deletion.'
              },
              {
                icon: Lock,
                iconBg: 'bg-clinical-primary/10',
                iconColor: 'text-clinical-primary',
                badgeBg: 'bg-clinical-primary/10',
                badgeBorder: 'border-clinical-primary/20',
                badge: 'Security',
                badgeColor: 'text-clinical-primary-deep',
                title: 'Data Encrypted via HTTPS / TLS',
                desc: 'All data transmitted between your device and our servers is protected by industry-standard TLS encryption. Your medical reports are stored with AES-256 encryption at rest.'
              },
              {
                icon: Award,
                iconBg: 'bg-clinical-monitor/10',
                iconColor: 'text-clinical-monitor-deep',
                badgeBg: 'bg-clinical-monitor/10',
                badgeBorder: 'border-clinical-monitor/20',
                badge: 'Healthcare',
                badgeColor: 'text-clinical-monitor-deep',
                title: 'National Health Authority — NDHM / ABDM',
                desc: 'Aligned with the National Digital Health Mission (NDHM) and Ayushman Bharat Digital Mission (ABDM) guidelines for digital health data management and patient privacy in India.'
              }
            ].map(({ icon: Icon, iconBg, iconColor, badgeBg, badgeBorder, badge, badgeColor, title, desc }) => (
              <div key={title} className="rounded-2xl p-6 bg-clinical-surface border border-clinical-border shadow-sm hover:-translate-y-1 transition-all duration-200">
                <div className="flex items-start justify-between mb-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${iconBg}`}>
                    <Icon className={`w-6 h-6 ${iconColor}`} />
                  </div>
                  <span className={`text-xs font-mono font-semibold ${badgeColor} ${badgeBg} ${badgeBorder} border rounded-full px-2 py-0.5`}>{badge}</span>
                </div>
                <h3 className="font-display font-bold text-clinical-ink text-sm mb-2 leading-snug">{title}</h3>
                <p className="text-xs text-clinical-muted leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── CTA STRIP ── */}
      <div className="w-full py-20 overflow-hidden border-t border-clinical-border bg-clinical-bg">
        <div className="relative max-w-3xl mx-auto px-6 text-center">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-6 brand-gradient">
            <HeartPulse className="w-7 h-7 text-clinical-surface" />
          </div>
          <h2 className="text-2xl md:text-3xl font-display font-bold text-clinical-ink mb-3">Ready to understand your health?</h2>
          <p className="text-clinical-muted text-sm mb-8">Upload any medical report and get your full AI-powered analysis — free, private, and in your language.</p>
          <button
            onClick={() => document.getElementById('file-upload')?.click()}
            className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full font-semibold text-sm bg-clinical-primary hover:bg-clinical-primary-deep text-clinical-surface shadow-lg transition-all hover:scale-105"
          >
            <Upload className="w-4 h-4" />
            Upload Your Report Now
          </button>
        </div>
      </div>

      </div>{/* end below-fold wrapper */}

      {isAnalyzing && (
        // A blocking overlay with no controls of its own: it still takes focus
        // and inerts the page behind it, so keyboard and screen-reader users
        // are not left tabbing through obscured background content.
        <div
          ref={analyzingDialogRef}
          className="fixed inset-0 bg-brand-navy/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          role="dialog"
          aria-modal="true"
          aria-busy="true"
          aria-labelledby="processing-report-title"
          aria-describedby="processing-report-status"
          tabIndex={-1}
        >
          <div className="bg-clinical-surface/95 backdrop-blur-xl rounded-2xl shadow-2xl max-w-2xl w-full p-8 transform transition-all border border-clinical-border/50">
            <div className="text-center mb-6">
              <h2 className="text-2xl font-display font-bold text-clinical-ink mb-2" id="processing-report-title">
                Processing Your Report
              </h2>
              <p className="text-clinical-muted text-sm">
                Please wait while we analyze your medical document
              </p>
            </div>

            <div className="mb-6">
              <ProgressBar percentage={progressPercentage} color="blue" />
            </div>

            <div className="flex items-center justify-between mb-6 text-sm text-clinical-muted bg-clinical-bg rounded-lg p-3">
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

            <div className="bg-clinical-bg rounded-lg p-4">
              <StepIndicator steps={steps} compact />
            </div>

            <div className="mt-6 text-center">
              <p
                className="text-sm text-clinical-muted italic"
                id="processing-report-status"
                role="status"
                aria-live="polite"
              >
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
        <div
          ref={duplicateDialogRef}
          className="fixed inset-0 bg-brand-navy/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="duplicate-report-title"
        >
          <div className="bg-clinical-surface rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-clinical-monitor/10 border-b border-clinical-monitor/20 p-5 flex items-start gap-3">
              <div className="w-10 h-10 bg-clinical-monitor/20 rounded-full flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-clinical-monitor-deep" />
              </div>
              <div>
                <h3 className="text-lg font-display font-bold text-clinical-ink" id="duplicate-report-title">Report Already Exists</h3>
                <p className="text-sm text-clinical-muted mt-0.5">We found a previous upload with the same name</p>
              </div>
              <button
                type="button"
                onClick={() => { setDuplicateReport(null); setWizardStep('terms'); }}
                aria-label="Close duplicate report notice"
                className="ml-auto p-1 text-clinical-slate hover:text-clinical-muted rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <div className="bg-clinical-bg rounded-lg p-3 mb-4 flex items-center gap-2">
                <FileText className="w-4 h-4 text-clinical-slate flex-shrink-0" />
                <span className="text-sm text-clinical-muted font-medium truncate">{duplicateReport.file_name}</span>
              </div>
              <p className="text-sm text-clinical-muted mb-5">
                This report has already been analysed and saved to your history. Re-uploading the same report will produce the same results.
                <strong className="text-clinical-monitor-deep"> Your existing analysis is stored in your Patient History.</strong>
              </p>
              <div className="space-y-2">
                <button
                  data-testid="button-view-existing"
                  onClick={() => {
                    setDuplicateReport(null);
                    setWizardStep(null);
                    onAnalysisComplete(duplicateReport.analysis_data, userData);
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-clinical-primary hover:bg-clinical-primary-deep text-clinical-surface rounded-lg transition-colors font-medium text-sm"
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
                  className="w-full px-4 py-2.5 text-clinical-muted hover:text-clinical-ink hover:bg-clinical-bg rounded-lg transition-colors font-medium text-sm"
                >
                  Re-analyze Anyway
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {pendingIdentityReview && pendingCompletion && (
        <IdentityMismatchDialog
          review={pendingIdentityReview}
          onResolved={() => {
            const completion = pendingCompletion;
            setPendingIdentityReview(null);
            setPendingCompletion(null);
            if (completion) onAnalysisComplete(completion.results, completion.user);
          }}
          onDismiss={() => {
            const completion = pendingCompletion;
            setPendingIdentityReview(null);
            setPendingCompletion(null);
            if (completion) onAnalysisComplete(completion.results, completion.user);
          }}
        />
      )}
      <Footer />
    </div>
  );
}
