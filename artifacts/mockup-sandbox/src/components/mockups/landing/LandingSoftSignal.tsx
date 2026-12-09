import { useState } from "react";
import "./LandingSoftSignal.css";

type Modal = "upload" | "signin" | null;
type ReadingMode = "patient" | "clinical";

const words = ["WE CARE", "PLAIN LANGUAGE", "YOUR REPORT", "BETTER QUESTIONS", "WE CARE", "PLAIN LANGUAGE", "YOUR REPORT"];

function Arrow() {
  return <span aria-hidden="true">↗</span>;
}

export function LandingSoftSignal() {
  const [modal, setModal] = useState<Modal>(null);
  const [mode, setMode] = useState<ReadingMode>("patient");
  const [fileName, setFileName] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const openUpload = () => {
    setSubmitted(false);
    setModal("upload");
  };

  return (
    <main className="lss">
      <nav className="lss-nav">
        <a className="lss-brand" href="#lss-top" aria-label="Kritrima Budhimata home">
          <span className="lss-brand-mark"><span>+</span></span>
          Kritrima Budhimata
        </a>
        <div className="lss-nav-links">
          <a href="#lss-gap">The gap</a>
          <a href="#lss-process">How it works</a>
          <a href="#lss-control">Your data</a>
          <button className="lss-plain" type="button" onClick={() => setModal("signin")}>Sign in</button>
          <button className="lss-btn lss-btn-primary" type="button" onClick={openUpload}>Upload a report <Arrow /></button>
        </div>
      </nav>

      <header id="lss-top" className="lss-hero">
        <div className="lss-wrap lss-hero-grid">
          <div>
            <p className="lss-kicker">For patients, not paperwork</p>
            <h1>Read the page about <em>your body.</em></h1>
            <p className="lss-hero-copy">Kritrima Budhimata turns a specialist report into a clear explanation of what is happening, why it started, and what to ask next.</p>
            <div className="lss-hero-actions">
              <button className="lss-btn lss-btn-primary" type="button" onClick={openUpload}>Bring your report <Arrow /></button>
              <a className="lss-btn lss-btn-outline" href="#lss-process">See the four steps</a>
            </div>
            <div className="lss-proof" aria-label="Product promises">
              <span><i>✓</i> PDF, scan, or photo</span>
              <span><i>✓</i> Plain language first</span>
              <span><i>✓</i> Your data stays yours</span>
            </div>
          </div>

          <section className="lss-translator" aria-label="Sample report translation">
            <div className="lss-translator-top">
              <span>Live translation / sample 01</span>
              <span className="lss-dots" aria-hidden="true"><i /><i /><i /></span>
            </div>
            <div className="lss-toggle" role="group" aria-label="Translation reading mode">
              <button type="button" aria-pressed={mode === "patient"} onClick={() => setMode("patient")}>Written for me</button>
              <button type="button" aria-pressed={mode === "clinical"} onClick={() => setMode("clinical")}>Written for my doctor</button>
            </div>
            {mode === "patient" ? (
              <div className="lss-report">
                <div className="lss-report-label"><span>Report says</span><span>01 / 02</span></div>
                <h3>The immune system found it. Then it lost the thread.</h3>
                <p>IHC: ER+, PR−, <mark>HER2 amplified</mark>. TILs present at margins. <mark>PD-L1 score 40%</mark>.</p>
                <div className="lss-meaning">A growth switch is stuck on. There are medicines that can put the brake back on.<span>What it means / in words you can use</span></div>
              </div>
            ) : (
              <div className="lss-report">
                <div className="lss-report-label"><span>Clinician view</span><span>01 / 02</span></div>
                <h3>Mechanism, not just measurement.</h3>
                <p>PD-L1 upregulation with TILs at the tumour margins suggests adaptive immune resistance and a potentially actionable checkpoint window.</p>
                <div className="lss-meaning">Bring the original term to the appointment. Bring the plain sentence too.<span>Evidence-linked / report language retained</span></div>
              </div>
            )}
          </section>
        </div>
      </header>

      <div className="lss-marquee" aria-hidden="true">
        <div className="lss-marquee-track">{words.map((word, index) => <span key={`${word}-${index}`}>{word}</span>)}</div>
      </div>

      <section id="lss-gap" className="lss-section">
        <div className="lss-wrap lss-gap-grid">
          <div className="lss-poster">
            <small>Found sign / unedited</small>
            <strong>Care is a verb.</strong>
            <em>So is understanding.</em>
          </div>
          <div>
            <p className="lss-eyebrow">The gap</p>
            <h2>The information was always there. <strong>The understanding wasn’t.</strong></h2>
            <p className="lss-lede">A pathology report is written by a specialist, for a specialist. Nothing was hidden from you — but nobody translated it either. We make the page you are holding usable before your next appointment.</p>
            <div className="lss-stat-row">
              <div className="lss-stat"><b>9 in 10</b><span>Adults struggle with health literacy</span></div>
              <div className="lss-stat"><b>01 page</b><span>Can become a better conversation</span></div>
            </div>
          </div>
        </div>
      </section>

      <section id="lss-process" className="lss-section lss-process">
        <div className="lss-wrap">
          <div className="lss-process-head">
            <div><p className="lss-eyebrow">How it works</p><h2>Four steps. No jargon left standing.</h2></div>
            <p className="lss-process-note">The original words stay visible. The explanation sits beside them, so you can ask about both.</p>
          </div>
          <div className="lss-process-grid">
            {[
              ["01", "Upload", "A PDF, scan, or phone photo is enough.", "About ten seconds."],
              ["02", "Understand", "Every unfamiliar term gets a plain sentence.", "Nothing gets dumbed down."],
              ["03", "Connect", "See how findings fit together as a story.", "This is the part nobody explains."],
              ["04", "Prepare", "Take ranked questions into your next visit.", "Walk in with a starting point."],
            ].map(([number, title, body, note]) => (
              <article className="lss-step" key={number}>
                <span className="lss-step-num">Step {number}</span>
                <h3>{title}</h3>
                <p>{body}</p>
                <em>{note}</em>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="lss-control" className="lss-section lss-control">
        <div className="lss-wrap lss-control-grid">
          <div>
            <p className="lss-eyebrow">Your data</p>
            <h2>We want care, <strong>not control.</strong></h2>
            <p className="lss-lede">A medical report is the most personal document you own. You decide what is stored, shared, or deleted.</p>
            <div className="lss-checks">
              <div className="lss-check"><i>1</i><p><b>Delete at any moment</b>One tap removes the report and the explanation derived from it.</p></div>
              <div className="lss-check"><i>2</i><p><b>Encrypted at rest</b>Your health data is protected in the database.</p></div>
              <div className="lss-check"><i>3</i><p><b>Never sold, never trained on</b>Your report is not an advertising asset.</p></div>
            </div>
          </div>
          <div className="lss-data-card" aria-label="Data controls preview">
            <header><span>Report controls</span><span>Private</span></header>
            <div className="lss-lines">
              <div className="lss-line"><span>Breast pathology / 24 Aug</span><b>Stored</b></div>
              <div className="lss-line"><span>Plain-language summary</span><b>Yours</b></div>
              <div className="lss-line"><span>Share with care team</span><b>Off</b></div>
            </div>
            <footer>Change your mind later. The controls are part of the product, not a footnote.</footer>
          </div>
        </div>
      </section>

      <section className="lss-close">
        <div className="lss-wrap lss-close-inner">
          <p className="lss-eyebrow">For the people</p>
          <h2>Bring the page you <strong>couldn’t read.</strong></h2>
          <p>Get an explanation you can hold on to — for yourself, or for someone you are trying to help.</p>
          <div className="lss-hero-actions"><button className="lss-btn lss-btn-light" type="button" onClick={openUpload}>Upload a report <Arrow /></button><a className="lss-btn lss-btn-outline" style={{ borderColor: "var(--lss-paper)", color: "var(--lss-paper)" }} href="#lss-top">Back to top</a></div>
          <aside className="lss-disclaimer">Kritrima Budhimata helps you understand a report and prepare better questions. It does not diagnose or replace your medical team.</aside>
        </div>
      </section>

      <footer className="lss-footer"><strong>Kritrima Budhimata</strong><span>Simplifying healthcare with intelligence / made for better conversations</span></footer>

      {modal && (
        <div className="lss-overlay" role="dialog" aria-modal="true" aria-label={modal === "upload" ? "Upload your report" : "Sign in"}>
          <section className="lss-modal">
            <button className="lss-modal-close" type="button" onClick={() => setModal(null)} aria-label="Close dialog">×</button>
            {modal === "upload" ? (
              submitted ? (
                <>
                  <p className="lss-eyebrow">Ready when you are</p>
                  <h2>Your report is in good hands.</h2>
                  <p>This preview is wired for the next step. In the full app, your file moves into the secure analysis flow.</p>
                  <button className="lss-btn lss-btn-primary" type="button" onClick={() => setModal(null)}>Done <Arrow /></button>
                </>
              ) : (
                <>
                  <p className="lss-eyebrow">Step 01 / your report</p>
                  <h2>Bring the page you need help reading.</h2>
                  <p>PDF, scan, or phone photo — choose the report and we will take it from there.</p>
                  <label className="lss-file">
                    <input hidden type="file" accept=".pdf,image/*" onChange={(event) => setFileName(event.target.files?.[0]?.name || "")} />
                    <strong>{fileName || "Choose a report"}</strong>
                    <span>{fileName ? "Ready to continue" : "Drop it here or browse your device"}</span>
                  </label>
                  <button className="lss-btn lss-btn-primary" type="button" disabled={!fileName} onClick={() => setSubmitted(true)} style={{ opacity: fileName ? 1 : .52 }}>Continue <Arrow /></button>
                </>
              )
            ) : (
              <>
                <p className="lss-eyebrow">Welcome back</p>
                <h2>Sign in to your reports.</h2>
                <p>Access your saved explanations and questions in one place.</p>
                <label className="lss-eyebrow" htmlFor="lss-email">Email address</label>
                <input id="lss-email" className="lss-input" type="email" placeholder="you@example.com" />
                <label className="lss-eyebrow" htmlFor="lss-password">Password</label>
                <input id="lss-password" className="lss-input" type="password" placeholder="Your password" />
                <button className="lss-btn lss-btn-primary" type="button" onClick={() => setModal(null)}>Sign in <Arrow /></button>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

export default LandingSoftSignal;