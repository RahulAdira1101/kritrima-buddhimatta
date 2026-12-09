// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DietProgressTracker, RECOVERY_MILESTONES, type DietProgress } from '../Dashboard';
import { sensitiveSessionStorage as storage } from '../../privacy/storage';

const email = 'unicode-share@example.invalid';
const notes = [
  'Feeling better 🥗💪🏽 — café, naïve & “balanced” meals!',
  'हफ्ता अच्छा रहा 📝 中文恢复记录',
  'التحسن مستمر 🌱\nNext check: "vitamin B12" < 200 → follow-up',
  'Family support 👩‍👩‍👧‍👦; café / cafe\u0301',
];
const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

function setSharing(share: unknown, writeText = vi.fn().mockResolvedValue(undefined)) {
  Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  return writeText;
}

async function renderAndShare() {
  await act(async () => {
    render(<DietProgressTracker email={email} abnormalCount={1} abnormalFindings={[]} />);
  });
  // Flush the share promise (including its catch) before checking for absent UI.
  await act(async () => {
    fireEvent.click(screen.getByTestId('button-share-progress'));
  });
}

beforeEach(() => {
  sessionStorage.clear();
  const progress: DietProgress = {
    startDate: '2026-10-01',
    milestones: Object.fromEntries(RECOVERY_MILESTONES.map((milestone, index) => [
      milestone.id,
      { completed: index === 0, completedAt: index === 0 ? '2026-10-07' : null, note: notes[index] },
    ])),
  };
  storage.setItem(`kb_diet_progress_${email}`, JSON.stringify(progress));
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/privacy/me') {
      return new Response(JSON.stringify({ consentActive: true }));
    }
    if (url.startsWith('/api/diet-charts/email-reminders')) {
      return new Response(JSON.stringify({ email_reminders_enabled: false }));
    }
    if (url.startsWith('/api/diet-progress')) {
      return new Response('null', { status: 404 });
    }
    throw new Error(`Unexpected request: ${url}`);
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  if (originalShare) Object.defineProperty(navigator, 'share', originalShare);
  else Reflect.deleteProperty(navigator, 'share');
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else Reflect.deleteProperty(navigator, 'clipboard');
});

describe('DietProgressTracker — Unicode milestone notes in plain-text sharing', () => {
  it.each(['clipboard', 'share sheet'] as const)(
    'preserves emoji, non-Latin scripts, punctuation and line breaks in the %s payload',
    async method => {
      const share = vi.fn().mockResolvedValue(undefined);
      const writeText = setSharing(method === 'share sheet' ? share : undefined);

      await renderAndShare();

      let text: string;
      if (method === 'share sheet') {
        expect(share).toHaveBeenCalledTimes(1);
        expect(share).toHaveBeenCalledWith({
          title: 'Recovery Progress Report',
          text: expect.any(String),
        });
        text = share.mock.calls[0][0].text;
        expect(writeText).not.toHaveBeenCalled();
      } else {
        expect(writeText).toHaveBeenCalledTimes(1);
        text = writeText.mock.calls[0][0];
        expect(share).not.toHaveBeenCalled();
        expect(screen.getByText('Progress summary copied to clipboard!')).toBeInTheDocument();
      }

      expect(text).toContain(email);
      RECOVERY_MILESTONES.forEach((milestone, index) => {
        expect(text).toContain(milestone.label);
        // Exact matching deliberately catches transliteration, normalization,
        // HTML escaping and broken surrogate/emoji sequences.
        expect(text).toContain(`   📝 "${notes[index]}"`);
      });
      expect(text).not.toContain('\uFFFD');
      expect(screen.queryByTestId('clipboard-fallback-textarea')).not.toBeInTheDocument();
    },
  );

  it('shows no toast or clipboard fallback when the patient cancels sharing', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('Share cancelled', 'AbortError'));
    const writeText = setSharing(share);

    await renderAndShare();

    expect(share).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText('Could not open share sheet. Try copying instead.')).not.toBeInTheDocument();
    expect(screen.queryByText('Progress summary copied to clipboard!')).not.toBeInTheDocument();
    expect(screen.queryByText('Could not copy — please try manually.')).not.toBeInTheDocument();
    expect(screen.queryByTestId('clipboard-fallback-textarea')).not.toBeInTheDocument();
  });

  it('still reports an actual share error rather than treating it as cancellation', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('Sharing blocked', 'NotAllowedError'));
    const writeText = setSharing(share);

    await renderAndShare();

    expect(share).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByText('Could not open share sheet. Try copying instead.')).toBeInTheDocument();
  });
});
