// Canonical language table shared by narration (read-aloud) and the "Ask a
// question" voice/text Q&A. Both the signup language step (LanguageSelection,
// and the legacy inline picker in pages/Landing.tsx) and the report-page
// translate dropdown (ResultsPage's INDIAN_LANGUAGES) store/pass a language as
// either a short code ('hi') or a display label ('Hindi (हिन्दी)') — this
// module normalizes either form to one BCP-47 speech tag and one plain
// English name, so read-aloud and ask-a-question always speak/answer in the
// same language the patient's report itself was generated in.
export interface LanguageInfo {
  code: string;
  /** Plain English name, safe to drop into a prompt like "respond in ${label}". */
  label: string;
  /** BCP-47 tag for SpeechSynthesisUtterance.lang / SpeechRecognition.lang. */
  bcp47: string;
}

const LANGUAGE_TABLE: LanguageInfo[] = [
  { code: 'en', label: 'English', bcp47: 'en-IN' },
  { code: 'hi', label: 'Hindi', bcp47: 'hi-IN' },
  { code: 'bn', label: 'Bengali', bcp47: 'bn-IN' },
  { code: 'te', label: 'Telugu', bcp47: 'te-IN' },
  { code: 'mr', label: 'Marathi', bcp47: 'mr-IN' },
  { code: 'ta', label: 'Tamil', bcp47: 'ta-IN' },
  { code: 'gu', label: 'Gujarati', bcp47: 'gu-IN' },
  { code: 'kn', label: 'Kannada', bcp47: 'kn-IN' },
  { code: 'ml', label: 'Malayalam', bcp47: 'ml-IN' },
  { code: 'pa', label: 'Punjabi', bcp47: 'pa-IN' },
  { code: 'or', label: 'Odia', bcp47: 'or-IN' },
  { code: 'ur', label: 'Urdu', bcp47: 'ur-IN' },
  { code: 'as', label: 'Assamese', bcp47: 'as-IN' },
  { code: 'es', label: 'Spanish', bcp47: 'es-ES' },
  { code: 'fr', label: 'French', bcp47: 'fr-FR' },
  { code: 'de', label: 'German', bcp47: 'de-DE' },
  { code: 'zh', label: 'Chinese', bcp47: 'zh-CN' },
  { code: 'ar', label: 'Arabic', bcp47: 'ar-SA' },
  { code: 'pt', label: 'Portuguese', bcp47: 'pt-PT' },
  { code: 'ru', label: 'Russian', bcp47: 'ru-RU' },
  { code: 'ja', label: 'Japanese', bcp47: 'ja-JP' },
  { code: 'ko', label: 'Korean', bcp47: 'ko-KR' },
  { code: 'it', label: 'Italian', bcp47: 'it-IT' },
];

/** Accepts a short code ('hi'), a display label ('Hindi (हिन्दी)'), or a bare
 *  English name ('Hindi'); falls back to English when unrecognized/empty. */
export function resolveLanguage(input?: string | null): LanguageInfo {
  if (!input) return LANGUAGE_TABLE[0];
  const normalized = input.trim().toLowerCase();
  const found = LANGUAGE_TABLE.find(
    (l) => normalized === l.code.toLowerCase() || normalized.startsWith(l.label.toLowerCase()),
  );
  return found ?? LANGUAGE_TABLE[0];
}

export function bcp47For(codeOrLabel?: string | null): string {
  return resolveLanguage(codeOrLabel).bcp47;
}
