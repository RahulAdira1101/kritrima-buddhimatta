// Thin wrapper around the Umami tracker Replit injects into published app
// HTML. Never add/configure the tracker script or website ID here — Replit's
// deployment proxy handles that. Calls are safe no-ops in development or
// before the injected script loads.

type AnalyticsData = Record<string, string | number | boolean>;

declare global {
  interface Window {
    umami?: {
      track(name: string, data?: AnalyticsData): void;
    };
  }
}

export function trackEvent(name: string, data?: AnalyticsData): void {
  // Do not emit application analytics until a separately consented analytics
  // purpose exists. Remembering display settings is NOT analytics consent.
  void name; void data;
}
