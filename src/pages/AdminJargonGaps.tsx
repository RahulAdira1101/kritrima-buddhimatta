/**
 * Simple, route-guarded admin page for reviewing flagged jargon terms
 * (GET /api/admin/jargon-gaps) and promoting the useful ones straight into
 * the glossary (POST /api/admin/glossary), closing the loop that used to
 * require a reviewer to manually copy a term out of raw JSON and hand-edit
 * glossary.ts.
 *
 * Guarding: the underlying endpoints require an admin-allowlisted session
 * (requireAdmin on the server, gated by the ADMIN_EMAILS env var) — this page
 * has no separate client-side auth check beyond that; a signed-out or
 * non-admin visit simply fails to load data (401/403) and shows a sign-in
 * prompt instead of the list.
 */
import { useEffect, useState } from 'react';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { applyGlossaryEntryLocally, syncGlossaryFromServer } from '../lib/glossarySync';

interface JargonGap {
  term: string;
  count: number;
}

type RowStatus = { kind: 'idle' } | { kind: 'saving' } | { kind: 'error'; message: string } | { kind: 'added' };

export default function AdminJargonGaps() {
  const [gaps, setGaps] = useState<JargonGap[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);
  const [definitions, setDefinitions] = useState<Record<string, string>>({});
  const [rowStatus, setRowStatus] = useState<Record<string, RowStatus>>({});

  useEffect(() => {
    // Pick up anything already promoted since this bundle was built, so a
    // reviewer's earlier addition doesn't look like it's "still missing"
    // just because this tab loaded fresh.
    syncGlossaryFromServer();

    (async () => {
      try {
        const res = await fetch('/api/admin/jargon-gaps?limit=100', { credentials: 'include' });
        if (res.status === 401 || res.status === 403) {
          setUnauthorized(true);
          return;
        }
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const data = await res.json();
        setGaps(Array.isArray(data?.gaps) ? data.gaps : []);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load jargon gaps');
      }
    })();
  }, []);

  const handleAdd = async (term: string) => {
    const definition = (definitions[term] ?? '').trim();
    if (!definition) {
      setRowStatus((prev) => ({ ...prev, [term]: { kind: 'error', message: 'Enter a definition first' } }));
      return;
    }

    setRowStatus((prev) => ({ ...prev, [term]: { kind: 'saving' } }));
    try {
      const res = await fetch('/api/admin/glossary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ term, definition }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Request failed (${res.status})`);
      }

      // Reflect the new term immediately in any glossary tooltips already
      // rendered elsewhere in this tab, without waiting for a page reload.
      applyGlossaryEntryLocally(term, definition);

      setRowStatus((prev) => ({ ...prev, [term]: { kind: 'added' } }));
      setGaps((prev) => (prev ? prev.filter((g) => g.term !== term) : prev));
    } catch (err) {
      setRowStatus((prev) => ({
        ...prev,
        [term]: { kind: 'error', message: err instanceof Error ? err.message : 'Failed to add term' },
      }));
    }
  };

  return (
    <div className="min-h-screen bg-clinical-bg px-4 py-10 font-body text-clinical-ink">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-xl font-semibold">Jargon glossary review</h1>
        <p className="mt-1 text-sm text-clinical-muted">
          Terms flagged as likely medical jargon that aren't in the glossary yet, sorted by how often they've
          appeared. Add a plain-English definition and promote the ones worth explaining to patients.
        </p>

        {unauthorized && (
          <div className="mt-8 flex items-center gap-2 rounded-sm border border-clinical-ink/20 bg-clinical-ink/5 px-4 py-3 text-sm">
            <AlertCircle className="h-4 w-4 shrink-0" />
            Sign in with an admin account to view this page.
          </div>
        )}

        {!unauthorized && loadError && (
          <div className="mt-8 flex items-center gap-2 rounded-sm border border-clinical-urgent/30 bg-clinical-urgent/10 px-4 py-3 text-sm text-clinical-urgent-deep">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {loadError}
          </div>
        )}

        {!unauthorized && !loadError && gaps === null && (
          <div className="mt-8 flex items-center gap-2 text-sm text-clinical-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading jargon gaps…
          </div>
        )}

        {!unauthorized && !loadError && gaps !== null && gaps.length === 0 && (
          <p className="mt-8 text-sm text-clinical-muted">No outstanding jargon gaps right now.</p>
        )}

        {!unauthorized && !loadError && gaps !== null && gaps.length > 0 && (
          <ul className="mt-8 divide-y divide-clinical-ink/10 border-t border-clinical-ink/10">
            {gaps.map(({ term, count }) => {
              const status = rowStatus[term] ?? { kind: 'idle' };
              return (
                <li key={term} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:gap-4">
                  <div className="sm:w-48 shrink-0">
                    <div className="font-mono text-sm">{term}</div>
                    <div className="text-xs text-clinical-muted">
                      seen {count} time{count === 1 ? '' : 's'}
                    </div>
                  </div>

                  {status.kind === 'added' ? (
                    <div className="flex items-center gap-2 text-sm text-clinical-normal-deep">
                      <CheckCircle2 className="h-4 w-4" />
                      Added to glossary
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-start">
                      <input
                        type="text"
                        value={definitions[term] ?? ''}
                        onChange={(e) => setDefinitions((prev) => ({ ...prev, [term]: e.target.value }))}
                        placeholder="One-sentence plain-English definition"
                        className="w-full rounded-sm border border-clinical-ink/20 bg-clinical-surface px-3 py-1.5 text-sm outline-none focus:border-clinical-ink/60"
                        disabled={status.kind === 'saving'}
                      />
                      <button
                        type="button"
                        onClick={() => handleAdd(term)}
                        disabled={status.kind === 'saving'}
                        className="shrink-0 rounded-sm bg-clinical-ink px-4 py-1.5 text-sm font-medium text-clinical-bg disabled:opacity-50"
                      >
                        {status.kind === 'saving' ? 'Adding…' : 'Add to glossary'}
                      </button>
                    </div>
                  )}

                  {status.kind === 'error' && (
                    <p className="text-xs text-clinical-urgent-deep sm:basis-full sm:pl-52">{status.message}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
