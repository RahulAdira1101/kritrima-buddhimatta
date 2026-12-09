import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import styles from './UploadSignInDialogs.module.css';
import { AnalysisResults } from '../components/LandingPage';
import { uploadFileToStorage } from '../services/storageService';
import { privacyFetch as fetch } from '../privacy/client';
import { saveHealthReport, queuePendingReport, getReportAnalysisStatus, type IdentityReview } from '../services/reportService';
import IdentityMismatchDialog, { type PendingIdentityReview } from '../components/IdentityMismatchDialog';
import { getProfiles } from '../services/profileService';
import { convertAllPdfPagesToImages, extractTextFromPdf } from '../services/pdfExtractor';
import { extractTextFromImage } from '../services/ocrExtractor';
import { trackEvent } from '../lib/analytics';
import { useDialogFocus } from '../hooks/useDialogFocus';

export interface UploadCompleteUser {
  firstName: string;
  lastName: string;
  email: string;
  language: string;
  password: string;
}

type UploadStage = 'choose' | 'details' | 'processing' | 'queued';
async function extractReportText(
  file: File,
  fileType: 'pdf' | 'photo',
  onProgress: (message: string) => void,
): Promise<{ text: string; isImageBased: boolean }> {
  if (fileType === 'photo') {
    const result = await extractTextFromImage(file);
    if (!result.success) throw new Error(result.error || 'We could not read that image. Try a clearer photo.');
    return { text: result.text, isImageBased: true };
  }

  const pdfResult = await extractTextFromPdf(file);
  if (pdfResult.success && pdfResult.text.trim().length > 50) {
    return { text: pdfResult.text, isImageBased: false };
  }

  onProgress('Reading scanned pages…');
  const pageImages = await convertAllPdfPagesToImages(file);
  const pageTexts: string[] = [];
  for (let index = 0; index < pageImages.length; index += 1) {
    onProgress(`Reading scanned page ${index + 1} of ${pageImages.length}…`);
    const result = await extractTextFromImage(pageImages[index]);
    if (result.success && result.text.trim()) pageTexts.push(result.text);
  }
  if (!pageTexts.length) throw new Error('We could not read the scanned PDF. Try a clearer scan or upload the pages as images.');
  return { text: pageTexts.join('\n\n'), isImageBased: true };
}

// Deliberately uncontrolled: password managers and browser autofill can set
// the DOM value without firing React onChange, and a controlled re-render
// would clobber it. The form reads the value via FormData at submit time.
function PasswordField({ id, name, autoComplete, minLength, required }: { id: string; name: string; autoComplete?: string; minLength?: number; required?: boolean }) {
  const [visible, setVisible] = useState(false);
  return <div className={styles.passwordField}>
    <input id={id} name={name} type={visible ? 'text' : 'password'} autoComplete={autoComplete} minLength={minLength} required={required} />
    <button type="button" className={styles.passwordToggle} onClick={() => setVisible(v => !v)} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible}>
      {visible ? <EyeOff /> : <Eye />}
    </button>
  </div>;
}

export function UploadDialog({ onClose, onAnalysisComplete }: { onClose: () => void; onAnalysisComplete: (results: AnalysisResults, user: UploadCompleteUser) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState<UploadStage>('choose');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [language, setLanguage] = useState('English');
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<number | null>(null);
  const [pendingIdentityReview, setPendingIdentityReview] = useState<PendingIdentityReview | null>(null);
  const [pendingCompletion, setPendingCompletion] = useState<{ results: AnalysisResults; user: UploadCompleteUser } | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>();

  /** Shared by the synchronous and queued/background paths: only hands off
   * to onAnalysisComplete once any identity mismatch has been resolved. */
  const finishAnalysis = async (
    results: AnalysisResults,
    userInfo: UploadCompleteUser,
    reportId: string | undefined,
    identityReview: IdentityReview | null | undefined,
  ) => {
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
      setPendingCompletion({ results, user: userInfo });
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
    trackEvent('report_analyzed', { findings_count: results.findings?.length ?? 0 });
    onAnalysisComplete(results, userInfo);
  };

  const pollForCompletion = (reportId: string, userInfo: UploadCompleteUser) => {
    pollRef.current = window.setInterval(async () => {
      const status = await getReportAnalysisStatus(reportId);
      if (!status) return;
      if (status.status === 'complete' && status.analysisData) {
        if (pollRef.current) window.clearInterval(pollRef.current);
        finishAnalysis(status.analysisData, userInfo, reportId, status.identityReview);
      } else if (status.status === 'failed') {
        if (pollRef.current) window.clearInterval(pollRef.current);
        setStage('details');
        setError(status.message || 'We could not finish analysing that report. Please try again.');
      }
      // "queued" / "processing" — keep waiting silently, no raw error is ever shown.
    }, 4000);
  };

  useEffect(() => () => { if (pollRef.current) window.clearInterval(pollRef.current); }, []);
  const selectFile = (selected?: File) => {
    if (!selected) return;
    const isPdf = selected.type === 'application/pdf';
    const isImage = selected.type.startsWith('image/');
    if (!isPdf && !isImage) { setError('Choose a PDF or an image file.'); return; }
    setError(''); setFile(selected);
  };
  const continueToDetails = () => { if (!file) { setError('Choose your report first.'); return; } setStage('details'); };
  const analyze = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Read the values straight from the DOM at submit time. Autofill and
    // password managers can fill inputs without firing React onChange, so the
    // form itself — not component state — is the single source of truth.
    const form = new FormData(event.currentTarget);
    const firstName = String(form.get('firstName') ?? '').trim();
    const lastName = String(form.get('lastName') ?? '').trim();
    const email = String(form.get('email') ?? '').trim().toLowerCase();
    const password = String(form.get('password') ?? '');
    const language = String(form.get('language') ?? 'English');
    const consent = form.get('consent') === 'on';
    if (!file || !firstName || !lastName || !email || !consent) { setError('Complete all fields and confirm consent.'); return; }
    if (password.length < 6) { setError('Your password needs at least 6 characters.'); return; }
    setError(''); setStage('processing'); setMessage('Uploading your report…');
    try {
      const fileType = file.type === 'application/pdf' ? 'pdf' : 'photo';
      const uploadPromise = uploadFileToStorage(file);
      setMessage('Reading the report…');
      const extractionPromise = extractReportText(file, fileType, setMessage);
      const [uploaded, extracted] = await Promise.all([uploadPromise, extractionPromise]);
      if (!uploaded.success) throw new Error(uploaded.error || 'Your report could not be uploaded.');
      if (!extracted.text || extracted.text.trim().length < 20) throw new Error('We could not read enough text from that report. Try a clearer scan or photo.');
      setMessage('Preparing your explanation…');
      const response = await fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ extractedText: extracted.text, fileType, isImageBased: extracted.isImageBased, preferredLanguage: language }) });
      const results = await response.json();
      if (!response.ok) {
        // AI is temporarily out of capacity, not the report/request being
        // invalid — create the account now and let analysis finish in the
        // background rather than blocking signup on the outage.
        if (results.transient) {
          setStage('queued');
          setMessage("We're preparing your explanation — this can take a few minutes during high demand.");
          const queued = await queuePendingReport({
            fileName: file.name,
            fileType,
            fileUrl: uploaded.fileUrl || '',
            extractedText: extracted.text,
            isImageBased: extracted.isImageBased,
            userData: { firstName, lastName, email, language, password },
            reportId: results.reportId,
          });
          if (!queued.success || !queued.reportId) {
            throw new Error(queued.error === 'EMAIL_EXISTS' ? 'An account already exists for this email. Please sign in instead.' : queued.error || 'Your report could not be saved.');
          }
          pollForCompletion(queued.reportId, { firstName, lastName, email, language, password });
          return;
        }
        throw new Error(results.error || 'Your report could not be analysed.');
      }
      if (!results.findings?.length) throw new Error('No medical parameters were found in that report.');
      setMessage('Saving your report…');
      const saved = await saveHealthReport(file.name, fileType, uploaded.fileUrl || '', results, { firstName, lastName, email, language, password }, results.reportId);
      if (!saved.success) throw new Error(saved.error === 'EMAIL_EXISTS' ? 'An account already exists for this email. Please sign in instead.' : saved.error || 'Your report could not be saved.');
      trackEvent('account_created', { language, file_type: fileType });
      finishAnalysis(results, { firstName, lastName, email, language, password }, saved.reportId, saved.identityReview);
    } catch (caught) { setStage('details'); setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.'); }
  };
  return <div ref={dialogRef} className={styles.modalBackdrop} role="dialog" aria-modal="true" aria-labelledby="upload-title">
    <section className={styles.uploadModal}>
      <button type="button" data-autofocus className={styles.modalClose} onClick={onClose} aria-label="Close upload">×</button>
      <p className={styles.eyebrow}>Step {stage === 'choose' ? '01' : stage === 'details' ? '02' : '03'} · Your report</p>
      <h2 id="upload-title">{stage === 'choose' ? 'Bring the page you need help reading.' : stage === 'details' ? 'Make this explanation yours.' : stage === 'queued' ? 'Your account is ready.' : 'Reading your report.'}</h2>
      {stage === 'choose' && <><p className={styles.modalLead}>PDF, scan, or phone photo — choose the report and we will take it from there.</p><input ref={inputRef} className={styles.fileInput} type="file" accept=".pdf,image/*" onChange={event => selectFile(event.target.files?.[0])} /><button type="button" className={styles.fileDrop} onClick={() => inputRef.current?.click()} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); selectFile(event.dataTransfer.files[0]); }}><b>{file ? file.name : 'Choose a report'}</b><span>{file ? `${Math.ceil(file.size / 1024)} KB · ready to continue` : 'Drop it here or browse your device'}</span></button><button type="button" className={`${styles.button} ${styles.signal}`} onClick={continueToDetails}>Continue</button></>}
      {stage === 'details' && <form className={styles.nativeForm} onSubmit={analyze}><div className={styles.nameGrid}><label>First name<input name="firstName" autoComplete="given-name" value={firstName} onChange={event => setFirstName(event.target.value)} required /></label><label>Last name<input name="lastName" autoComplete="family-name" value={lastName} onChange={event => setLastName(event.target.value)} required /></label></div><label>Email<input name="email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required /></label><label>Create a password<PasswordField id="upload-password" name="password" autoComplete="new-password" minLength={6} required /></label><label>Read my explanation, read-aloud, and question answers in<select name="language" value={language} onChange={event => setLanguage(event.target.value)}><option>English</option><option>Hindi (हिन्दी)</option><option>Bengali (বাংলা)</option><option>Tamil (தமிழ்)</option><option>Telugu (తెలుగు)</option><option>Marathi (मराठी)</option></select></label><label className={styles.consent}><input name="consent" type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />I understand this is not a medical diagnosis and consent to my report being processed for an explanation.</label><button type="submit" className={`${styles.button} ${styles.signal}`}>Analyse my report</button></form>}
      {stage === 'processing' && <div className={styles.processing}><span /><p>{message}</p><small>Please keep this page open. This can take a moment for scanned reports.</small></div>}
      {stage === 'queued' && <div className={styles.processing}><span /><p>{message}</p><small>Your account has been created — you can close this and sign in later, and your explanation will be waiting for you.</small></div>}
      {error && <p className={styles.formError} role="alert">{error}</p>}
    </section>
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
  </div>;
}

type SignInView = 'signin' | 'forgot' | 'forgotSent';

export function SignInDialog({ onClose, onSignIn }: { onClose: () => void; onSignIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }> }) {
  const [view, setView] = useState<SignInView>('signin');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const dialogRef = useDialogFocus<HTMLDivElement>();

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Read from the DOM at submit time — autofill can bypass React onChange.
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    if (!email || !password) return;
    setLoading(true); setError('');
    const result = await onSignIn(email, password);
    setLoading(false);
    if (result.success) trackEvent('sign_in');
    else setError(result.error || 'Sign in failed. Please try again.');
  };

  const submitForgot = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!forgotEmail.trim()) return;
    setForgotLoading(true); setForgotError('');
    try {
      await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim().toLowerCase() }),
      });
      setView('forgotSent');
    } catch {
      setForgotError('Something went wrong. Please try again.');
    } finally {
      setForgotLoading(false);
    }
  };

  const backToSignIn = () => { setView('signin'); setForgotError(''); };

  return <div ref={dialogRef} className={styles.modalBackdrop} role="dialog" aria-modal="true" aria-labelledby="sign-in-title">
    <section className={styles.signInModal}>
      <button type="button" data-autofocus className={styles.modalClose} onClick={onClose} aria-label="Close sign in">×</button>
      <p className={styles.eyebrow}>{view === 'signin' ? 'Welcome back' : view === 'forgot' ? 'Forgot password?' : 'Check your email'}</p>
      <h2 id="sign-in-title">{view === 'signin' ? 'Sign in to your reports.' : view === 'forgot' ? 'Reset your password.' : 'A reset link is on its way.'}</h2>

      {view === 'signin' && <form onSubmit={submit}>
        <label>Email<input name="email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required /></label>
        <label>Password<PasswordField id="signin-password" name="password" autoComplete="current-password" required /></label>
        <div className={styles.forgotRow}><button type="button" className={styles.linkButton} onClick={() => { setView('forgot'); setForgotEmail(email); setForgotError(''); }}>Forgot password?</button></div>
        {error && <p className={styles.formError} role="alert">{error}</p>}
        <button type="submit" className={`${styles.button} ${styles.signal}`} disabled={loading}>{loading ? 'Signing in…' : 'Sign in'}</button>
      </form>}

      {view === 'forgot' && <form onSubmit={submitForgot}>
        <p className={styles.modalLead}>Enter your email and we'll send you a reset link if an account exists.</p>
        <label>Email<input type="email" autoComplete="email" value={forgotEmail} onChange={event => { setForgotEmail(event.target.value); setForgotError(''); }} required autoFocus /></label>
        {forgotError && <p className={styles.formError} role="alert">{forgotError}</p>}
        <button type="submit" className={`${styles.button} ${styles.signal}`} disabled={forgotLoading}>{forgotLoading ? 'Sending…' : 'Send reset link'}</button>
        <button type="button" className={styles.backLink} onClick={backToSignIn}>← Back to sign in</button>
      </form>}

      {view === 'forgotSent' && <div>
        <div className={styles.forgotSentIcon}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg></div>
        <p className={styles.modalLead}>If an account with that email exists, a reset link has been sent. Check your inbox.</p>
        <p className={styles.modalLead}>The link expires in 1 hour.</p>
        <button type="button" className={`${styles.button} ${styles.signal}`} onClick={backToSignIn}>Back to sign in</button>
      </div>}
    </section>
  </div>;
}
