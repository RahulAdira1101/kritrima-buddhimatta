// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import RetentionPreview from './RetentionPreview';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('only fetches aggregate preview when the operator asks; no send/delete action exists', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ savedReportDeletionEnabled: false, historical: { dryRun: true, legacyUploads: { untrackedFiles: 15 } } }), { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  render(<RetentionPreview />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Preview retention safeguards' }));
  expect(await screen.findByLabelText('Read-only retention preview')).toHaveTextContent('"savedReportDeletionEnabled": false');
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0][1].method).toBeUndefined();
  expect(screen.queryByRole('button', { name: /delete|send/i })).not.toBeInTheDocument();
});
it('shows an explicit error rather than a misleading empty preview if access is refused', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 403 })));
  render(<RetentionPreview />);
  fireEvent.click(screen.getByRole('button', { name: 'Preview retention safeguards' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Operator access is required');
  expect(screen.queryByLabelText('Read-only retention preview')).not.toBeInTheDocument();
});
