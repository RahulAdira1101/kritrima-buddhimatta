// Read-aloud voice gender preference — persisted so it survives reloads, and
// read fresh (not via React state) every time an utterance is created, so a
// change made in one open tab/page takes effect on the very next "Read
// aloud" click anywhere in the app without needing a shared context or a
// remount of whichever component started narration.
export type VoiceGender = 'female' | 'male';

const STORAGE_KEY = 'narration_voice_gender';
import { optionalStorageAllowed } from '../privacy/client';
const CHANGE_EVENT = 'narration-voice-preference-changed';

export function getVoiceGenderPreference(): VoiceGender {
  if (typeof window === 'undefined') return 'female';
  const stored = (optionalStorageAllowed() ? window.localStorage : window.sessionStorage).getItem(STORAGE_KEY);
  return stored === 'male' ? 'male' : 'female';
}

export function setVoiceGenderPreference(gender: VoiceGender): void {
  if (typeof window === 'undefined') return;
  (optionalStorageAllowed() ? window.localStorage : window.sessionStorage).setItem(STORAGE_KEY, gender);
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: gender }));
}

/** Subscribes to preference changes made anywhere (including this same tab,
 *  which the native `storage` event does not cover). Returns an unsubscribe fn. */
export function onVoiceGenderPreferenceChange(cb: (gender: VoiceGender) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => cb((e as CustomEvent).detail as VoiceGender);
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}

// Name substrings commonly used by browser/OS TTS voices to signal gender.
// Best-effort only — the Web Speech API exposes no structured gender field,
// so voices with no recognizable hint fall back to language-match alone.
const FEMALE_HINTS = /female|zira|samantha|susan|victoria|karen|moira|tessa|fiona|lekha|salli|joanna|kendra|ivy|amy|emma|aditi|raveena/i;
const MALE_HINTS = /male|david|mark|guy|daniel|george|ravi|justin|matthew|russell|joey|brian|arthur|fred/i;

function matchesGender(voice: SpeechSynthesisVoice, gender: VoiceGender): boolean {
  return gender === 'female' ? FEMALE_HINTS.test(voice.name) : MALE_HINTS.test(voice.name);
}

/**
 * Chrome (and some other browsers) populate speechSynthesis.getVoices()
 * asynchronously — the very first call, right after page load, often
 * returns an empty array and only fires the real list via the
 * 'voiceschanged' event a moment later. Narration must not silently fall
 * back to the browser default in that window, or the gender picker looks
 * broken on every fresh page load. This resolves once a non-empty list is
 * available, resolving immediately if it already is.
 */
export function ensureVoicesLoaded(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !window.speechSynthesis) return Promise.resolve([]);
  const existing = window.speechSynthesis.getVoices();
  if (existing.length) return Promise.resolve(existing);

  return new Promise(resolve => {
    const synth = window.speechSynthesis;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener('voiceschanged', finish);
      resolve(synth.getVoices());
    };
    synth.addEventListener('voiceschanged', finish);
    // Some engines never fire the event if there's truly nothing to load;
    // don't hang narration forever waiting for it.
    setTimeout(finish, 1000);
  });
}

/**
 * Picks the best available voice for `bcp47Lang` + gender preference from an
 * already-loaded voice list (see `ensureVoicesLoaded`). Returns undefined
 * when no voice matches the language at all — callers should leave
 * `utterance.voice` unset in that case and let the browser use its own
 * default rather than guessing.
 */
export function pickVoice(voices: SpeechSynthesisVoice[], bcp47Lang: string, gender: VoiceGender): SpeechSynthesisVoice | undefined {
  if (!voices.length) return undefined;

  const langPrefix = bcp47Lang.split('-')[0].toLowerCase();
  const sameLang = voices.filter(v => v.lang.toLowerCase() === bcp47Lang.toLowerCase());
  const samePrefix = voices.filter(v => v.lang.toLowerCase().startsWith(langPrefix));
  const candidates = sameLang.length ? sameLang : samePrefix;
  if (!candidates.length) return undefined;

  return candidates.find(v => matchesGender(v, gender)) ?? candidates[0];
}
