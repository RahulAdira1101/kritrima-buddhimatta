// Read-aloud narration — feature detection.
// Gate all narration UI behind this. On unsupported browsers, no speaker
// buttons render at all — never a button that silently does nothing when pressed.
export const isNarrationSupported =
  typeof window !== 'undefined' && 'speechSynthesis' in window;

// Voice Q&A (microphone) — feature detection for the Web Speech API's
// speech-to-text recognizer. Chrome/Edge expose it prefixed as
// webkitSpeechRecognition; Firefox/Safari currently expose neither, so the
// mic control must not render there rather than doing nothing on click.
export const isSpeechRecognitionSupported =
  typeof window !== 'undefined' &&
  !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
