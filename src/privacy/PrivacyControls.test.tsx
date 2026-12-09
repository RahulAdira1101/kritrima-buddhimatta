// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrivacyControls } from './PrivacyControls';
import { ensureProcessingConsent } from './client';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ authenticated: false, consentActive: false, profiles: [], success: true })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('processing consent entry and settlement', () => {
  it('opens a required dialog and resolves the processing caller only after explicit agreement', async () => {
    render(<PrivacyControls />);
    let pending!: Promise<void>;
    act(() => { pending = ensureProcessingConsent(); });
    const settled = expect(pending).resolves.toBeUndefined();
    const dialog = await screen.findByRole('dialog', { name: 'Before a report is processed' });
    const give = within(dialog).getByRole('button', { name: 'Give consent' });
    expect(give).toBeDisabled();
    const choices = within(dialog).getAllByRole('checkbox');
    expect(choices).toHaveLength(3);
    for (const choice of choices) {
      expect(choice).not.toBeChecked();
      fireEvent.click(choice);
    }
    fireEvent.click(give);
    await settled;
    expect(vi.mocked(fetch).mock.calls.some(([url, init]) => url === '/api/privacy/consent' && init?.method === 'POST')).toBe(true);
  });

  it('rejects the waiting upload when cancelled without dispatching upload or AI', async () => {
    render(<PrivacyControls />);
    let pending!: Promise<void>;
    act(() => { pending = ensureProcessingConsent(); });
    const settled = expect(pending).rejects.toThrow('Processing consent was cancelled');
    const dialog = await screen.findByRole('dialog', { name: 'Before a report is processed' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await settled;
    expect(vi.mocked(fetch).mock.calls.some(([url]) => url === '/api/upload' || url === '/api/analyze')).toBe(false);
  });

  it('allows a plain event to open manual review instead of silently rendering nothing', async () => {
    render(<PrivacyControls />);
    act(() => { window.dispatchEvent(new Event('kb:request-processing-consent')); });
    const dialog = await screen.findByRole('dialog', { name: 'Review processing subject and consent' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
