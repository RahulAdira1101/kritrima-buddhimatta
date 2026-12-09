// @vitest-environment jsdom
/**
 * Unit tests for the useReportTranslation hook's generation-counter guard.
 *
 * These exercise the reset-to-English path at a level below the disabled
 * language-select button in ResultsPage (which intentionally blocks the
 * user from touching the dropdown while a translation is in flight — see
 * ResultsPage.translate.test.tsx). The hook's own correctness must not
 * depend on that UI gate: a slow or still-polling translation request must
 * never be able to land after the user has already reset to English.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useReportTranslation } from '../useReportTranslation';

const buildRequest = () => ({
  findings: [],
  keyInsights: [],
  overviewSubtitle: 'subtitle',
  targetLanguageLabel: 'Hindi',
});

const MOCK_TRANSLATED = {
  overviewSubtitle: 'अनुवादित उपशीर्षक',
  keyInsights: ['सभी मूल्य समीक्षित।'],
  findings: [
    { id: 'f1', explanation: 'हीमोग्लोबिन कम है।', cause: '', precautions: [], diet: [], risks: [], futureAnalysis: '' },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useReportTranslation — reset-to-English mid-flight', () => {
  it('discards a Hindi response that resolves after the user already reset to English', async () => {
    let resolveFetch!: (value: unknown) => void;
    const pending = new Promise((res) => { resolveFetch = res; });
    const fetchMock = vi.fn(async () => pending as Promise<Response>);
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useReportTranslation('en'));

    // Start a Hindi translation — it never resolves yet.
    let hindiPromise!: Promise<void>;
    act(() => {
      hindiPromise = result.current.translateReport('hi', buildRequest);
    });

    await waitFor(() => expect(result.current.isTranslating).toBe(true));
    expect(result.current.selectedLang).toBe('hi');

    // Before the Hindi fetch resolves, reset to English (this is the actual
    // production path exercised via the "Back to English" / dropdown 'en'
    // option's onClick — translateReport('en') — regardless of whether the
    // surrounding button happens to be disabled at the moment).
    act(() => {
      result.current.translateReport('en', buildRequest);
    });

    expect(result.current.selectedLang).toBe('en');
    expect(result.current.translatedContent).toBeNull();
    expect(result.current.isTranslating).toBe(false);

    // Now let the stale Hindi request resolve successfully.
    await act(async () => {
      resolveFetch(
        new Response(JSON.stringify(MOCK_TRANSLATED), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      await hindiPromise;
    });

    // The stale Hindi result must NOT have been applied after the reset.
    expect(result.current.selectedLang).toBe('en');
    expect(result.current.translatedContent).toBeNull();
    expect(result.current.isTranslating).toBe(false);
    expect(result.current.translateError).toBe('');
  });

  it('discards a Hindi error that arrives after the user already reset to English', async () => {
    let rejectFetch!: (reason?: unknown) => void;
    const pending = new Promise((_res, rej) => { rejectFetch = rej; });
    const fetchMock = vi.fn(async () => pending as Promise<Response>);
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useReportTranslation('en'));

    let hindiPromise!: Promise<void>;
    act(() => {
      hindiPromise = result.current.translateReport('hi', buildRequest);
    });

    await waitFor(() => expect(result.current.isTranslating).toBe(true));

    act(() => {
      result.current.translateReport('en', buildRequest);
    });

    expect(result.current.selectedLang).toBe('en');
    expect(result.current.isTranslating).toBe(false);

    await act(async () => {
      rejectFetch(new Error('network down'));
      await hindiPromise;
    });

    // The stale error must not resurrect the error banner or flip selectedLang.
    expect(result.current.selectedLang).toBe('en');
    expect(result.current.translatedContent).toBeNull();
    expect(result.current.translateError).toBe('');
    expect(result.current.isTranslating).toBe(false);
  });
});

describe('useReportTranslation — unmount during in-flight translation', () => {
  it('does not warn or throw when the fetch resolves after the component unmounts', async () => {
    let resolveFetch!: (value: unknown) => void;
    const pending = new Promise((res) => { resolveFetch = res; });
    const fetchMock = vi.fn(async () => pending as Promise<Response>);
    vi.stubGlobal('fetch', fetchMock);

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { result, unmount } = renderHook(() => useReportTranslation('en'));

    let hindiPromise!: Promise<void>;
    act(() => {
      hindiPromise = result.current.translateReport('hi', buildRequest);
    });

    await waitFor(() => expect(result.current.isTranslating).toBe(true));

    // Simulate the user navigating away while the translation is in flight.
    unmount();

    // Resolve the fetch after unmount — the hook must not call any state
    // setter, which is what would otherwise trigger React's "state update on
    // an unmounted component" warning.
    await act(async () => {
      resolveFetch(
        new Response(JSON.stringify(MOCK_TRANSLATED), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      await hindiPromise;
    });

    const unmountedWarning = errorSpy.mock.calls.find(call =>
      String(call[0]).includes('unmounted component')
    );
    expect(unmountedWarning).toBeUndefined();

    errorSpy.mockRestore();
  });

  it('does not warn when an in-flight translation errors out after unmount', async () => {
    let rejectFetch!: (reason?: unknown) => void;
    const pending = new Promise((_res, rej) => { rejectFetch = rej; });
    const fetchMock = vi.fn(async () => pending as Promise<Response>);
    vi.stubGlobal('fetch', fetchMock);

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { result, unmount } = renderHook(() => useReportTranslation('en'));

    let hindiPromise!: Promise<void>;
    act(() => {
      hindiPromise = result.current.translateReport('hi', buildRequest);
    });

    await waitFor(() => expect(result.current.isTranslating).toBe(true));

    unmount();

    await act(async () => {
      rejectFetch(new Error('network down'));
      await hindiPromise;
    });

    const unmountedWarning = errorSpy.mock.calls.find(call =>
      String(call[0]).includes('unmounted component')
    );
    expect(unmountedWarning).toBeUndefined();

    errorSpy.mockRestore();
  });
});
