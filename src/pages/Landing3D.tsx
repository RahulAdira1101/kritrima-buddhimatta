import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './landing3d/landing3d.css';
import ThreeHeroBackground from './landing3d/ThreeHeroBackground';
import { COMPARISON_CASES, JARGON_ENTRIES, SCAN_SAMPLES } from './landing3d/content';
import { UploadDialog, SignInDialog } from './UploadSignInDialogs';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { AnalysisResults } from '../components/LandingPage';

interface Landing3DProps {
  onAnalysisComplete: (results: AnalysisResults, user: { firstName: string; lastName: string; email: string; language: string; password: string }) => void;
  isReturningUser: boolean;
  onSignIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
}

const TICKER_ITEMS = ['No jargon left standing', 'For the people, not the paperwork', 'We care about the future', 'Every claim traced to its line', 'Care, not control', 'Understand before you decide'];

// This component is also rendered at build time (scripts/prerender/entry.tsx),
// where useLayoutEffect would warn on every build. Effects never run during
// static rendering anyway, so fall back to useEffect off the browser.
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export default function Landing3D({ onAnalysisComplete, isReturningUser, onSignIn }: Landing3DProps) {
  const [showUpload, setShowUpload] = useState(false);
  const [showSignIn, setShowSignIn] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [ambientOn, setAmbientOn] = useState(false);
  const ambientRef = useRef<{ context: AudioContext; oscillator: OscillatorNode; gain: GainNode } | null>(null);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [mode, setMode] = useState<'soft' | 'sharp'>('sharp');
  const [clarity, setClarity] = useState(50);

  const upload = () => setShowUpload(true);
  const toggleAmbient = () => {
    if (ambientRef.current) {
      ambientRef.current.gain.gain.exponentialRampToValueAtTime(0.0001, ambientRef.current.context.currentTime + 0.35);
      window.setTimeout(() => ambientRef.current?.context.close(), 400);
      ambientRef.current = null;
      setAmbientOn(false);
      return;
    }
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 432;
    oscillator.type = 'sine';
    gain.gain.value = 0.0001;
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    gain.gain.exponentialRampToValueAtTime(0.018, context.currentTime + 0.7);
    ambientRef.current = { context, oscillator, gain };
    setAmbientOn(true);
  };

  // Swap out the prerendered copy of this page (see scripts/prerender/) the
  // moment the real one is ready. A layout effect, not a passive one, so the
  // exchange happens before paint instead of flashing two landing pages.
  useIsomorphicLayoutEffect(() => {
    document.getElementById('prerendered-landing')?.remove();
  }, []);

  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.l3d [data-reveal]'));
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
    }), { threshold: 0.12 });
    nodes.forEach(node => observer.observe(node));
    return () => { observer.disconnect(); if (ambientRef.current) { ambientRef.current.context.close(); ambientRef.current = null; } };
  }, []);

  return (
    <main className="l3d">
      <header className="l3d-header">
        <div className="l3d-header-inner">
          <a href="#top" className="l3d-brand">
            <img className="l3d-brand-logo" src="/landing-page/assets/krutrim-health-logo.png" alt="" aria-hidden="true" />
            <span className="font-bold">Kritrima Budhimata</span>
          </a>
          <nav className="l3d-nav">
            <a href="#gap">The gap</a>
            <a href="#how">How it works</a>
            <a href="#readings">Two readings</a>
            <a href="#privacy">Your data</a>
          </nav>
          <div className="l3d-header-actions">
            <button type="button" className="l3d-btn-signin" onClick={() => setShowSignIn(true)}>{isReturningUser ? 'Sign in' : 'Sign in'}</button>
            <button type="button" className="l3d-btn-primary" onClick={upload}>Upload a report</button>
          </div>
        </div>
      </header>

      <section className="l3d-hero" id="top">
         <ThreeHeroBackground clarity={clarity} />
        <div className="l3d-container l3d-hero-content">
          <p className="l3d-hero-tag">// FOR PATIENTS AND THE PEOPLE WHO LOVE THEM</p>
          <h1 className="l3d-headline">
            You shouldn&apos;t need a{' '}
            <span className="l3d-highlight-green">medical degree</span>
            <span className="l3d-serif">to read your own diagnosis.</span>
          </h1>
          <p className="l3d-subtitle">Upload a report. We explain what is happening inside the body, why it started, and what can still be done about it — in words you already use.</p>

           <ComparisonSlider onPositionChange={setClarity} />

          <div className="l3d-hero-cta-group">
            <button type="button" className="l3d-btn-primary" onClick={upload}>Upload a report</button>
            <a href="#how" className="l3d-btn-secondary">See how it works</a>
             <button type="button" className={`l3d-ambient-control ${ambientOn ? 'active' : ''}`} onClick={toggleAmbient} aria-pressed={ambientOn}>
               <span className="l3d-sound-bars"><span /><span /><span /></span>
              {ambientOn ? 'Ambient hum on' : 'Ambient hum off'}
            </button>
          </div>
        </div>
      </section>

       <div className="l3d-ticker-wrap" aria-hidden="true">
        <div className="l3d-ticker-track">
          {[...TICKER_ITEMS, ...TICKER_ITEMS].map((text, index) => (
            <span key={`${text}-${index}`} className="l3d-ticker-item"><span className="l3d-ticker-dot" />{text}</span>
          ))}
        </div>
      </div>

       <section className="l3d-wall-section" data-reveal>
        <div className="l3d-container l3d-wall-grid">
          <div className="l3d-brutalist-card">
            <p className="l3d-monumental-text">WE CARE</p>
            <span className="l3d-wall-badge">Two words. Every hospital wall. Now make them mean something.</span>
          </div>
          <div className="l3d-poster-frame">
            <div className="l3d-poster-tape" />
            <p className="l3d-poster-slogan">Making people care about their <span className="l3d-accent-red">own health</span> is our aim.</p>
            <p className="l3d-poster-stamp">FOUND SIGN · UNEDITED · ROADSIDE LETTERBOARD</p>
          </div>
        </div>
      </section>

       <section id="gap" className="l3d-section" data-reveal>
        <div className="l3d-container">
          <p className="l3d-section-label">// THE GAP</p>
          <h2 className="l3d-section-headline">The information was <span style={{ color: 'var(--l3d-green)' }}>always there.</span> The under{'\u00AD'}standing wasn&apos;t.</h2>
          <p className="l3d-narrative">A pathology report is written by a specialist, for a specialist. Nobody hid anything from you — but nobody translated it either. So you go home holding a page about your own body that you cannot read, and you open a search engine at midnight instead.</p>
          <div className="l3d-stats-grid">
            <figure className="l3d-stat-box">
              <p className="l3d-stat-number">88%</p>
              <figcaption className="l3d-stat-desc">Of assessed US adults scored below “Proficient” on health-literacy tasks in 2003</figcaption>
              <cite className="l3d-stat-source">
                <a href="https://nces.ed.gov/pubs2006/2006483.pdf" target="_blank" rel="noopener noreferrer">
                  NCES · Health Literacy of America&apos;s Adults (2003 assessment, 2006 report)
                </a>
                <span className="l3d-stat-method">12% scored “Proficient”; 53% Intermediate, 22% Basic and 14% Below Basic (rounding applies). English-language assessment of adults aged 16+ in households or prisons; not a measure of current health literacy.</span>
              </cite>
            </figure>
            <figure className="l3d-stat-box green">
              <p className="l3d-stat-number">77%</p>
              <figcaption className="l3d-stat-desc">Of US adults surveyed said they always or sometimes investigate symptoms online before seeing a doctor</figcaption>
              <cite className="l3d-stat-source">
                <a href="https://yougov.com/en-us/daily-results/20180323-5fc75-3" target="_blank" rel="noopener noreferrer">
                  YouGov · US Daily Question results, March 23, 2018
                </a>
                <span className="l3d-stat-method">Self-reported answers: 27% “always” + 50% “sometimes” when they suspect a medical issue; not observed behavior.</span>
              </cite>
            </figure>
          </div>
          <JargonDecipherer />
        </div>
      </section>

       <section id="how" className="l3d-section" data-reveal style={{ background: '#F5F7FB' }}>
        <div className="l3d-container">
          <p className="l3d-section-label">// HOW IT WORKS</p>
          <h2 className="l3d-section-headline">Four steps. No jargon left standing.</h2>
          <div className="l3d-steps-grid">
            {[
              ['01', 'Upload', 'A photo of the page is enough. PDF, scan, or phone camera — we read all three.'],
              ['02', 'Understand', 'Every term is replaced with a plain sentence. The original word stays alongside it.'],
              ['03', 'Why it started', 'We map how it began and what let it grow — as a story with a beginning, not a verdict.'],
              ['04', 'What can be done', 'The options that exist, what each targets, and questions worth taking to your next appointment.'],
            ].map(([num, title, text], index) => (
              <div
                key={num}
                className={`l3d-step-card ${activeStep === index ? 'active' : ''}`}
                onMouseEnter={() => setActiveStep(index)}
                onMouseLeave={() => setActiveStep(null)}
              >
                <div className="l3d-step-header"><span className="l3d-step-badge">STEP {num}</span></div>
                <p className="l3d-step-title">{title}</p>
                <p className="l3d-step-text">{text}</p>
              </div>
            ))}
          </div>

          <div className="l3d-features-manifesto">
            <ul className="l3d-feature-list">
              {['Nothing gets dumbed down', 'The original word stays alongside the plain one', 'Every claim is linked to its line in the report', 'You walk into your next appointment prepared'].map(item => (
                <li key={item} className="l3d-feature-item"><span className="l3d-feature-dash">—</span>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

       <section id="readings" className="l3d-section" data-reveal>
        <div className="l3d-container">
          <p className="l3d-section-label">// TWO READINGS</p>
          <h2 className="l3d-section-headline">Same findings. Two vocabularies.</h2>
          <p className="l3d-narrative">Switch between them at any time. Bring the second one to your appointment.</p>
          <div className="l3d-two-readings-box">
            <div className="l3d-poster-future" data-mode={mode}>
              <span className="l3d-badge-stamp">READ {mode === 'soft' ? 'SOFT' : 'SHARP'}</span>
              <h3>{mode === 'soft' ? 'We care about the future.' : 'PD-L1 UPREGULATION, ADAPTIVE RESISTANCE.'}</h3>
              <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.92rem', lineHeight: 1.6 }}>
                {mode === 'soft'
                  ? 'The cells learned to hide, and your defenders stopped recognising them. That is exactly the point treatment can undo.'
                  : 'Checkpoint blockade window open. Combination therapy projected at 85–92% disease control, with confidence intervals tracked line by line.'}
              </p>
              <div className="l3d-mode-pills" role="group" aria-label="Choose reading mode">
                <button type="button" aria-pressed={mode === 'soft'} className={`l3d-mode-pill ${mode === 'soft' ? 'active' : ''}`} onClick={() => setMode('soft')}>Written for me</button>
                <button type="button" aria-pressed={mode === 'sharp'} className={`l3d-mode-pill ${mode === 'sharp' ? 'active' : ''}`} onClick={() => setMode('sharp')}>Written for my doctor</button>
              </div>
            </div>
            <div className="l3d-guarantee-box">
              <p className="l3d-guarantee-eyebrow">// WHAT STAYS THE SAME</p>
              <p className="l3d-guarantee-title">The facts never change.</p>
              <p className="l3d-guarantee-body">Only the vocabulary does. Every plain-language sentence traces back to the exact clinical line it came from, so you and your doctor are always talking about the same finding — just in the register that helps you, respectively.</p>
            </div>
          </div>
        </div>
      </section>

       <section id="privacy" className="l3d-privacy-section" data-reveal>
        <div className="l3d-container l3d-privacy-grid">
          <div>
            <p className="l3d-privacy-tag">// YOUR DATA</p>
            <h2 className="l3d-privacy-headline">We want care, not control.</h2>
            <p className="l3d-privacy-intro">A medical report is the most personal document you own. It stays yours here. You decide what is stored, what is shared, and what is deleted — and you can change your mind at any time.</p>
            <div className="l3d-privacy-card-list">
              <div className="l3d-privacy-card"><div className="l3d-privacy-card-header"><span className="l3d-privacy-num">1</span><span className="l3d-privacy-card-title">Control your records</span></div><p className="l3d-privacy-card-body">Delete saved reports or request account erasure through Data rights. Previously delivered email, provider and backup copies have separate limits described in the privacy notice.</p></div>
              <div className="l3d-privacy-card"><div className="l3d-privacy-card-header"><span className="l3d-privacy-num">2</span><span className="l3d-privacy-card-title">Selected data encrypted</span></div><p className="l3d-privacy-card-body">Uploaded files and selected medical fields are encrypted at rest. Account and routing metadata are not all field-encrypted. Authorised systems process data for the features you request.</p></div>
              <div className="l3d-privacy-card"><div className="l3d-privacy-card-header"><span className="l3d-privacy-num">3</span><span className="l3d-privacy-card-title">Clear processing choices</span></div><p className="l3d-privacy-card-body">Review the privacy notice before sending a report to AI processors. Provider training, retention and international-transfer terms still need operator verification; we do not promise universal zero retention or no training.</p></div>
            </div>
          </div>
          <VaultSimulator />
        </div>
      </section>

       <section className="l3d-people-section" data-reveal>
        <div className="l3d-container">
          <p className="l3d-people-tag">// FOR THE PEOPLE</p>
          <h2 className="l3d-people-headline">Bring the page you <span className="l3d-highlight">couldn&apos;t read.</span></h2>
          <p className="l3d-people-text">Upload a report and get an explanation you can actually hold on to — for yourself, or for someone you are trying to help.</p>
          <div className="l3d-hero-cta-group">
            <button type="button" className="l3d-btn-primary" onClick={upload}>Upload a report</button>
            <button type="button" className="l3d-btn-secondary" onClick={() => setShowScanner(true)}>See a sample explanation</button>
          </div>
          <aside className="l3d-disclaimer-box">Kritrima Budhimata helps you understand a report and prepare better questions. It does not diagnose, and it does not replace your doctor. Always confirm decisions with your medical team.</aside>
        </div>
      </section>

      <footer className="l3d-footer">
        <div className="l3d-container l3d-footer-inner">
          <div>
            <div className="l3d-footer-brand"><span className="l3d-status-dot" />Kritrima Budhimata</div>
            <p className="l3d-footer-tagline">Simplifying healthcare with intelligence</p>
          </div>
          <p className="l3d-footer-copy">© {new Date().getFullYear()} · NOT A DIAGNOSTIC TOOL</p>
        </div>
      </footer>

      {showUpload && <UploadDialog onClose={() => setShowUpload(false)} onAnalysisComplete={onAnalysisComplete} />}
      {showSignIn && <SignInDialog onClose={() => setShowSignIn(false)} onSignIn={onSignIn} />}
      {showScanner && <ScannerModal onClose={() => setShowScanner(false)} />}
    </main>
  );
}

function ComparisonSlider({ onPositionChange }: { onPositionChange?: (position: number) => void }) {
  const [caseKey, setCaseKey] = useState<keyof typeof COMPARISON_CASES>('biopsy');
  const wrapRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(50);
  const active = COMPARISON_CASES[caseKey];

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let dragging = false;
    const setFromEvent = (event: PointerEvent) => {
      const rect = wrap.getBoundingClientRect();
      const next = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
      setPosition(next);
      onPositionChange?.(next);
    };
    const down = (event: PointerEvent) => { dragging = true; wrap.setPointerCapture(event.pointerId); setFromEvent(event); };
    const move = (event: PointerEvent) => { if (dragging) setFromEvent(event); };
    const stop = () => { dragging = false; };
    const keydown = (event: KeyboardEvent) => {
       if (event.key === 'ArrowLeft') { setPosition(v => { const next = Math.max(0, v - 4); onPositionChange?.(next); return next; }); event.preventDefault(); }
       if (event.key === 'ArrowRight') { setPosition(v => { const next = Math.min(100, v + 4); onPositionChange?.(next); return next; }); event.preventDefault(); }
    };
    wrap.addEventListener('pointerdown', down);
    wrap.addEventListener('pointermove', move);
    wrap.addEventListener('pointerup', stop);
    wrap.addEventListener('pointercancel', stop);
    wrap.addEventListener('keydown', keydown);
    return () => {
      wrap.removeEventListener('pointerdown', down);
      wrap.removeEventListener('pointermove', move);
      wrap.removeEventListener('pointerup', stop);
      wrap.removeEventListener('pointercancel', stop);
      wrap.removeEventListener('keydown', keydown);
    };
  }, []);

  return (
    <div className="l3d-comparison">
      <div className="l3d-comparison-header">
        <span>REPORT SAYS VS. WHAT IT MEANS</span>
        <div className="l3d-case-selector" role="group" aria-label="Choose a sample report to compare">
          {Object.entries(COMPARISON_CASES).map(([key, value]) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === caseKey}
              className={`l3d-case-btn ${key === caseKey ? 'active' : ''}`}
              onClick={() => { setCaseKey(key as keyof typeof COMPARISON_CASES); setPosition(50); }}
            >{value.label}</button>
          ))}
        </div>
      </div>
      <div
        ref={wrapRef}
        className="l3d-comparison-viewer"
        role="slider"
        tabIndex={0}
        aria-label="Drag to translate the report into plain language"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position)}
        style={{ '--l3d-clip': `${100 - position}%`, '--l3d-clip-inv': `${position}%` } as React.CSSProperties}
      >
        <div className="l3d-side l3d-side-left">
          <span className="l3d-side-badge">WHAT THE REPORT SAYS</span>
          {/* Demo-only static clinical phrasing with <mark> highlights — not user-controlled input. */}
          <p className="l3d-raw-text" dangerouslySetInnerHTML={{ __html: active.raw }} />
        </div>
        <div className="l3d-side l3d-side-right">
          <span className="l3d-side-badge">WHAT IT MEANS →</span>
          <p className="l3d-plain-headline">{active.headline}</p>
          <p className="l3d-plain-sub">{active.sub}</p>
        </div>
        <div className="l3d-slider-handle"><div className="l3d-slider-button">↔</div></div>
      </div>
      <div className="l3d-slider-footer">
        <span>Drag the handle — or use ← → keys</span>
        <span className="l3d-live-tag">● SAMPLE REPORT</span>
      </div>
    </div>
  );
}

function JargonDecipherer() {
  const [activeKey, setActiveKey] = useState<keyof typeof JARGON_ENTRIES>('metastasis');
  const entry = JARGON_ENTRIES[activeKey];
  return (
    <div className="l3d-jargon-card">
      <div className="l3d-jargon-header"><span>// JARGON DECIPHERER</span><span>TAP A TERM</span></div>
      <div className="l3d-jargon-chips" role="group" aria-label="Choose a medical term to decipher">
        {Object.entries(JARGON_ENTRIES).map(([key, value]) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === activeKey}
            className={`l3d-jargon-chip ${key === activeKey ? 'active' : ''}`}
            onClick={() => setActiveKey(key as keyof typeof JARGON_ENTRIES)}
          >{value.label}</button>
        ))}
      </div>
      <div className="l3d-jargon-output">
        <p className="l3d-jargon-eyebrow">AS WRITTEN ON THE REPORT</p>
        <p className="l3d-jargon-original">{entry.original}</p>
        <p className="l3d-jargon-eyebrow green">IN PLAIN LANGUAGE</p>
        <p className="l3d-jargon-translated">{entry.translated}</p>
      </div>
    </div>
  );
}

function VaultSimulator() {
  const [shredded, setShredded] = useState(false);
  const [hash, setHash] = useState('a91f...4c02');
  const shred = () => { setShredded(true); setHash(Math.random().toString(16).slice(2, 10) + '...' + Math.random().toString(16).slice(2, 6)); };
  const reset = () => setShredded(false);
  return (
    <div className="l3d-vault-card">
      <div className="l3d-vault-hologram-grid" />
      <div className="l3d-vault-status-header">
        <span className={`l3d-vault-badge ${shredded ? 'shredded' : ''}`}><span className="l3d-vault-badge-dot" />{shredded ? 'RECORD SHREDDED' : 'RECORD ENCRYPTED'}</span>
        <span className="l3d-badge-stamp" style={{ color: '#7FA3EE' }}>DEMO VAULT</span>
      </div>
      <div className={`l3d-vault-doc ${shredded ? 'shredded' : ''}`}>
        Patient: J. DOE · DOB: 19XX-XX-XX<br />
        Report: Lipid Panel · Findings: LDL 168 mg/dL (H)<br />
        Stored: AES-256-GCM · Access: Owner only
      </div>
      <p className="l3d-vault-hash">HASH · {hash}</p>
      <div className="l3d-vault-actions">
        <button type="button" className="l3d-btn-shred" onClick={shred} disabled={shredded}>Shred record</button>
        <button type="button" className="l3d-btn-reset" onClick={reset} disabled={!shredded}>Restore demo</button>
      </div>
    </div>
  );
}

type ResultTab = 'summary' | 'story' | 'questions';

const RESULT_TABS: { id: ResultTab; label: string }[] = [
  { id: 'summary', label: 'Plain summary' },
  { id: 'story', label: 'Biological story' },
  { id: 'questions', label: 'Doctor questions' },
];

function ScannerModal({ onClose }: { onClose: () => void }) {
  const [sampleKey, setSampleKey] = useState<keyof typeof SCAN_SAMPLES>('biopsy');
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [tab, setTab] = useState<ResultTab>('summary');
  const sample = SCAN_SAMPLES[sampleKey];
  const dialogRef = useDialogFocus<HTMLDivElement>();

  const runScan = () => {
    setScanning(true);
    setScanned(false);
    window.setTimeout(() => { setScanning(false); setScanned(true); }, 1400);
  };

  const chooseSample = (key: keyof typeof SCAN_SAMPLES) => {
    setSampleKey(key);
    setScanned(false);
    setScanning(false);
    setTab('summary');
  };

  // Arrow / Home / End navigation for the tablist below. Selection follows
  // focus, which is the expected behaviour for tabs whose panels are cheap to
  // render.
  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const current = RESULT_TABS.findIndex(t => t.id === tab);
    const next =
      event.key === 'Home' ? 0
      : event.key === 'End' ? RESULT_TABS.length - 1
      : event.key === 'ArrowLeft' ? (current - 1 + RESULT_TABS.length) % RESULT_TABS.length
      : (current + 1) % RESULT_TABS.length;
    setTab(RESULT_TABS[next].id);
    document.getElementById(`l3d-tab-${RESULT_TABS[next].id}`)?.focus();
  };

  return (
    <div ref={dialogRef} className="l3d-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="scanner-title" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="l3d-modal-dialog">
        <div className="l3d-modal-header">
          <span className="l3d-modal-title" id="scanner-title">Sample explanation</span>
          <button type="button" data-autofocus className="l3d-modal-close" onClick={onClose} aria-label="Close sample explanation">×</button>
        </div>
        <div className="l3d-modal-body">
          <p className="l3d-modal-intro">Pick a sample report type and run the scan to see what an explanation looks like. This is demo content — upload your own report to get a real one.</p>
          <div className="l3d-sample-pills" role="group" aria-label="Choose a sample report type">
            {Object.entries(SCAN_SAMPLES).map(([key, value]) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === sampleKey}
                className={`l3d-case-btn ${key === sampleKey ? 'active' : ''}`}
                onClick={() => chooseSample(key as keyof typeof SCAN_SAMPLES)}
              >{value.label}</button>
            ))}
          </div>
          <button type="button" className={`l3d-dropzone ${scanning ? 'scanning' : ''}`} onClick={runScan}>
            <div className="l3d-scanner-laser" />
             <div className="l3d-dropzone-icon">SCAN</div>
            <p className="l3d-dropzone-title">{scanning ? 'Scanning report…' : scanned ? 'Scan again' : 'Run the AI scanner'}</p>
            <p className="l3d-dropzone-sub">{sample.title}</p>
          </button>

          {scanned && !scanning && (
            <>
              <p className="l3d-result-title">// EXPLANATION READY</p>
              {/* Tablist pattern: roving tabindex (only the selected tab is in
                  the tab order) plus arrow/Home/End navigation between tabs. */}
              <div className="l3d-result-tabs" role="tablist" aria-label="Explanation views">
                {RESULT_TABS.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`l3d-tab-${id}`}
                    aria-selected={tab === id}
                    aria-controls={`l3d-tabpanel-${id}`}
                    tabIndex={tab === id ? 0 : -1}
                    onClick={() => setTab(id)}
                    onKeyDown={onTabKeyDown}
                    className={`l3d-result-tab ${tab === id ? 'active' : ''}`}
                  >{label}</button>
                ))}
              </div>
              {/* Every panel stays in the DOM so each tab's `aria-controls`
                  resolves; inactive ones are `hidden`. */}
              {RESULT_TABS.map(({ id }) => (
                <div
                  key={id}
                  className="l3d-result-content"
                  role="tabpanel"
                  id={`l3d-tabpanel-${id}`}
                  aria-labelledby={`l3d-tab-${id}`}
                  hidden={tab !== id}
                  tabIndex={0}
                >
                  {id === 'summary' && <p>{sample.summary}</p>}
                  {id === 'story' && <p>{sample.story}</p>}
                  {id === 'questions' && (
                    <ul className="l3d-doctor-questions">
                      {sample.questions.map(q => <li key={q}>{q}</li>)}
                    </ul>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
