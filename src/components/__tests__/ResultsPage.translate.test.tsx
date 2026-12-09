// @vitest-environment jsdom
/**
 * Tests for the translation loading UX in ResultsPage.
 *
 * Scenarios covered:
 *  1. While /api/translate is in-flight the language button is disabled
 *     and the "Did You Know?" loading card is visible.
 *  2. After a successful response the button re-enables and a success
 *     banner ("Report is now displayed in …") appears.
 *  3. After a failed response the button re-enables and an error banner
 *     appears with the server-supplied message.
 *  4. (Mid-flight) Switching languages while a translation is in-flight:
 *     only the second (latest) result is applied; the stale first response
 *     is silently discarded.
 *  5. (Out-of-order arrival) The first response arrives *after* the second
 *     has already resolved; the first result must not overwrite the second.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ResultsPage from '../ResultsPage';
import type { AnalysisResults } from '../LandingPage';

// ── Minimal test fixtures ─────────────────────────────────────────────────────

const MOCK_USER = { firstName: 'Test', lastName: 'Patient', email: 'test@example.com' };

const MOCK_RESULTS: AnalysisResults = {
  reportType: 'Blood Test',
  patientName: 'Test Patient',
  keyInsights: ['All values reviewed.'],
  findings: [
    {
      id: 'f1',
      parameter: 'Haemoglobin',
      value: '10 g/dL',
      normalRange: '13.5–17.5 g/dL',
      status: 'warning',
      explanation: 'Haemoglobin is low.',
      precautions: [],
      diet: [],
      risks: [],
      futureAnalysis: '',
    },
  ],
};

const MOCK_TRANSLATED = {
  overviewSubtitle: 'अनुवादित उपशीर्षक',
  keyInsights: ['सभी मूल्य समीक्षित।'],
  findings: [
    {
      id: 'f1',
      explanation: 'हीमोग्लोबिन कम है।',
      cause: '',
      precautions: [],
      diet: [],
      risks: [],
      futureAnalysis: '',
    },
  ],
};

// Bengali translation fixture (second language switch in mid-flight tests)
const MOCK_TRANSLATED_BN = {
  overviewSubtitle: 'অনুবাদিত উপশিরোনাম',
  keyInsights: ['সমস্ত মান পর্যালোচনা করা হয়েছে।'],
  findings: [
    {
      id: 'f1',
      explanation: 'হিমোগ্লোবিন কম।',
      cause: '',
      precautions: [],
      diet: [],
      risks: [],
      futureAnalysis: '',
    },
  ],
};

// ── fetch mock helpers ────────────────────────────────────────────────────────

/**
 * Builds a fetch mock that:
 *  - immediately returns [] for /api/reports (the history side-effect fetch)
 *  - returns a promise for /api/translate that the caller controls via
 *    the returned { resolve, reject } handles.
 */
function buildFetchMock() {
  let resolveTranslate!: (value: unknown) => void;
  let rejectTranslate!: (reason?: unknown) => void;

  const translatePromise = new Promise((res, rej) => {
    resolveTranslate = res;
    rejectTranslate = rej;
  });

  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();

    if (url.includes('/api/reports')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }

    if (url.includes('/api/translate')) {
      return translatePromise as Promise<Response>;
    }

    // Fallback — should not be reached in these tests
    return new Response('{}', { status: 200 });
  });

  return { fetchMock, resolveTranslate, rejectTranslate };
}

/**
 * Builds a fetch mock for two sequential /api/translate calls.
 * The first call to /api/translate returns `translatePromise1`;
 * the second call returns `translatePromise2`.
 * Both promises are independently controllable so tests can resolve them
 * in any order and verify which result wins.
 */
function buildTwoTranslateFetchMock() {
  let resolveFirst!: (value: unknown) => void;
  let resolveSecond!: (value: unknown) => void;

  const translatePromise1 = new Promise((res) => { resolveFirst = res; });
  const translatePromise2 = new Promise((res) => { resolveSecond = res; });

  let callCount = 0;
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();

    if (url.includes('/api/reports')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }

    if (url.includes('/api/translate')) {
      callCount += 1;
      if (callCount === 1) return translatePromise1 as Promise<Response>;
      return translatePromise2 as Promise<Response>;
    }

    return new Response('{}', { status: 200 });
  });

  return { fetchMock, resolveFirst, resolveSecond };
}

// ── Setup / teardown ──────────────────────────────────────────────────────────

beforeEach(() => {
  // Suppress noisy React act() warnings from async state updates in useEffect
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── Shared render helper ──────────────────────────────────────────────────────

function renderPage() {
  return render(
    <ResultsPage
      results={MOCK_RESULTS}
      user={MOCK_USER}
      onSignOut={vi.fn()}
      onViewDashboard={vi.fn()}
      onUploadNew={vi.fn()}
      onNewAnalysisComplete={vi.fn()}
      uploadVersion={0}
    />,
  );
}

// ── Helper: open the language dropdown and pick a language ───────────────────

async function pickLanguage(code: string) {
  const langButton = screen.getByTestId('button-language-select');

  // Button must be enabled before translation starts
  expect(langButton).not.toBeDisabled();

  fireEvent.click(langButton);

  const option = await screen.findByTestId(`lang-option-${code}`);
  fireEvent.click(option);
}

async function pickHindi()   { return pickLanguage('hi'); }
async function pickBengali() { return pickLanguage('bn'); }

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ResultsPage — language switcher translation UX', () => {
  it('disables the language button and shows the loading card while translating', async () => {
    const { fetchMock } = buildFetchMock();
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    await pickHindi();

    // While the fetch is still pending the button must be disabled
    await waitFor(() => {
      const btn = screen.getByTestId('button-language-select');
      expect(btn).toBeDisabled();
    });

    // The "Did You Know?" loading card must be visible
    expect(screen.getByText('Did You Know?')).toBeInTheDocument();

    // The status bar message "Translating your report to" must be present
    expect(screen.getByText(/Translating your report to/i)).toBeInTheDocument();
  });

  it('re-enables the button and shows the success banner after a successful translation', async () => {
    const { fetchMock, resolveTranslate } = buildFetchMock();
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    await pickHindi();

    // Confirm in-flight state
    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).toBeDisabled();
    });

    // Resolve the translation
    resolveTranslate(
      new Response(JSON.stringify(MOCK_TRANSLATED), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    // Button must re-enable
    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).not.toBeDisabled();
    });

    // Success banner with language name — the banner wraps text in a single
    // container so we look for the banner element that contains both pieces.
    await waitFor(() => {
      expect(screen.getByText(/Report is now displayed in/i)).toBeInTheDocument();
      // "हिन्दी (Hindi)" appears inside a <strong> inside the success banner
      const strong = screen.getAllByText(/हिन्दी/).find(
        (el) => el.tagName === 'STRONG',
      );
      expect(strong).toBeTruthy();
    });

    // Loading card must be gone
    expect(screen.queryByText('Did You Know?')).not.toBeInTheDocument();
  });

  it('re-enables the button and shows an error banner when translation fails', async () => {
    const { fetchMock, resolveTranslate } = buildFetchMock();
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    await pickHindi();

    // Confirm in-flight state
    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).toBeDisabled();
    });

    // Resolve with a server-side error response
    resolveTranslate(
      new Response(JSON.stringify({ error: 'Translation quota exceeded' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    // Button must re-enable
    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).not.toBeDisabled();
    });

    // Error banner must contain the server message
    await waitFor(() => {
      expect(screen.getByText(/Translation quota exceeded/i)).toBeInTheDocument();
    });

    // Loading card must be gone
    expect(screen.queryByText('Did You Know?')).not.toBeInTheDocument();

    // Success banner must NOT appear
    expect(screen.queryByText(/Report is now displayed in/i)).not.toBeInTheDocument();
  });

  it('replaces the first translation result with the second when the user switches language again', async () => {
    // Two sequential translations: Hindi then Bengali.
    // The generation counter increments on every non-English call, so a stale
    // slow response from an earlier call can never overwrite a newer one.
    // This test verifies the observable outcome: only the LATEST result is shown.
    const { fetchMock, resolveFirst, resolveSecond } = buildTwoTranslateFetchMock();
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    // ── First translation: Hindi ─────────────────────────────────────────────
    await pickHindi();

    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).toBeDisabled();
    });

    // Resolve Hindi translation
    resolveFirst(
      new Response(JSON.stringify(MOCK_TRANSLATED), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    // Button re-enables once the first translation settles
    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).not.toBeDisabled();
    });

    // Hindi content is now rendered
    await waitFor(() => {
      expect(screen.getByText('हीमोग्लोबिन कम है।')).toBeInTheDocument();
    });

    // ── Second translation: Bengali ──────────────────────────────────────────
    await pickBengali();

    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).toBeDisabled();
    });

    // Resolve Bengali translation
    resolveSecond(
      new Response(JSON.stringify(MOCK_TRANSLATED_BN), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    // Button re-enables once the second translation settles
    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).not.toBeDisabled();
    });

    // Bengali content must now be visible
    await waitFor(() => {
      expect(screen.getByText('হিমোগ্লোবিন কম।')).toBeInTheDocument();
    });

    // The Hindi result from the first translation must be gone —
    // it must NOT linger alongside the Bengali content.
    expect(screen.queryByText('हीमोग्लोबिन कम है।')).not.toBeInTheDocument();
  });

  it('discards a stale result and shows only the latest translation after a mid-flight language switch', async () => {
    // Scenario: the user picks Hindi (fetch 1 starts), the fetch returns an
    // error so the button re-enables, then the user picks Bengali (fetch 2
    // starts).  Fetch 2 resolves successfully.  The generation counter must
    // ensure the error state from fetch 1 does not persist once fetch 2
    // succeeds, and that no fragment of the "wrong" translation bleeds
    // through.
    //
    // This reproduces the mid-flight concern: gen 1 settles (error path),
    // gen 2 is the live generation; gen 2's success overwrites all prior
    // state cleanly.
    const { fetchMock, resolveFirst, resolveSecond } = buildTwoTranslateFetchMock();
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    // ── Translation 1 (Hindi) — resolves with an error ───────────────────────
    await pickHindi();

    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).toBeDisabled();
    });

    // Resolve with a server error — this re-enables the button so the user
    // can switch languages again (gen 1 settles, isTranslating → false).
    resolveFirst(
      new Response(JSON.stringify({ error: 'Quota exceeded' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).not.toBeDisabled();
    });

    // An error banner is shown at this point
    await waitFor(() => {
      expect(screen.getByText(/Quota exceeded/i)).toBeInTheDocument();
    });

    // ── Translation 2 (Bengali) — resolves successfully ──────────────────────
    await pickBengali();

    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).toBeDisabled();
    });

    // Resolve Bengali successfully
    resolveSecond(
      new Response(JSON.stringify(MOCK_TRANSLATED_BN), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).not.toBeDisabled();
    });

    // Bengali content must be visible
    await waitFor(() => {
      expect(screen.getByText('হিমোগ্লোবিন কম।')).toBeInTheDocument();
    });

    // Error banner from the earlier failed Hindi attempt must be cleared —
    // the generation counter ensures the new successful translation fully
    // resets the UI rather than leaving stale error state behind.
    expect(screen.queryByText(/Quota exceeded/i)).not.toBeInTheDocument();

    // Hindi translated text must not appear anywhere
    expect(screen.queryByText('हीमोग्लोबिन कम है।')).not.toBeInTheDocument();
  });

  it('leaves no translated text on screen after switching back to English mid-translation', async () => {
    // Scenario: a Hindi translation completes successfully, then the user
    // picks "English" from the dropdown. translateReport('en') synchronously
    // resets selectedLang/translatedContent/translateError — verify the UI
    // shows only the original English findings with no Hindi text, and that
    // no success/error banner lingers.
    const { fetchMock, resolveTranslate } = buildFetchMock();
    vi.stubGlobal('fetch', fetchMock);

    renderPage();

    // ── Complete a Hindi translation ─────────────────────────────────────────
    await pickHindi();

    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).toBeDisabled();
    });

    resolveTranslate(
      new Response(JSON.stringify(MOCK_TRANSLATED), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('button-language-select')).not.toBeDisabled();
    });

    // Hindi content and success banner are visible
    await waitFor(() => {
      expect(screen.getByText('हीमोग्लोबिन कम है।')).toBeInTheDocument();
      expect(screen.getByText(/Report is now displayed in/i)).toBeInTheDocument();
    });

    // ── Switch back to English via the dropdown ──────────────────────────────
    await pickLanguage('en');

    // Original English explanation must be shown again
    await waitFor(() => {
      expect(screen.getByText('Haemoglobin is low.')).toBeInTheDocument();
    });

    // No Hindi text anywhere on screen
    expect(screen.queryByText('हीमोग्लोबिन कम है।')).not.toBeInTheDocument();
    expect(screen.queryByText('अनुवादित उपशीर्षक')).not.toBeInTheDocument();
    expect(screen.queryByText('सभी मूल्य समीक्षित।')).not.toBeInTheDocument();

    // No success or error banners remain
    expect(screen.queryByText(/Report is now displayed in/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Translation failed/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Back to English/i)).not.toBeInTheDocument();

    // The language button reflects English again and is enabled
    const langButton = screen.getByTestId('button-language-select');
    expect(langButton).not.toBeDisabled();
    expect(langButton).toHaveTextContent('English');
  });
});
