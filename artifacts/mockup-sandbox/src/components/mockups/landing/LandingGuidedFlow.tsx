import { useState } from "react";

type FlowStep = 1 | 2 | 3;
type ReadingMode = "plain" | "clinical";

const stepCopy = [
  { number: "01", label: "Bring the report", detail: "PDF, scan, or phone photo" },
  { number: "02", label: "Check the page", detail: "We keep your original words" },
  { number: "03", label: "Make a plan", detail: "Leave with better questions" },
];

function MarkIcon({ kind = "check" }: { kind?: "check" | "arrow" | "lock" | "spark" }) {
  if (kind === "arrow") {
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M3 10h12M10 5l5 5-5 5" />
      </svg>
    );
  }
  if (kind === "lock") {
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="4.25" y="8.5" width="11.5" height="8" rx="1.5" />
        <path d="M6.5 8.5V6.25a3.5 3.5 0 0 1 7 0V8.5" />
      </svg>
    );
  }
  if (kind === "spark") {
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="m10 2 1.3 5.1L16 9l-4.7 1.9L10 16l-1.3-5.1L4 9l4.7-1.9L10 2Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="m4.5 10.2 3.4 3.4 7.6-7.2" />
    </svg>
  );
}

export function LandingGuidedFlow() {
  const [step, setStep] = useState<FlowStep>(1);
  const [mode, setMode] = useState<ReadingMode>("plain");
  const [fileName, setFileName] = useState("");
  const [hasSaved, setHasSaved] = useState(false);
  const [showSignIn, setShowSignIn] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState("");

  const chooseFile = (name: string) => {
    setFileName(name);
    setStep(1);
    setHasSaved(false);
  };

  const moveForward = () => {
    if (step === 1) setStep(2);
    else if (step === 2) setStep(3);
    else setHasSaved(true);
  };

  const resetFlow = () => {
    setStep(1);
    setFileName("");
    setHasSaved(false);
    setMode("plain");
  };

  return (
    <main className="gflow">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Fraunces:opsz,wght@9..144,500;9..144,650&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
        .gflow {
          --gf-cream: #f2efe7;
          --gf-paper: #fbfaf6;
          --gf-ink: #172726;
          --gf-muted: #66716c;
          --gf-line: #d8d9ce;
          --gf-forest: #173c38;
          --gf-mint: #bfdbca;
          --gf-lime: #d9eea7;
          --gf-apricot: #e9a78b;
          --gf-sun: #f3cf75;
          min-height: 100dvh;
          background: var(--gf-cream);
          color: var(--gf-ink);
          font-family: "Plus Jakarta Sans", sans-serif;
          line-height: 1.45;
          overflow: hidden;
        }
        .gflow * { box-sizing: border-box; }
        .gflow button, .gflow input { font: inherit; }
        .gflow button { cursor: pointer; }
        .gflow svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
        .gf-shell { display: grid; grid-template-columns: 278px minmax(0, 1fr); min-height: 100dvh; }
        .gf-rail { display: flex; flex-direction: column; padding: 30px 25px 25px; background: var(--gf-forest); color: #f2f0e8; }
        .gf-brand { display: flex; align-items: center; gap: 10px; color: #f7f5ed; font-size: 13px; font-weight: 800; letter-spacing: -.02em; }
        .gf-brand-mark { display: grid; width: 28px; height: 28px; place-items: center; border: 1px solid var(--gf-lime); border-radius: 50%; color: var(--gf-lime); font-family: "DM Mono", monospace; font-size: 18px; line-height: 1; }
        .gf-rail-kicker { margin: 81px 0 13px; color: var(--gf-lime); font: 500 10px "DM Mono", monospace; letter-spacing: .14em; text-transform: uppercase; }
        .gf-rail h1 { max-width: 8ch; margin: 0; color: #f4f1e9; font: 500 clamp(2.25rem, 3.4vw, 3.2rem)/.94 Fraunces, serif; letter-spacing: -.055em; }
        .gf-rail h1 em { color: var(--gf-apricot); font-style: italic; }
        .gf-steps { display: grid; gap: 9px; margin-top: 56px; }
        .gf-step { display: grid; grid-template-columns: 34px 1fr; gap: 11px; align-items: start; width: 100%; border: 0; border-top: 1px solid rgba(218,237,207,.22); padding: 13px 0 4px; background: transparent; color: #9ab0a8; text-align: left; }
        .gf-step:last-child { border-bottom: 1px solid rgba(218,237,207,.22); padding-bottom: 14px; }
        .gf-step:hover { color: #e6f0e0; }
        .gf-step-num { display: grid; width: 28px; height: 28px; place-items: center; border: 1px solid currentColor; border-radius: 50%; font: 10px "DM Mono", monospace; }
        .gf-step-copy { display: grid; gap: 2px; }
        .gf-step-label { font-size: 12px; font-weight: 700; }
        .gf-step-detail { font-size: 10px; line-height: 1.35; }
        .gf-step.is-active { color: var(--gf-lime); }
        .gf-step.is-active .gf-step-num { background: var(--gf-lime); color: var(--gf-forest); }
        .gf-rail-foot { display: flex; align-items: center; gap: 8px; margin-top: auto; color: #9ab0a8; font: 10px "DM Mono", monospace; letter-spacing: .03em; }
        .gf-rail-foot svg { width: 14px; }
        .gf-workspace { min-width: 0; padding: 24px clamp(22px, 4vw, 58px) 45px; }
        .gf-topbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 36px; }
        .gf-breadcrumb { color: var(--gf-muted); font: 10px "DM Mono", monospace; letter-spacing: .12em; text-transform: uppercase; }
        .gf-top-actions { display: flex; align-items: center; gap: 14px; }
        .gf-signin { border: 0; padding: 6px 0; background: transparent; color: var(--gf-forest); font-size: 11px; font-weight: 700; }
        .gf-signin:hover { color: #9b5137; }
        .gf-account { border: 1px solid var(--gf-line); border-radius: 100px; padding: 7px 11px; background: var(--gf-paper); color: var(--gf-muted); font: 10px "DM Mono", monospace; }
        .gf-main { width: min(935px, 100%); margin: clamp(50px, 9vh, 97px) auto 0; }
        .gf-main-head { display: flex; align-items: end; justify-content: space-between; gap: 30px; margin-bottom: 32px; }
        .gf-main-kicker { margin: 0 0 8px; color: #9b5137; font: 500 10px "DM Mono", monospace; letter-spacing: .15em; text-transform: uppercase; }
        .gf-main-title { max-width: 12ch; margin: 0; font: 500 clamp(2.55rem, 5vw, 4.75rem)/.95 Fraunces, serif; letter-spacing: -.065em; }
        .gf-main-title em { color: #9b5137; font-style: italic; }
        .gf-main-note { max-width: 240px; margin: 0 0 4px; color: var(--gf-muted); font-size: 12px; line-height: 1.65; }
        .gf-card { border: 1px solid var(--gf-line); border-radius: 3px; background: var(--gf-paper); box-shadow: 10px 10px 0 rgba(23,60,56,.07); }
        .gf-card-top { display: flex; align-items: center; justify-content: space-between; gap: 15px; border-bottom: 1px solid var(--gf-line); padding: 13px 17px; color: var(--gf-muted); font: 10px "DM Mono", monospace; letter-spacing: .08em; text-transform: uppercase; }
        .gf-status { display: inline-flex; align-items: center; gap: 6px; color: #417258; }
        .gf-status:before { width: 6px; height: 6px; border-radius: 50%; background: #70ad79; content: ""; }
        .gf-card-body { padding: clamp(20px, 4vw, 39px); }
        .gf-upload-layout { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(220px, .9fr); gap: clamp(28px, 7vw, 86px); align-items: center; }
        .gf-upload-copy h2, .gf-review-copy h2, .gf-plan-copy h2 { max-width: 12ch; margin: 0 0 13px; font: 500 clamp(1.65rem, 3vw, 2.7rem)/1.02 Fraunces, serif; letter-spacing: -.05em; }
        .gf-upload-copy p, .gf-review-copy p, .gf-plan-copy > p { max-width: 39ch; margin: 0; color: var(--gf-muted); font-size: 12px; line-height: 1.7; }
        .gf-drop { position: relative; display: grid; place-items: center; min-height: 244px; margin-top: 25px; border: 1px dashed #aebcb0; border-radius: 2px; padding: 24px; background: #f1f5ec; text-align: center; transition: border-color .16s ease, transform .16s ease, background .16s ease; }
        .gf-drop:hover { border-color: #9b5137; background: #f5f5e8; transform: translateY(-2px); }
        .gf-drop input { position: absolute; inset: 0; width: 100%; height: 100%; cursor: pointer; opacity: 0; }
        .gf-drop-mark { display: grid; width: 46px; height: 46px; place-items: center; margin: 0 auto 13px; border-radius: 50%; background: var(--gf-sun); color: var(--gf-forest); }
        .gf-drop-mark svg { width: 19px; height: 19px; }
        .gf-drop strong { display: block; color: var(--gf-forest); font-size: 13px; }
        .gf-drop > span { display: block; }
        .gf-drop > span > span:not(.gf-drop-mark):not(.gf-file-chip) { display: block; margin-top: 6px; color: var(--gf-muted); font: 10px "DM Mono", monospace; }
        .gf-file-chip { display: inline-flex; align-items: center; gap: 8px; margin-top: 17px; border: 1px solid #b4cdb9; border-radius: 100px; padding: 7px 10px; background: #e3f0e2; color: #417258; font-size: 10px; }
        .gf-file-chip svg { width: 12px; }
        .gf-side-note { align-self: stretch; border-left: 2px solid var(--gf-apricot); padding: 4px 0 4px 18px; }
        .gf-side-note .gf-note-label { margin: 0 0 9px; color: #9b5137; font: 500 10px "DM Mono", monospace; letter-spacing: .12em; text-transform: uppercase; }
        .gf-side-note h3 { max-width: 15ch; margin: 0 0 13px; font-size: 15px; line-height: 1.25; letter-spacing: -.03em; }
        .gf-side-note p { margin: 0; color: var(--gf-muted); font-size: 11px; line-height: 1.65; }
        .gf-trust-list { display: grid; gap: 11px; margin: 22px 0 0; padding: 0; list-style: none; }
        .gf-trust-list li { display: flex; align-items: center; gap: 8px; color: var(--gf-muted); font-size: 10px; }
        .gf-trust-list svg { width: 13px; height: 13px; color: #417258; }
        .gf-card-foot { display: flex; align-items: center; justify-content: flex-end; gap: 12px; border-top: 1px solid var(--gf-line); padding: 14px 17px; }
        .gf-button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid var(--gf-forest); border-radius: 2px; padding: 11px 15px; background: var(--gf-forest); color: #f6f2e8; font-size: 11px; font-weight: 700; transition: transform .16s ease, background .16s ease; }
        .gf-button:hover { background: #275c52; transform: translateY(-2px); }
        .gf-button:disabled { cursor: not-allowed; opacity: .4; transform: none; }
        .gf-button svg { width: 14px; }
        .gf-button-quiet { border-color: transparent; background: transparent; color: var(--gf-muted); }
        .gf-button-quiet:hover { background: #eef0e7; color: var(--gf-forest); }
        .gf-review-layout, .gf-plan-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(250px, .8fr); gap: clamp(25px, 6vw, 75px); }
        .gf-original { position: relative; min-height: 240px; border: 1px solid #c5c9bc; padding: 20px 21px; background: #f6f2e7; }
        .gf-original:before { position: absolute; top: 0; right: 17px; width: 42px; height: 6px; background: var(--gf-apricot); content: ""; }
        .gf-original-label { display: flex; justify-content: space-between; color: #7c837a; font: 9px "DM Mono", monospace; letter-spacing: .1em; text-transform: uppercase; }
        .gf-original h3 { max-width: 24ch; margin: 27px 0 10px; font-size: 16px; letter-spacing: -.03em; }
        .gf-original p { max-width: 41ch; margin: 0; color: #69726b; font: 11px/1.8 "DM Mono", monospace; }
        .gf-original mark { background: var(--gf-sun); color: inherit; }
        .gf-explanation { margin-top: 15px; border-left: 3px solid #78a583; padding: 7px 0 7px 12px; color: var(--gf-forest); font: 500 16px/1.25 Fraunces, serif; }
        .gf-explanation small { display: block; margin-top: 6px; color: #66836e; font: 9px "DM Mono", monospace; letter-spacing: .08em; text-transform: uppercase; }
        .gf-mode { display: flex; gap: 4px; margin: 0 0 18px; padding: 4px; border: 1px solid var(--gf-line); border-radius: 100px; background: #f0efe8; }
        .gf-mode button { flex: 1; border: 0; border-radius: 100px; padding: 8px 9px; background: transparent; color: var(--gf-muted); font-size: 10px; font-weight: 700; }
        .gf-mode button[aria-pressed="true"] { background: var(--gf-forest); color: #f7f3e7; }
        .gf-review-copy p { margin-bottom: 20px; }
        .gf-callout { border: 1px solid #dbb9a9; padding: 13px 14px; background: #fbebe3; color: #7c4c3c; font-size: 11px; line-height: 1.55; }
        .gf-callout strong { display: block; margin-bottom: 5px; color: #9b5137; font-size: 10px; letter-spacing: .08em; text-transform: uppercase; }
        .gf-plan-items { display: grid; gap: 10px; margin-top: 25px; }
        .gf-plan-item { display: grid; grid-template-columns: 27px 1fr; gap: 10px; align-items: start; border-top: 1px solid var(--gf-line); padding-top: 11px; }
        .gf-plan-item > span { display: grid; width: 25px; height: 25px; place-items: center; border: 1px solid #9ab8a0; border-radius: 50%; color: #417258; font: 10px "DM Mono", monospace; }
        .gf-plan-item strong { display: block; margin-bottom: 3px; font-size: 11px; }
        .gf-plan-item p { margin: 0; color: var(--gf-muted); font-size: 10px; line-height: 1.5; }
        .gf-question-card { border: 1px solid #d6c793; padding: 18px; background: #fbf3d6; }
        .gf-question-card .gf-note-label { margin: 0 0 13px; color: #967532; font: 500 9px "DM Mono", monospace; letter-spacing: .12em; text-transform: uppercase; }
        .gf-question-card blockquote { margin: 0; color: #5d5435; font: 500 21px/1.1 Fraunces, serif; letter-spacing: -.04em; }
        .gf-question-card footer { margin-top: 20px; color: #967532; font: 9px "DM Mono", monospace; line-height: 1.5; }
        .gf-done { display: grid; grid-template-columns: 54px 1fr; gap: 17px; align-items: start; }
        .gf-done-mark { display: grid; width: 54px; height: 54px; place-items: center; border-radius: 50%; background: var(--gf-lime); color: var(--gf-forest); }
        .gf-done-mark svg { width: 25px; height: 25px; }
        .gf-done h2 { margin: 0 0 8px; font: 500 28px/1 Fraunces, serif; letter-spacing: -.05em; }
        .gf-done p { max-width: 46ch; margin: 0; color: var(--gf-muted); font-size: 12px; }
        .gf-bottom-note { display: flex; gap: 8px; margin-top: 25px; color: var(--gf-muted); font: 10px "DM Mono", monospace; line-height: 1.5; }
        .gf-bottom-note svg { flex: 0 0 auto; width: 13px; color: #417258; }
        .gf-overlay { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; padding: 20px; background: rgba(23,39,38,.58); }
        .gf-modal { position: relative; width: min(410px, 100%); border: 1px solid var(--gf-line); padding: 28px; background: var(--gf-paper); box-shadow: 12px 12px 0 rgba(217,238,167,.85); }
        .gf-modal-close { position: absolute; top: 14px; right: 14px; display: grid; width: 27px; height: 27px; place-items: center; border: 1px solid var(--gf-line); background: transparent; color: var(--gf-muted); font-size: 17px; line-height: 1; }
        .gf-modal-kicker { margin: 0 0 7px; color: #9b5137; font: 10px "DM Mono", monospace; letter-spacing: .12em; text-transform: uppercase; }
        .gf-modal h2 { max-width: 11ch; margin: 0 0 12px; font: 500 31px/1 Fraunces, serif; letter-spacing: -.05em; }
        .gf-modal p { margin: 0 0 20px; color: var(--gf-muted); font-size: 12px; line-height: 1.6; }
        .gf-field { display: grid; gap: 7px; margin-bottom: 12px; color: var(--gf-muted); font: 10px "DM Mono", monospace; letter-spacing: .08em; text-transform: uppercase; }
        .gf-field input { border: 1px solid #b9c2b8; border-radius: 2px; padding: 11px; outline: none; background: #f3f3eb; color: var(--gf-ink); font: 12px "Plus Jakarta Sans", sans-serif; letter-spacing: 0; text-transform: none; }
        .gf-field input:focus { border-color: #9b5137; box-shadow: 0 0 0 3px rgba(233,167,139,.25); }
        .gf-modal .gf-button { width: 100%; margin-top: 6px; }
        @media (max-width: 790px) {
          .gf-shell { grid-template-columns: 1fr; }
          .gf-rail { min-height: auto; padding: 19px 20px 18px; }
          .gf-rail-kicker { margin-top: 31px; }
          .gf-rail h1 { max-width: 12ch; font-size: 2.4rem; }
          .gf-steps { grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 28px; }
          .gf-step { grid-template-columns: 25px 1fr; gap: 7px; padding: 9px 0 3px; }
          .gf-step:last-child { padding-bottom: 9px; }
          .gf-step-num { width: 24px; height: 24px; font-size: 9px; }
          .gf-step-label { font-size: 10px; }
          .gf-step-detail { display: none; }
          .gf-rail-foot { display: none; }
          .gf-workspace { padding: 18px 17px 32px; }
          .gf-main { margin-top: 42px; }
          .gf-main-head { display: block; margin-bottom: 25px; }
          .gf-main-note { margin-top: 13px; }
          .gf-upload-layout, .gf-review-layout, .gf-plan-layout { grid-template-columns: 1fr; gap: 28px; }
          .gf-side-note { margin-top: 2px; }
        }
        @media (max-width: 480px) {
          .gf-topbar { align-items: start; }
          .gf-breadcrumb { max-width: 17ch; line-height: 1.5; }
          .gf-main-title { font-size: 2.85rem; }
          .gf-card-top { align-items: start; flex-direction: column; gap: 6px; }
          .gf-card-body { padding: 20px 17px; }
          .gf-card-foot { justify-content: stretch; }
          .gf-card-foot .gf-button { flex: 1; }
          .gf-steps { gap: 5px; }
          .gf-step-copy { display: none; }
          .gf-step { display: flex; justify-content: center; }
        }
        @media (prefers-reduced-motion: reduce) {
          .gflow *, .gflow *:before, .gflow *:after { transition-duration: .001ms !important; }
        }
      `}</style>

      <div className="gf-shell">
        <aside className="gf-rail">
          <div className="gf-brand"><span className="gf-brand-mark">+</span><span>Kritrima Budhimata</span></div>
          <p className="gf-rail-kicker">A clearer next step</p>
          <h1>Read it <em>with</em> someone.</h1>
          <div className="gf-steps" aria-label="Report setup steps">
            {stepCopy.map((item, index) => {
              const current = (index + 1) as FlowStep;
              return (
                <button
                  className={`gf-step ${step === current ? "is-active" : ""}`}
                  key={item.number}
                  type="button"
                  onClick={() => setStep(current)}
                  aria-current={step === current ? "step" : undefined}
                >
                  <span className="gf-step-num">{item.number}</span>
                  <span className="gf-step-copy"><span className="gf-step-label">{item.label}</span><span className="gf-step-detail">{item.detail}</span></span>
                </button>
              );
            })}
          </div>
          <div className="gf-rail-foot"><MarkIcon kind="lock" /> Private by default</div>
        </aside>

        <section className="gf-workspace">
          <header className="gf-topbar">
            <span className="gf-breadcrumb">Patient view / new explanation</span>
            <div className="gf-top-actions">
              {signedIn ? <span className="gf-account">{email || "saved account"}</span> : <button className="gf-signin" type="button" onClick={() => setShowSignIn(true)}>Sign in</button>}
            </div>
          </header>

          <div className="gf-main">
            <div className="gf-main-head">
              <div>
                <p className="gf-main-kicker">Step {String(step).padStart(2, "0")} / three minute start</p>
                <h2 className="gf-main-title">{step === 1 ? <>Start with <em>the page.</em></> : step === 2 ? <>Keep the words. <em>Lose the fog.</em></> : <>Leave with <em>better questions.</em></>}</h2>
              </div>
              <p className="gf-main-note">{step === 1 ? "No account or medical vocabulary needed. We will stay beside the original report the whole way." : step === 2 ? "Nothing is hidden or rewritten. The meaning simply gets a seat next to the specialist language." : "A short, ranked set of questions you can carry into the next conversation."}</p>
            </div>

            <section className="gf-card" aria-live="polite">
              <div className="gf-card-top"><span>{step === 1 ? "Bring your report" : step === 2 ? "A two-column reading" : "Your appointment brief"}</span><span className="gf-status">{hasSaved ? "Saved to your account" : "Ready when you are"}</span></div>

              {step === 1 && (
                <div className="gf-card-body">
                  <div className="gf-upload-layout">
                    <div className="gf-upload-copy">
                      <h2>What would you like help reading?</h2>
                      <p>Upload the report that raised the question. A PDF, scan, or phone photo all work.</p>
                      <label className="gf-drop">
                        <input type="file" accept=".pdf,image/*" onChange={(event) => chooseFile(event.target.files?.[0]?.name || "")} />
                        <span>
                          <span className="gf-drop-mark"><MarkIcon kind="arrow" /></span>
                          <strong>{fileName || "Choose a report"}</strong>
                          <span>{fileName ? "Ready to check the page" : "Drop it here, or browse your device"}</span>
                          {fileName && <span className="gf-file-chip"><MarkIcon /> {fileName}</span>}
                        </span>
                      </label>
                    </div>
                    <div className="gf-side-note">
                      <p className="gf-note-label">A small promise</p>
                      <h3>Your original report never disappears behind a summary.</h3>
                      <p>We show the words your care team wrote, then build a plain-language layer beside them.</p>
                      <ul className="gf-trust-list">
                        <li><MarkIcon kind="check" /> PDF, scan, or phone photo</li>
                        <li><MarkIcon kind="check" /> Encrypted while stored</li>
                        <li><MarkIcon kind="check" /> Delete it whenever you want</li>
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="gf-card-body">
                  <div className="gf-review-layout">
                    <div className="gf-original">
                      <div className="gf-original-label"><span>{fileName || "Sample pathology report"}</span><span>page 01 / 02</span></div>
                      <h3>The immune system found it. Then it lost the thread.</h3>
                      <p>IHC: ER+, PR−, <mark>HER2 amplified</mark>. TILs present at margins. <mark>PD-L1 score 40%</mark>.</p>
                      <div className="gf-explanation">A growth switch is stuck on. There are medicines that can put the brake back on.<small>Plain language / report-linked</small></div>
                    </div>
                    <div className="gf-review-copy">
                      <div className="gf-mode" role="group" aria-label="Explanation mode">
                        <button type="button" aria-pressed={mode === "plain"} onClick={() => setMode("plain")}>Written for me</button>
                        <button type="button" aria-pressed={mode === "clinical"} onClick={() => setMode("clinical")}>For my doctor</button>
                      </div>
                      <h2>{mode === "plain" ? "A sentence you can hold on to." : "A sentence your doctor can build on."}</h2>
                      <p>{mode === "plain" ? "The report describes a signal that is helping the growth continue. Your care team can talk through medicines that may block that signal." : "The profile indicates HER2 amplification with PD-L1 expression and tumour-infiltrating lymphocytes at the margins — useful context for treatment discussion."}</p>
                      <div className="gf-callout"><strong>Keep this in view</strong>{mode === "plain" ? "The highlighted phrases are still the report’s language. Tap them in the full explanation to see definitions and context." : "The original terminology and evidence remain attached so the clinical conversation can start from the same page."}</div>
                    </div>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="gf-card-body">
                  {hasSaved ? (
                    <div className="gf-done">
                      <span className="gf-done-mark"><MarkIcon /></span>
                      <div><h2>Your brief is ready.</h2><p>Keep these questions close for your next visit. We saved the explanation beside your report.</p></div>
                    </div>
                  ) : (
                    <div className="gf-plan-layout">
                      <div className="gf-plan-copy">
                        <h2>Turn understanding into a starting point.</h2>
                        <p>We pull the most useful follow-ups from the findings — not a generic checklist.</p>
                        <div className="gf-plan-items">
                          <div className="gf-plan-item"><span>01</span><div><strong>What does HER2 amplified mean for my options?</strong><p>Connect the report phrase to the next treatment conversation.</p></div></div>
                          <div className="gf-plan-item"><span>02</span><div><strong>Which result should we watch first?</strong><p>Make room for priorities, not every number at once.</p></div></div>
                        </div>
                      </div>
                      <div className="gf-question-card"><p className="gf-note-label">The question to bring</p><blockquote>“Which part of this report changes what we do next?”</blockquote><footer>Save this brief, or start over with another page.</footer></div>
                    </div>
                  )}
                </div>
              )}

              <footer className="gf-card-foot">
                {step > 1 && <button className="gf-button gf-button-quiet" type="button" onClick={() => setStep((step - 1) as FlowStep)}>Back</button>}
                {(step === 1 || step === 2) && <button className="gf-button" type="button" disabled={step === 1 && !fileName} onClick={moveForward}>{step === 1 ? "Check the page" : "Build my questions"} <MarkIcon kind="arrow" /></button>}
                {step === 3 && !hasSaved && <button className="gf-button" type="button" onClick={moveForward}>Save my brief <MarkIcon kind="check" /></button>}
                {step === 3 && hasSaved && <button className="gf-button gf-button-quiet" type="button" onClick={resetFlow}>Start with another report</button>}
              </footer>
            </section>
            <div className="gf-bottom-note"><MarkIcon kind="spark" /> This is an explanation, not a diagnosis. Your medical team remains the place for decisions.</div>
          </div>
        </section>
      </div>

      {showSignIn && (
        <div className="gf-overlay" role="dialog" aria-modal="true" aria-label="Sign in">
          <section className="gf-modal">
            <button className="gf-modal-close" type="button" aria-label="Close sign in" onClick={() => setShowSignIn(false)}>×</button>
            <p className="gf-modal-kicker">Welcome back</p>
            <h2>Keep your explanations together.</h2>
            <p>Sign in to return to saved reports and appointment briefs.</p>
            <label className="gf-field">Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
            <label className="gf-field">Password<input type="password" placeholder="Your password" /></label>
            <button className="gf-button" type="button" onClick={() => { setSignedIn(true); setShowSignIn(false); }}>Sign in <MarkIcon kind="arrow" /></button>
          </section>
        </div>
      )}
    </main>
  );
}

export default LandingGuidedFlow;