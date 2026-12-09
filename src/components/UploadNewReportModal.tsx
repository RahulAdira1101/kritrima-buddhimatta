import { useState, useRef, useEffect } from 'react';
import { sensitiveSessionStorage as localStorage } from '../privacy/storage';
import { privacyFetch as fetch } from '../privacy/client';
import { createPortal } from 'react-dom';
import { X, Upload, FileText, Image, CheckCircle, Loader2, AlertTriangle, Coins } from 'lucide-react';
import { extractTextFromPdf, convertAllPdfPagesToImages } from '../services/pdfExtractor';
import { extractTextFromImage } from '../services/ocrExtractor';
import { uploadFileToStorage } from '../services/storageService';
import { saveHealthReport, queuePendingReport, getReportAnalysisStatus, type IdentityReview, type InsufficientCredits } from '../services/reportService';
import { AnalysisResults } from './LandingPage';
import { ProcessingStep } from './StepIndicator';
import IdentityMismatchDialog, { type PendingIdentityReview } from './IdentityMismatchDialog';
import { getProfiles } from '../services/profileService';
import BuyCreditsModal from './credits/BuyCreditsModal';

const LANGUAGES = [
  'English', 'Hindi', 'Bengali', 'Telugu', 'Marathi',
  'Tamil', 'Gujarati', 'Kannada', 'Malayalam', 'Punjabi', 'Odia', 'Urdu', 'Assamese'
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  user: { firstName: string; lastName: string; email: string };
  onComplete: (results: AnalysisResults) => void;
}

const STEP_LABELS: Record<string, string> = {
  upload: 'Uploading File',
  extract: 'Extracting Text',
  analyze: 'AI Analysis',
  save: 'Saving Report',
};

export default function UploadNewReportModal({ isOpen, onClose, user, onComplete }: Props) {
  const [selectedType, setSelectedType] = useState<'pdf' | 'photo'>('pdf');
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState<string>(() => localStorage.getItem('kb_user_language') || 'English');
  const [showTypeDropdown, setShowTypeDropdown] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [processingStep, setProcessingStep] = useState('');
  const [steps, setSteps] = useState<ProcessingStep[]>([]);
  const [error, setError] = useState('');
  const [pendingIdentityReview, setPendingIdentityReview] = useState<PendingIdentityReview | null>(null);
  const [pendingResults, setPendingResults] = useState<AnalysisResults | null>(null);
  const [creditPrompt, setCreditPrompt] = useState<InsufficientCredits | null>(null);
  const [showBuyCredits, setShowBuyCredits] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const analysisPollRef = useRef<number | null>(null);
  // The extracted text/analysis is already paid for by the time a save is
  // blocked on credits — retrying must resume from the save step, not force
  // the patient to re-select the file and redo extraction/analysis.
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => () => { if (analysisPollRef.current) window.clearInterval(analysisPollRef.current); }, []);

  const updateStep = (id: string, status: ProcessingStep['status'], subLabel?: string) => {
    setSteps(prev => prev.map(s => s.id === id ? { ...s, status, subLabel } : s));
  };

  const initSteps = () => setSteps([
    { id: 'upload', label: STEP_LABELS.upload, status: 'pending' },
    { id: 'extract', label: STEP_LABELS.extract, status: 'pending' },
    { id: 'analyze', label: STEP_LABELS.analyze, status: 'pending' },
    { id: 'save', label: STEP_LABELS.save, status: 'pending' },
  ]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setError('');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files[0];
    if (dropped) { setFile(dropped); setError(''); }
  };

  // Resumes the queue-pending save (used when /api/analyze was transient)
  // after the patient adds credits. Takes the exact same payload as the
  // original attempt so nothing needs to be re-uploaded or re-extracted.
  const attemptQueuePending = async (payload: {
    fileName: string;
    fileType: 'pdf' | 'photo';
    fileUrl: string;
    extractedText: string;
    isImageBased: boolean;
    userData: { firstName: string; lastName: string; email: string; language: string; password: string };
    reportId?: string;
  }) => {
    updateStep('analyze', 'processing', "Queued — we'll finish this automatically");
    setProcessingStep("We're preparing your explanation — this can take a few minutes during high demand.");
    setProgress(80);
    const queued = await queuePendingReport(payload);
    if (queued.insufficientCredits) {
      setCreditPrompt(queued.insufficientCredits);
      retryActionRef.current = () => attemptQueuePending(payload);
      setIsAnalyzing(false);
      return;
    }
    if (!queued.success || !queued.reportId) {
      updateStep('analyze', 'error');
      throw new Error(queued.error || 'Your report could not be saved.');
    }
    updateStep('save', 'processing', 'Waiting for your explanation');
    const pendingReportId = queued.reportId;
    analysisPollRef.current = window.setInterval(async () => {
      const status = await getReportAnalysisStatus(pendingReportId);
      if (!status) return;
      if (status.status === 'complete' && status.analysisData) {
        if (analysisPollRef.current) window.clearInterval(analysisPollRef.current);
        updateStep('analyze', 'completed');
        updateStep('save', 'completed');
        setProgress(100);
        setTimeout(() => {
          setIsAnalyzing(false);
          setProcessingStep('');
          setProgress(0);
          setFile(null);
          setSteps([]);
          onComplete(status.analysisData!);
        }, 600);
      } else if (status.status === 'failed') {
        if (analysisPollRef.current) window.clearInterval(analysisPollRef.current);
        updateStep('analyze', 'error');
        setIsAnalyzing(false);
        setProcessingStep('');
        setProgress(0);
        setError(status.message || 'We could not finish analysing that report. Please try again.');
      }
      // "queued" / "processing" — keep waiting silently.
    }, 4000);
  };

  // Calls /api/analyze — the primary credit-charging point for an already
  // signed-in user re-uploading a report (POST /reports merely persists a
  // result this endpoint already produced/charged for). Resumable after a
  // credit purchase without redoing extraction/OCR.
  const attemptAnalyze = async (payload: {
    extractedText: string;
    fileType: 'pdf' | 'photo';
    isImageBased: boolean;
    fileName: string;
    fileUrl: string;
  }) => {
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ extractedText: payload.extractedText, fileType: payload.fileType, isImageBased: payload.isImageBased, preferredLanguage: language }),
    });
    setProgress(75);
    if (!response.ok) {
      const err = await response.json();
      if (response.status === 402 && err.actionType === 'extra_report') {
        setCreditPrompt({ required: err.required, balance: err.balance });
        retryActionRef.current = () => attemptAnalyze(payload);
        setIsAnalyzing(false);
        return;
      }
      if (err.transient) {
        // AI is temporarily out of capacity, not the report/request being
        // invalid — this authenticated user's session already exists, so
        // just queue analysis in the background rather than losing the
        // extra_report credit already charged for this reportId.
        await attemptQueuePending({
          fileName: payload.fileName,
          fileType: payload.fileType,
          fileUrl: payload.fileUrl,
          extractedText: payload.extractedText,
          isImageBased: payload.isImageBased,
          userData: { firstName: user.firstName, lastName: user.lastName, email: user.email, language, password: '' },
          reportId: err.reportId,
        });
        return;
      }
      throw new Error(err.error || 'Failed to analyse report');
    }
    const results: AnalysisResults & { reportId?: string } = await response.json();
    if (!results.findings || results.findings.length === 0) throw new Error('No medical parameters found. Please upload a valid medical report.');
    updateStep('analyze', 'completed');
    setProgress(85);

    const userData = {
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      language,
      password: '',
    };
    localStorage.setItem('kb_user_language', language);
    await attemptSaveReport({ fileName: payload.fileName, fileType: payload.fileType, fileUrl: payload.fileUrl, results, userData });
  };

  // Resumes the final save (used on ordinary, non-transient success) after
  // the patient adds credits, reusing the already-completed analysis.
  const attemptSaveReport = async (payload: {
    fileName: string;
    fileType: string;
    fileUrl: string;
    results: AnalysisResults & { reportId?: string };
    userData: { firstName: string; lastName: string; email: string; language: string; password: string };
  }) => {
    setProcessingStep('Saving report...');
    updateStep('save', 'processing');
    setProgress(90);
    const saveResult = await saveHealthReport(payload.fileName, payload.fileType, payload.fileUrl, payload.results, payload.userData, payload.results.reportId);
    if (saveResult.insufficientCredits) {
      setCreditPrompt(saveResult.insufficientCredits);
      retryActionRef.current = () => attemptSaveReport(payload);
      setIsAnalyzing(false);
      return;
    }
    if (!saveResult.success) {
      updateStep('save', 'error');
      throw new Error(saveResult.error || 'Your report could not be saved.');
    }
    updateStep('save', 'completed');
    setProgress(100);

    // Patient Identity Guard: if the deterministic match couldn't
    // confidently place this report, resolve it before handing control
    // back — the report itself is already saved either way.
    let pendingReview: PendingIdentityReview | null = null;
    if (saveResult.identityReview && saveResult.reportId) {
      const review: IdentityReview = saveResult.identityReview;
      let matchedProfileName: string | undefined;
      let activeProfileId: number | null = null;
      let activeProfileName: string | undefined;
      const profilesData = await getProfiles();
      if (profilesData) {
        activeProfileId = profilesData.activeProfileId;
        activeProfileName = profilesData.profiles.find((p) => p.id === profilesData.activeProfileId)?.displayName;
        if (review.matchedProfileId) {
          matchedProfileName = profilesData.profiles.find((p) => p.id === review.matchedProfileId)?.displayName;
        }
      }
      pendingReview = {
        reportId: saveResult.reportId,
        confidence: review.confidence,
        matchedProfileId: review.matchedProfileId,
        matchedProfileName,
        extractedName: review.extractedName,
        reasons: review.reasons,
        activeProfileId,
        activeProfileName,
      };
    }

    setTimeout(() => {
      setIsAnalyzing(false);
      setProcessingStep('');
      setProgress(0);
      setFile(null);
      setSteps([]);
      if (pendingReview) {
        setPendingResults(payload.results);
        setPendingIdentityReview(pendingReview);
      } else {
        onComplete(payload.results);
      }
    }, 600);
  };

  // Runs after a successful credit purchase — resumes exactly where the
  // save was blocked, without the patient re-selecting the file or the
  // upload/extract/analyze steps re-running.
  const handleCreditsPurchased = async () => {
    setShowBuyCredits(false);
    setCreditPrompt(null);
    const retry = retryActionRef.current;
    retryActionRef.current = null;
    if (!retry) return;
    setError('');
    setIsAnalyzing(true);
    try {
      await retry();
    } catch (err) {
      setIsAnalyzing(false);
      setProcessingStep('');
      setProgress(0);
      setError(err instanceof Error ? err.message : 'Failed to process the document. Please try again.');
    }
  };

  const handleAnalyze = async () => {
    if (!file) { setError('Please select a file first.'); return; }
    setError('');
    setIsAnalyzing(true);
    setProgress(0);
    initSteps();

    try {
      setProcessingStep('Uploading file...');
      updateStep('upload', 'processing');
      setProgress(5);
      const uploadResult = await uploadFileToStorage(file);
      setProgress(15);
      if (!uploadResult.success) throw new Error(uploadResult.error || 'Upload failed');
      updateStep('upload', 'completed');

      setProcessingStep('Extracting text from document...');
      updateStep('extract', 'processing');
      setProgress(20);

      let extractedText = '';
      let isImageBased = false;

      if (selectedType === 'pdf') {
        const pdfResult = await extractTextFromPdf(file);
        setProgress(30);
        if (pdfResult.success && pdfResult.text.length > 50) {
          extractedText = pdfResult.text;
          setProgress(45);
        } else {
          setProcessingStep('Converting PDF pages to images for OCR...');
          updateStep('extract', 'processing', 'Converting to images');
          const imageFiles = await convertAllPdfPagesToImages(file);
          if (imageFiles.length === 0) throw new Error('Could not convert PDF pages to images.');
          const allPagesText: string[] = [];
          for (let i = 0; i < imageFiles.length; i++) {
            setProcessingStep(`OCR on page ${i + 1} of ${imageFiles.length}...`);
            updateStep('extract', 'processing', `Page ${i + 1}/${imageFiles.length}`);
            setProgress(30 + ((i + 1) / imageFiles.length) * 15);
            const ocrResult = await extractTextFromImage(imageFiles[i]);
            if (ocrResult.success && ocrResult.text.trim().length > 0) allPagesText.push(ocrResult.text);
          }
          if (allPagesText.length === 0) throw new Error('OCR could not read any text from the PDF.');
          extractedText = allPagesText.join('\n\n');
          isImageBased = true;
          setProgress(45);
        }
      } else {
        updateStep('extract', 'processing', 'Performing OCR');
        const ocrResult = await extractTextFromImage(file);
        setProgress(45);
        if (ocrResult.success) { extractedText = ocrResult.text; isImageBased = true; }
        else throw new Error(ocrResult.error || 'Failed to extract text from image');
      }

      updateStep('extract', 'completed');
      setProgress(50);

      if (!extractedText || extractedText.trim().length < 20) {
        throw new Error('Could not extract enough text. Please ensure the document is clear and readable.');
      }

      setProcessingStep('Analysing with AI...');
      updateStep('analyze', 'processing', 'Processing medical data');
      setProgress(55);

      await attemptAnalyze({ extractedText, fileType: selectedType, isImageBased, fileName: file.name, fileUrl: uploadResult.fileUrl || '' });

    } catch (err) {
      setIsAnalyzing(false);
      setProcessingStep('');
      setProgress(0);
      setError(err instanceof Error ? err.message : 'Failed to process the document. Please try again.');
    }
  };

  const handleClose = () => {
    if (isAnalyzing) return;
    setFile(null);
    setError('');
    setProgress(0);
    setSteps([]);
    setProcessingStep('');
    onClose();
  };

  if (!isOpen) return null;

  const stepIconMap: Record<ProcessingStep['status'], string> = {
    pending: '○', processing: '◎', completed: '✓', error: '✕',
  };

  return createPortal(
    <div className="clinical-modal clinical-modal-backdrop fixed inset-0 z-[9999] flex items-center justify-center p-4">
      <div className="clinical-modal-panel w-full max-w-lg overflow-hidden">

        {/* Header */}
        <div className="modal-header flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 border border-clinical-ink bg-clinical-monitor flex items-center justify-center">
              <Upload className="w-4 h-4 text-clinical-primary" />
            </div>
            <div>
              <h2 className="modal-title text-base">Upload New Report</h2>
              <p className="modal-kicker">Analysing for {user.firstName} {user.lastName}</p>
            </div>
          </div>
          {!isAnalyzing && (
            <button onClick={handleClose} className="modal-close transition-colors p-1">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="px-6 py-5 space-y-5">

          {!isAnalyzing ? (
            <>
              {/* File type + language row */}
              <div className="flex gap-3">
                {/* Type selector */}
                <div className="relative">
                  <button
                    onClick={() => setShowTypeDropdown(!showTypeDropdown)}
                    className="modal-input flex items-center gap-2 px-4 py-2.5 text-sm transition-colors"
                  >
                    {selectedType === 'pdf' ? <FileText className="w-4 h-4 text-clinical-primary" /> : <Image className="w-4 h-4 text-clinical-primary" />}
                    <span className="capitalize">{selectedType}</span>
                    <svg className="w-3 h-3 text-clinical-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  {showTypeDropdown && (
                    <div className="absolute top-full left-0 mt-1 border border-clinical-ink bg-clinical-surface shadow-xl z-10 py-1 min-w-[130px]">
                      <button onClick={() => { setSelectedType('pdf'); setShowTypeDropdown(false); setFile(null); }} className="w-full flex items-center gap-2 px-4 py-2 hover:bg-clinical-monitor transition-colors text-sm text-clinical-ink">
                        <FileText className="w-4 h-4 text-clinical-primary" /> PDF
                      </button>
                      <button onClick={() => { setSelectedType('photo'); setShowTypeDropdown(false); setFile(null); }} className="w-full flex items-center gap-2 px-4 py-2 hover:bg-clinical-monitor transition-colors text-sm text-clinical-ink">
                        <Image className="w-4 h-4 text-clinical-primary" /> Photo
                      </button>
                    </div>
                  )}
                </div>

                {/* Language */}
                <select
                  value={language}
                  onChange={e => setLanguage(e.target.value)}
                  className="modal-input flex-1 px-3 py-2.5 text-sm outline-none"
                >
                  {LANGUAGES.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>

              {/* Drop zone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                onDrop={handleDrop}
                onDragOver={e => e.preventDefault()}
                className={`modal-card border-dashed flex flex-col items-center justify-center gap-3 cursor-pointer transition-all duration-200 py-10 ${file ? 'bg-[#E7F7F0] border-clinical-normal' : 'bg-clinical-monitor'}`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept={selectedType === 'pdf' ? '.pdf' : 'image/*'}
                  onChange={handleFileChange}
                />
                {file ? (
                  <>
                    <div className="w-12 h-12 border border-clinical-normal bg-white flex items-center justify-center">
                      <CheckCircle className="w-6 h-6 text-clinical-normal-deep" />
                    </div>
                    <div className="text-center">
                      <p className="text-sm font-medium text-clinical-ink truncate max-w-[280px]">{file.name}</p>
                      <p className="text-xs text-clinical-muted mt-0.5">{(file.size / 1024 / 1024).toFixed(2)} MB · Click to change</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-12 h-12 border border-clinical-ink bg-clinical-surface flex items-center justify-center">
                      <Upload className="w-6 h-6 text-clinical-ink" />
                    </div>
                    <div className="text-center">
                      <p className="text-sm text-clinical-ink">Click to upload or drag &amp; drop</p>
                      <p className="text-xs text-clinical-muted mt-0.5">{selectedType === 'pdf' ? 'PDF files supported' : 'JPG, PNG, WEBP supported'}</p>
                    </div>
                  </>
                )}
              </div>

              {/* Supported types */}
              <div className="flex items-center gap-4">
                {['Blood Test', 'X-Ray', 'Ultrasound', 'MRI / CT'].map(t => (
                  <span key={t} className="text-xs text-clinical-muted flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-clinical-normal inline-block" />{t}
                  </span>
                ))}
              </div>

              {creditPrompt ? (
                <div className="modal-info flex items-start gap-3 px-4 py-3">
                  <Coins className="w-4 h-4 mt-0.5 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <p className="text-sm">
                      You're out of free reports. This report needs {creditPrompt.required} credit{creditPrompt.required === 1 ? '' : 's'} —
                      you have {creditPrompt.balance}. Add credits to finish analysing it.
                    </p>
                    <button
                      data-testid="button-add-credits"
                      onClick={() => setShowBuyCredits(true)}
                      className="modal-primary px-4 py-2 text-xs"
                    >
                      Add Credits
                    </button>
                  </div>
                </div>
              ) : error && (
                <div className="modal-danger flex items-start gap-2 px-4 py-3">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <p className="text-sm">{error}</p>
                </div>
              )}

              {/* Analyze button */}
              <button
                data-testid="button-analyze-new-report"
                onClick={handleAnalyze}
                disabled={!file}
                className="modal-primary w-full py-3 text-sm transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {file ? 'Analyse Report' : 'Select a file to continue'}
              </button>
            </>
          ) : (
            /* Analysis in progress */
            <div className="space-y-5 py-2">
              <div className="text-center">
                <Loader2 className="w-10 h-10 text-clinical-normal-deep animate-spin mx-auto mb-3" />
                <p className="text-sm font-medium text-clinical-ink">{processingStep}</p>
              </div>

              {/* Progress bar */}
              <div className="relative h-2 overflow-hidden bg-clinical-bg">
                <div
                  className="absolute inset-y-0 left-0 bg-clinical-normal transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-right text-xs text-clinical-muted">{Math.round(progress)}%</p>

              {/* Step list */}
              <div className="space-y-2">
                {steps.map(step => (
                  <div key={step.id} className="modal-card flex items-center gap-3 px-3 py-2">
                    <span className={`text-sm font-mono ${step.status === 'completed' ? 'text-clinical-normal-deep' : step.status === 'processing' ? 'text-clinical-primary animate-pulse' : step.status === 'error' ? 'text-clinical-urgent-deep' : 'text-clinical-muted'}`}>
                      {stepIconMap[step.status]}
                    </span>
                    <span className={`text-sm flex-1 ${step.status === 'pending' ? 'text-clinical-muted' : 'text-clinical-ink'}`}>{step.label}</span>
                    {step.subLabel && <span className="text-xs text-clinical-muted">{step.subLabel}</span>}
                  </div>
                ))}
              </div>

              <p className="text-center text-xs text-clinical-muted">Please wait — this usually takes 30–60 seconds</p>
            </div>
          )}
        </div>
      </div>
      {showBuyCredits && (
        <BuyCreditsModal
          onClose={() => setShowBuyCredits(false)}
          onPurchased={handleCreditsPurchased}
        />
      )}
      {pendingIdentityReview && pendingResults && (
        <IdentityMismatchDialog
          review={pendingIdentityReview}
          onResolved={() => {
            setPendingIdentityReview(null);
            onComplete(pendingResults);
            setPendingResults(null);
          }}
          onDismiss={() => {
            setPendingIdentityReview(null);
            onComplete(pendingResults);
            setPendingResults(null);
          }}
        />
      )}
    </div>,
    document.body
  );
}
