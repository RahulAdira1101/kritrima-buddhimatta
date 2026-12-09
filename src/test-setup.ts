import "@testing-library/jest-dom";

// jsdom does not implement the Web Speech API. Several components (e.g.
// AskReportMic, ReadAloudButton) call window.speechSynthesis.cancel() in
// cleanup/imperative handlers unconditionally, which throws
// "Cannot read properties of undefined (reading 'cancel')" during unmount
// in every test that mounts them, failing otherwise-unrelated assertions.
// Stub a minimal no-op implementation so component code can call it safely.
if (typeof window !== "undefined" && !window.speechSynthesis) {
  Object.defineProperty(window, "speechSynthesis", {
    value: {
      cancel: () => {},
      speak: () => {},
      pause: () => {},
      resume: () => {},
      getVoices: () => [],
      speaking: false,
      pending: false,
      paused: false,
      onvoiceschanged: null,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    writable: true,
    configurable: true,
  });
}
