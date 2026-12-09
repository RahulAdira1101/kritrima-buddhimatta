import { useState } from 'react';
import { Lock, Loader2 } from 'lucide-react';

interface LockedSectionProps {
  locked: boolean;
  cost: number;
  reportId: string;
  label: string;
  onUnlocked: (updatedReport: any) => void;
  onNeedCredits: () => void;
  children: React.ReactNode; // only ever rendered when NOT locked
}

// Placeholder bars only — never the real summary. That's what makes the blur
// legitimate rather than cosmetic: the server withheld the real text
// entirely (see server/credits/reportLock.ts), so there's nothing sensitive
// under this to leak via dev tools.
export default function LockedSection({ locked, cost, reportId, label, onUnlocked, onNeedCredits, children }: LockedSectionProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUnlock() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/reports/${reportId}/unlock-insights`, { method: 'POST' });
      const body = await res.json();
      if (res.status === 402) {
        onNeedCredits();
        return;
      }
      if (!res.ok) {
        setError(body.error || 'Could not unlock');
        return;
      }
      onUnlocked(body.report);
    } catch {
      setError('Could not unlock — please try again');
    } finally {
      setLoading(false);
    }
  }

  if (!locked) return <>{children}</>;

  return (
    <div className="relative rounded-xl overflow-hidden mt-2">
      <div aria-hidden="true" className="px-1 py-2 blur-[5px] select-none pointer-events-none">
        <div className="h-2.5 bg-clinical-border rounded-full mb-2" style={{ width: '90%' }} />
        <div className="h-2.5 bg-clinical-border rounded-full mb-2" style={{ width: '75%' }} />
        <div className="h-2.5 bg-clinical-border rounded-full" style={{ width: '60%' }} />
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-4 bg-clinical-bg/80 border border-dashed border-clinical-border-strong rounded-xl">
        <Lock className="w-4 h-4 text-clinical-muted" />
        <p className="text-xs text-clinical-muted font-medium">{label}</p>
        <button
          data-testid="button-unlock-insights"
          onClick={handleUnlock}
          disabled={loading}
          className="flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1153C0] hover:bg-[#0E45A0] px-3 py-1.5 rounded-lg transition-colors disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
          {loading ? 'Unlocking…' : `Unlock — ${cost} credit`}
        </button>
        {error && <p className="text-xs text-clinical-urgent-deep">{error}</p>}
      </div>
    </div>
  );
}
