import { useState } from "react";
import "./LandingRefined.css";

type Modal = "upload" | "signin" | null;
type ReadingMode = "patient" | "clinical";

const words = ["WE CARE", "PLAIN LANGUAGE", "YOUR REPORT", "BETTER QUESTIONS", "WE CARE", "PLAIN LANGUAGE", "YOUR REPORT"];

function Arrow() {
  return <span aria-hidden="true">→</span>;
}

export function LandingRefined() {
  const [modal, setModal] = useState<Modal>(null);
  const [mode, setMode] = useState<ReadingMode>("patient");
  const [fileName, setFileName] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const openUpload = () => {
    setSubmitted(false);
    setModal("upload");
  };

  const closeModal = () => setModal(null);

  return (
    <main className="kbv">
      <nav className="kbv-nav">
        <a className="kbv-brand" href="#top" aria-label="Kritrima Budhimata home">
          <span className="kbv-brand-mark">+</span>
          Kritrima Budhimata
        </a>
        <div className="kbv-nav-links">
          <a href="#gap">The gap</a>
          <a href="#process">How it works</a>
          <a href="#control">Your data</a>
          <button className="kbv-nav-plain" type="button" onClick={() => setModal("signin")}>Sign in</button>
          <button className="kbv-btn kbv-btn-green" type="button" onClick={openUpload}>Upload a report <Arrow /></button>
        </div>
      </nav>

      <header id="top" className="kbv-hero">
        <div className="kbv-wrap kbv-hero-grid">
          <div>
            <p className="kbv-kicker">For patients, not paperwork</p>
            <h1>Read the page about <em>your body.</em></h1>
            <p className="kbv-hero-copy">Kritrima Budhimata turns a specialist report into a clear explanation of what is happening, why it started, and what to ask next.</p>
            <div className="kbv-hero-actions">
              <button className="kbv-btn kbv-btn-green" type="button" onClick={openUpload}>Bring your report <Arrow /></button>
              <a className="kbv-btn kbv-btn-outline" href="#process">See the four steps</a>
            </div>
            <div className="kbv-proof" aria-label="Product promises">
              <span><i>✓</i> PDF, scan, or photo</span>
              <span><i>✓</i> Plain language first</span>
              <span><i>✓</i> Your data stays yours</span>
            </div>
          </div>

          <section className="kbv-translator" aria-label="Sample report translation">
            <div className="kbv-translator-top">
              <span>Live translation / sample 01</span>
              <span className="kbv-dots" aria-hidden="true"><i /><i /><i /></span>
            </div>
            <div className="kbv-toggle" role="group" aria-label="Translation reading mode">
              <button type="button" aria-pressed={mode === "patient"} onClick={() => setMode("patient")}>Written for me</button>
              <button type="button" aria-pressed={mode === "clinical"} onClick={() => setMode("clinical")}>Written for my doctor</button>
            </div>
            {mode === "patient" ? (
              <div className="kbv-report">
                <div className="kbv-report-label"><span>Report says</span><span>01 / 02</span></div>
                <h3>The immune system found it. Then it lost the thread.</h3>
                <p>IHC: ER+, PR−, <mark>HER2 amplified</mark>. TILs present at margins. <mark>PD-L1 score 40%</mark>.</p>
                <div className="kbv-meaning">A growth switch is stuck on. There are medicines that can put the brake back on.<span>What it means / in words you can use</span></div>
              </div>
            ) : (
              <div className="kbv-report">
                <div className="kbv-report-label"><span>Clinician view</span><span>01 / 02</span></div>
                <h3>Mechanism, not just measurement.</h3>
                <p>PD-L1 upregulation with TILs at the tumour margins suggests adaptive immune resistance and a potentially actionable checkpoint window.</p>
                <div className="kbv-meaning">Bring the original term to the appointment. Bring the plain sentence too.<span>Evidence-linked / report language retained</span></div>
              </div>
            )}
          </section>
        </div>
      </header>

      <div className="kbv-marquee" aria-hidden="true">
        <div className="kbv-marquee-track">{words.map((word, index) => <span key={`${word}-${index}`}>{word}</span>)}</div>
      </div>

      <section id="gap" className="kbv-section">
        <div className="kbv-wrap kbv-gap-grid">
          <div className="kbv-poster">
            <small>Found sign / unedited</small>
            <strong>Care is a verb.</strong>
            <em>So is understanding.</em>
          </div>
          <div>
            <p className="kbv-eyebrow">The gap</p>
            <h2>The information was always there. <strong>The understanding wasn’t.</strong></h2>
            <p className="kbv-lede">A pathology report is written by a specialist, for a specialist. Nothing was hidden from you — but nobody translated it either. We make the page you are holding usable before your next appointment.</p>
            <div className="kbv-stat-row">
              <div className="kbv-stat"><b>9 in 10</b><span>Adults struggle with health literacy</span></div>
              <div className="kbv-stat"><b>01 page</b><span>Can become a better conversation</span></div>
            </div>
          </div>
        </div>
      </section>

      <section id="process" className="kbv-section kbv-process">
        <div className="kbv-wrap">
          <div className="kbv-process-head">
            <div><p className="kbv-eyebrow">How it works</p><h2>Four steps. No jargon left standing.</h2></div>
            <p className="kbv-process-note">The original words stay visible. The explanation sits beside them, so you can ask about both.</p>
          </div>
          <div className="kbv-process-grid">
            {[
              ["01", "Upload", "A PDF, scan, or phone photo is enough.", "About ten seconds."],
              ["02", "Understand", "Every unfamiliar term gets a plain sentence.", "Nothing gets dumbed down."],
              ["03", "Connect", "See how findings fit together as a story.", "This is the part nobody explains."],
              ["04", "Prepare", "Take ranked questions into your next visit.", "Walk in with a starting point."],
            ].map(([number, title, body, note]) => (
              <article className="kbv-step" key={number}>
                <span className="kbv-step-num">Step {number}</span>
                <h3>{title}</h3>
                <p>{body}</p>
                <em>{note}</em>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="control" className="kbv-section kbv-control">
        <div className="kbv-wrap kbv-control-grid">
          <div>
            <p className="kbv-eyebrow">Your data</p>
            <h2>We want care, not control.</h2>
            <p className="kbv-lede">A medical report is the most personal document you own. You decide what is stored, shared, or deleted.</p>
            <div className="kbv-checks">
              <div className="kbv-check"><i>1</i><p><b>Delete at any moment</b>One tap removes the report and the explanation derived from it.</p></div>
              <div className="kbv-check"><i>2</i><p><b>Encrypted at rest</b>Your health data is protected in the database.</p></div>
              <div className="kbv-check"><i>3</i><p><b>Never sold, never trained on</b>Your report is not an advertising asset.</p></div>
            </div>
          </div>
          <div className="kbv-data-card" aria-label="Data controls preview">
            <header><span>Report controls</span><span>Private</span></header>
            <div className="kbv-lines">
              <div className="kbv-line"><span>Breast pathology / 24 Aug</span><b>Stored</b></div>
              <div className="kbv-line"><span>Plain-language summary</span><b>Yours</b></div>
              <div className="kbv-line"><span>Share with care team</span><b>Off</b></div>
            </div>
            <footer>Change your mind later. The controls are part of the product, not a footnote.</footer>
          </div>
        </div>
      </section>

      <section className="kbv-close">
        <div className="kbv-wrap kbv-close-inner">
          <p className="kbv-eyebrow">For the people</p>
          <h2>Bring the page you <strong>couldn’t read.</strong></h2>
          <p>Get an explanation you can hold on to — for yourself, or for someone you are trying to help.</p>
          <div className="kbv-hero-actions"><button className="kbv-btn kbv-btn-light" type="button" onClick={openUpload}>Upload a report <Arrow /></button><a className="kbv-btn kbv-btn-outline" style={{ borderColor: "var(--paper)", color: "var(--paper)" }} href="#top">Back to top</a></div>
          <aside className="kbv-disclaimer">Kritrima Budhimata helps you understand a report and prepare better questions. It does not diagnose or replace your medical team.</aside>
        </div>
      </section>

      <footer className="kbv-footer"><strong>Kritrima Budhimata</strong><span>Simplifying healthcare with intelligence / made for better conversations</span></footer>

      {modal && (
        <div className="kbv-overlay" role="dialog" aria-modal="true" aria-label={modal === "upload" ? "Upload your report" : "Sign in"}>
          <section className="kbv-modal">
            <button className="kbv-modal-close" type="button" onClick={closeModal} aria-label="Close dialog">×</button>
            {modal === "upload" ? (
              submitted ? (
                <><p className="kbv-eyebrow">Ready when you are</p><h2>Your report is in good hands.</h2><p>This preview is wired for the next step. In the full app, your file moves into the secure analysis flow.</p><button className="kbv-btn kbv-btn-green" type="button" onClick={closeModal}>Done <Arrow /></button></>
              ) : (
                <><p className="kbv-eyebrow">Step 01 / your report</p><h2>Bring the page you need help reading.</h2><p>PDF, scan, or phone photo — choose the report and we will take it from there.</p><label className="kbv-file"><input hidden type="file" accept=".pdf,image/*" onChange={(event) => setFileName(event.target.files?.[0]?.name || "")} /><strong>{fileName || "Choose a report"}</strong><span>{fileName ? "Ready to continue" : "Drop it here or browse your device"}</span></label><button className="kbv-btn kbv-btn-green" type="button" disabled={!fileName} onClick={() => setSubmitted(true)} style={{ opacity: fileName ? 1 : .55 }}>Continue <Arrow /></button></>
              )
            ) : (
              <><p className="kbv-eyebrow">Welcome back</p><h2>Sign in to your reports.</h2><p>Access your saved explanations and questions in one place.</p><label className="kbv-eyebrow" htmlFor="kbv-email">Email address</label><input id="kbv-email" className="kbv-input" type="email" placeholder="you@example.com" /><label className="kbv-eyebrow" htmlFor="kbv-password">Password</label><input id="kbv-password" className="kbv-input" type="password" placeholder="Your password" /><button className="kbv-btn kbv-btn-green" type="button" onClick={closeModal}>Sign in <Arrow /></button></>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

export default LandingRefined;