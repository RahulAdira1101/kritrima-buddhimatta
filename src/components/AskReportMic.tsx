import { privacyFetch as fetch } from '../privacy/client';
// Voice Q&A — microphone control next to the Visual Overview's Read Aloud
// button. Lets the patient ask a question out loud and hear an answer
// grounded strictly in this report's own findings (server enforces that —
// see POST /api/ask-report). New file, touches nothing else.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Mic, Square, Loader2, Volume2, X, Send } from 'lucide-react';
import type { Finding } from './LandingPage';
import { resolveLanguage } from '../narration/languageCodes';
import { isSpeechRecognitionSupported } from '../narration/support';

export interface AskReportMicHandle {
  /** Stops whatever this control is currently speaking, without touching listening state. */
  stopSpeaking: () => void;
}

interface AskReportMicProps {
  findings: Finding[];
  /** Language the report itself is in (code like 'hi' or a display label) —
   *  drives both the mic's speech-recognition language and the language the
   *  answer is generated/spoken in. Defaults to English when omitted. */
  language?: string;
  /** Called right before this control starts speaking its answer, so any
   *  other read-aloud player already active on the page can stop first —
   *  the browser only ever plays one utterance at a time regardless. */
  onBeforeSpeak?: () => void;
}

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

const AskReportMic = forwardRef<AskReportMicHandle, AskReportMicProps>(function AskReportMic(
  { findings, language, onBeforeSpeak },
  ref,
) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [typedQuestion, setTypedQuestion] = useState('');
  const recognitionRef = useRef<any>(null);
  // Findings drift as translation/unlock state changes; keep a live ref so an
  // in-flight recognition callback always sends the current set, not a stale
  // closure captured when the mic was clicked.
  const findingsRef = useRef(findings);
  findingsRef.current = findings;
  // Same idea for language — the report page's language dropdown can change
  // after this control is mounted.
  const languageRef = useRef(language);
  languageRef.current = language;

  useImperativeHandle(ref, () => ({
    stopSpeaking: () => {
      window.speechSynthesis.cancel();
      setPhase((p) => (p === 'speaking' ? 'idle' : p));
    },
  }));

  useEffect(
    () => () => {
      recognitionRef.current?.stop();
      window.speechSynthesis.cancel();
    },
    [],
  );

  async function askQuestion(text: string) {
    setPhase('thinking');
    setAnswer('');
    try {
      const languageInfo = resolveLanguage(languageRef.current);
      const res = await fetch('/api/ask-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: text,
          language: languageInfo.label,
          findings: findingsRef.current.map((f) => ({
            parameter: f.parameter,
            value: f.value,
            normalRange: f.normalRange,
            status: f.status,
            explanation: f.explanation,
          })),
        }),
      });
      const data = await res.json();
      // The endpoint is rate-limited server-side (20 questions/10 min per
      // account) to prevent AI-cost abuse; surface that specific reason
      // instead of the generic fallback so a rate-limited patient isn't
      // told to "try again" as if it were a transient AI failure.
      const responseText: string =
        data.response || (res.status === 429 && data.error) || "I couldn't answer that right now — please try again.";
      setAnswer(responseText);
      onBeforeSpeak?.();
      window.speechSynthesis.cancel();
      setPhase('speaking');
      const utterance = new SpeechSynthesisUtterance(responseText);
      utterance.lang = languageInfo.bcp47;
      utterance.rate = 0.95;
      utterance.onend = () => setPhase('idle');
      utterance.onerror = () => setPhase('idle');
      window.speechSynthesis.speak(utterance);
    } catch {
      setAnswer("I couldn't reach the server to answer that — please check your connection and try again.");
      setPhase('error');
    }
  }

  function startListening() {
    const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) return;
    window.speechSynthesis.cancel();
    setQuestion('');
    setAnswer('');
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = resolveLanguage(languageRef.current).bcp47;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setPhase('listening');
    recognition.onresult = (event: any) => {
      const transcript: string = event.results?.[0]?.[0]?.transcript ?? '';
      setQuestion(transcript);
      if (transcript.trim()) askQuestion(transcript.trim());
      else setPhase('idle');
    };
    recognition.onerror = () => setPhase('error');
    recognition.onend = () => {
      // Nothing fired onresult (e.g. silence timeout) — fall back to idle
      // instead of the button sticking on "Listening…" forever.
      setPhase((p) => (p === 'listening' ? 'idle' : p));
    };
    recognitionRef.current = recognition;
    recognition.start();
  }

  function resetConversation() {
    recognitionRef.current?.stop();
    window.speechSynthesis.cancel();
    setQuestion('');
    setAnswer('');
    setTypedQuestion('');
    setPhase('idle');
  }

  function handleClick() {
    if (phase === 'listening') {
      recognitionRef.current?.stop();
      setPhase('idle');
    } else if (phase === 'speaking') {
      window.speechSynthesis.cancel();
      setPhase('idle');
    } else {
      startListening();
    }
  }

  function handleTextSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = typedQuestion.trim();
    if (!text || phase === 'thinking') return;
    window.speechSynthesis.cancel();
    setQuestion(text);
    setAnswer('');
    setTypedQuestion('');
    askQuestion(text);
  }

  const label =
    phase === 'listening' ? 'Listening…' : phase === 'thinking' ? 'Thinking…' : phase === 'speaking' ? 'Answering…' : 'Ask a question';

  return (
    <div>
      {isSpeechRecognitionSupported ? (
        <button
          type="button"
          onClick={handleClick}
          disabled={phase === 'thinking'}
          data-testid="button-ask-report-mic"
          className={`flex items-center gap-1.5 h-[34px] px-3.5 rounded-full border text-xs font-semibold transition-colors ${
            phase === 'listening'
              ? 'border-clinical-urgent bg-clinical-urgent/10 text-clinical-urgent-deep'
              : 'border-clinical-border bg-clinical-surface text-clinical-primary hover:bg-clinical-bg'
          }`}
        >
          {phase === 'thinking' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : phase === 'listening' ? (
            <Square className="w-3.5 h-3.5" />
          ) : (
            <Mic className="w-3.5 h-3.5" />
          )}
          {label}
        </button>
      ) : (
        <form onSubmit={handleTextSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            value={typedQuestion}
            onChange={(e) => setTypedQuestion(e.target.value)}
            disabled={phase === 'thinking'}
            placeholder="Ask a question about your report…"
            aria-label="Ask a question about your report"
            data-testid="input-ask-report-text"
            className="h-[34px] px-3 rounded-full border border-clinical-border bg-clinical-surface text-xs text-clinical-ink placeholder:text-clinical-muted focus:outline-none focus:ring-1 focus:ring-clinical-primary w-56"
          />
          <button
            type="submit"
            disabled={phase === 'thinking' || !typedQuestion.trim()}
            data-testid="button-ask-report-text-submit"
            className="flex items-center gap-1.5 h-[34px] px-3.5 rounded-full border border-clinical-border bg-clinical-surface text-xs font-semibold text-clinical-primary hover:bg-clinical-bg transition-colors disabled:opacity-50"
          >
            {phase === 'thinking' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {phase === 'thinking' ? 'Thinking…' : 'Ask'}
          </button>
        </form>
      )}

      {(question || answer) && (
        <div className="relative flex flex-col gap-1.5 bg-clinical-normal/10 rounded-xl px-3 py-2 pr-8 mt-2.5 max-w-md">
          <button
            type="button"
            onClick={resetConversation}
            aria-label="Close answer and ask a new question"
            data-testid="button-ask-report-mic-close"
            className="absolute top-1.5 right-1.5 p-1 rounded-full text-clinical-muted hover:text-clinical-ink hover:bg-clinical-surface transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          {question && (
            <p className="text-[11.5px] text-clinical-muted m-0">
              <span className="font-semibold">You asked:</span> "{question}"
            </p>
          )}
          {answer && (
            <p className="text-[12.5px] text-clinical-ink m-0 flex items-start gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-clinical-primary flex-shrink-0 mt-0.5" />
              <span>{answer}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
});

export default AskReportMic;
