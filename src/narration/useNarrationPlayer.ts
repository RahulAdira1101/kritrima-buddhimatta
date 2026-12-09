// Read-aloud narration — playback state, shared by the header "Read aloud"
// button and every per-card speaker icon. Must be instantiated exactly once
// per report view; two separate instances would each drive their own
// speechSynthesis calls independently and could overlap.
import { useCallback, useState } from 'react';
import type { NarrationSegment } from './scriptBuilder';
import { bcp47For } from './languageCodes';
import { getVoiceGenderPreference, pickVoice, ensureVoicesLoaded } from './voicePreference';

type PlaybackState = 'idle' | 'playing' | 'paused';

export function useNarrationPlayer(segments: NarrationSegment[], lang: string) {
  const [state, setState] = useState<PlaybackState>('idle');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  // `voices` must be loaded (awaited) before building any utterance — see
  // ensureVoicesLoaded's comment for why the synchronous getVoices() call
  // alone is not reliable on first use.
  function utteranceFor(text: string, voices: SpeechSynthesisVoice[]) {
    const u = new SpeechSynthesisUtterance(text);
    const bcp47 = bcp47For(lang);
    u.lang = bcp47;
    u.rate = 0.95;
    // Preference is read fresh at speak-time (not cached in state) so a
    // change made while this player already exists takes effect on the very
    // next utterance, without needing this hook to re-render.
    const voice = pickVoice(voices, bcp47, getVoiceGenderPreference());
    if (voice) u.voice = voice;
    return u;
  }

  // Plays segments[startIndex..] in sequence — used by the header button.
  const playFrom = useCallback(async (startIndex: number) => {
    window.speechSynthesis.cancel(); // enforces single-playback-at-a-time across the page
    setState('playing');
    const voices = await ensureVoicesLoaded();
    const speakNext = (i: number) => {
      if (i >= segments.length) { setState('idle'); setActiveIndex(null); return; }
      setActiveIndex(i);
      const u = utteranceFor(segments[i].text, voices);
      u.onend = () => speakNext(i + 1);
      window.speechSynthesis.speak(u);
    };
    speakNext(startIndex);
  }, [segments, lang]);

  // Plays exactly one segment and stops — used by a per-card speaker icon.
  const playOnly = useCallback(async (index: number) => {
    window.speechSynthesis.cancel();
    setState('playing');
    setActiveIndex(index);
    const voices = await ensureVoicesLoaded();
    const u = utteranceFor(segments[index].text, voices);
    u.onend = () => { setState('idle'); setActiveIndex(null); };
    window.speechSynthesis.speak(u);
  }, [segments, lang]);

  const pause = useCallback(() => { window.speechSynthesis.pause(); setState('paused'); }, []);
  const resume = useCallback(() => { window.speechSynthesis.resume(); setState('playing'); }, []);
  const stop = useCallback(() => { window.speechSynthesis.cancel(); setState('idle'); setActiveIndex(null); }, []);

  return { state, activeIndex, playFrom, playOnly, pause, resume, stop };
}

export type NarrationPlayer = ReturnType<typeof useNarrationPlayer>;
