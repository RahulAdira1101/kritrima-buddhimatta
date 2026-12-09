import { useEffect, useRef, useState } from 'react';
import { privacyFetch as fetch } from '../privacy/client';
import type { Finding } from '../components/LandingPage';

export interface TranslatedUI {
  analysisOverview: string;
  keyInsightsTitle: string;
  summary: string;
  normal: string;
  needsAttention: string;
  critical: string;
  clickToFilter: string;
  clearFilter: string;
  detailedAnalysis: string;
  noResults: string;
  yourValue: string;
  normalRange: string;
  visualAnalysis: string;
  precautions: string;
  dietary: string;
  fullDietChart: string;
  risks: string;
  futureOutlook: string;
  generatingAnalysis: string;
  showMore: string;
  showLess: string;
  whyHappens: string;
  recommendedConsultation: string;
  referredByDoctor: string;
  signOut: string;
  patient: string;
  age: string;
  lab: string;
  reportDate: string;
  analysisDate: string;
  referredBy: string;
  aiAccuracy: string;
  accuracy: string;
  results: string;
  backToEnglish: string;
  reportNowIn: string;
}

export interface TranslatedContent {
  overviewSubtitle: string;
  keyInsights: string[];
  ui?: TranslatedUI;
  // True when one or more chunks of this translation failed and fell back
  // to their original English text rather than failing the whole report.
  translationIncomplete?: boolean;
  findings: Array<{
    id: string;
    explanation: string;
    cause: string;
    precautions: string[];
    diet: string[];
    risks: string[];
    futureAnalysis: string;
  }>;
}

export interface ReportTranslationRequest {
  findings: Finding[];
  keyInsights: string[];
  overviewSubtitle: string;
  targetLanguageLabel: string;
}

const POLL_INTERVAL_MS = 1200;
const MAX_POLLS = 30; // ~36s ceiling before surfacing a timeout to the user

/**
 * Encapsulates the language-switcher translation state machine used by
 * ResultsPage, isolated from JSX/UI-disabled-state concerns so its
 * stale-response / reset guards can be unit-tested directly without fighting
 * the (intentionally) disabled language button during an in-flight request.
 */
export function useReportTranslation(initialLang: string) {
  const [selectedLang, setSelectedLang] = useState<string>(initialLang);
  const [translatedContent, setTranslatedContent] = useState<TranslatedContent | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [translateError, setTranslateError] = useState('');

  // Monotonically-increasing counter used to discard stale translate responses.
  // Each call to translateReport captures the current value; if the value has
  // changed by the time the response arrives, a newer translation (or a
  // reset to English) has already superseded it, and the stale result is
  // silently discarded.
  const translateGenRef = useRef(0);

  // Tracks whether the owning component is still mounted. A translation
  // fetch (or its background poll loop) can resolve well after the user has
  // navigated away from ResultsPage; without this guard the resolved promise
  // would call setTranslatedContent/setIsTranslating/etc. on an unmounted
  // component, which React flags with a "can't perform a state update on an
  // unmounted component" warning and is a latent state-leak risk.
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Polls GET /api/translate/status/:taskId after a 202 response. Same
  // stale-response guard as translateReport itself: a `gen` that no longer
  // matches translateGenRef means the user already switched languages (or
  // reset to English) again, so this poll loop's result must be discarded
  // silently.
  const pollTranslationTask = async (taskId: string, gen: number): Promise<void> => {
    for (let attempt = 0; attempt < MAX_POLLS; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      if (gen !== translateGenRef.current) return;

      let statusRes: Response;
      try {
        statusRes = await fetch(`/api/translate/status/${taskId}`);
      } catch {
        continue; // transient network hiccup — keep polling until MAX_POLLS
      }
      if (gen !== translateGenRef.current) return;

      const body = await statusRes.json().catch(() => ({}));
      if (gen !== translateGenRef.current) return;

      if (body.status === 'complete') {
        if (isMountedRef.current) setTranslatedContent(body);
        return;
      }
      if (body.status === 'failed' || statusRes.status === 500) {
        throw new Error(body.error || 'Translation failed. Please try again.');
      }
      // "queued" | "processing" — keep polling.
    }
    throw new Error('Translation is taking longer than expected. Please try again.');
  };

  const translateReport = async (langCode: string, buildRequest: () => ReportTranslationRequest) => {
    if (langCode === 'en') {
      // Reset to English cancels whatever generation is currently live so a
      // slow in-flight (or polling) request for a previous language can
      // never land afterwards and silently repopulate translatedContent —
      // see the mid-flight regression test in useReportTranslation.test.ts.
      translateGenRef.current += 1;
      setSelectedLang('en');
      setTranslatedContent(null);
      setTranslateError('');
      setIsTranslating(false);
      return;
    }

    // Claim a new generation slot. Any response that arrives for a lower
    // generation is stale (the user already switched languages again, or
    // reset to English) and must be discarded rather than overwriting the
    // newer result.
    const gen = ++translateGenRef.current;

    setSelectedLang(langCode);
    setIsTranslating(true);
    setTranslateError('');
    try {
      const { findings, keyInsights, overviewSubtitle, targetLanguageLabel } = buildRequest();
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          findings,
          keyInsights,
          overviewSubtitle,
          targetLanguage: targetLanguageLabel,
        }),
      });

      // Stale-response guard: a newer translation (or a reset) already happened.
      if (gen !== translateGenRef.current) return;

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Server error ${response.status}`);
      }
      const data = await response.json();

      // Guard again after the second await (response.json()).
      if (gen !== translateGenRef.current) return;

      if (response.status === 202 && data.taskId) {
        // Cache miss on the server — the AI call runs in the background.
        // Poll for the result instead of blocking this request.
        await pollTranslationTask(data.taskId, gen);
        return;
      }

      if (isMountedRef.current) setTranslatedContent(data);
    } catch (err: any) {
      // Only surface the error if this generation is still current.
      if (gen !== translateGenRef.current) return;
      console.error('Translation error:', err);
      if (isMountedRef.current) {
        setTranslateError(err?.message || 'Translation failed. Please try again.');
        setSelectedLang('en');
        setTranslatedContent(null);
      }
    } finally {
      // Only clear the loading spinner if no newer translation (or reset) is
      // already current, and the component is still mounted to receive it.
      if (gen === translateGenRef.current && isMountedRef.current) {
        setIsTranslating(false);
      }
    }
  };

  return {
    selectedLang,
    translatedContent,
    isTranslating,
    translateError,
    translateReport,
  };
}
