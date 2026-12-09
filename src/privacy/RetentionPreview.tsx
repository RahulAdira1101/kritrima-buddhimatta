import { useState } from 'react';
import { privacyFetch as fetch } from './client';

/** Operator-only mount; the server independently enforces its admin gate. */
export default function RetentionPreview() {
  const [preview, setPreview] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = async () => {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/privacy/admin/retention-preview', { credentials: 'include' });
      if (!response.ok) throw new Error('The retention preview is unavailable. Operator access is required.');
      setPreview(await response.json());
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load the preview.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="kb-notice-box">
      <h3>Retention and deletion readiness</h3>
      <p>Preview only: no uploads, saved reports, caches or accounts are deleted. Untracked legacy files are not proven to be abandoned. Historical cleanup needs separate informed approval.</p>
      <button type="button" className="kb-button kb-button-secondary" disabled={busy} onClick={load}>
        {busy ? 'Loading retention preview…' : 'Preview retention safeguards'}
      </button>
      {error && <p role="alert">{error}</p>}
      {preview !== null && <pre aria-label="Read-only retention preview" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(preview, null, 2)}</pre>}
    </div>
  );
}
