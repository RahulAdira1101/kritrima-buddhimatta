export const PRIVACY_PREFERENCES_KEY = 'kb_privacy_preferences_v1';
import { requiresProcessingConsent } from '../../shared/privacyEligibility';

export interface PrivacyPreferences {
  remember: boolean;
  decision: 'accepted' | 'rejected' | 'custom';
  updatedAt: string;
}

let pendingConsent: Promise<void> | null = null;

export function optionalStorageAllowed(): boolean {
  try {
    const value = localStorage.getItem(PRIVACY_PREFERENCES_KEY);
    if (!value) return false;
    return JSON.parse(value)?.remember === true;
  } catch {
    return false;
  }
}

/**
 * Explicit processing consent is required before processing health information.
 * A missing global PrivacyControls mount is an error, never an implicit grant.
 */
export async function ensureProcessingConsent(): Promise<void> {
  const response = await fetch('/api/privacy/me', { credentials: 'include' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Unable to check privacy consent.');
  if (data.consentActive === true) return;

  if (pendingConsent) return pendingConsent;
  pendingConsent = new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Privacy consent was not completed. Please try again.')), 15 * 60_000);
    const settle = (callback: () => void) => () => {
      window.clearTimeout(timer);
      callback();
    };
    const request = new CustomEvent('kb:request-processing-consent', {
      detail: { required: true, resolve: settle(resolve), reject: (error: Error) => settle(() => reject(error))() },
    });
    window.dispatchEvent(request);
  });
  try { await pendingConsent; }
  finally { pendingConsent = null; }
}

/** Used by health-processing UI requests, not login/rights operations. */
export async function privacyFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  let body: unknown;
  if (typeof init?.body === 'string') {
    try { body = JSON.parse(init.body); } catch { /* server validates body */ }
  }
  if (url.startsWith('/api/') && requiresProcessingConsent(method, url.slice('/api'.length), body)) {
    await ensureProcessingConsent();
  }
  const response = await globalThis.fetch(input, init);
  if (response.ok && method === 'DELETE' && /^\/api\/reports\//.test(url)) {
    window.dispatchEvent(new Event('kb:clear-private-data'));
  }
  return response;
}
