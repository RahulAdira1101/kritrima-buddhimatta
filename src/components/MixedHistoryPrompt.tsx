import { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { getProfiles, dismissMixedWarning, getUnassignedReports, type PatientProfileSummary, type UnassignedReport } from '../services/profileService';
import UnassignedReportsPanel from './UnassignedReportsPanel';

/**
 * One-time, dismissible nudge for accounts whose report history looks like
 * it mixes more than one person (pre-existing accounts backfilled by the
 * migration, or a different_person upload nobody has resolved yet). Never
 * blocks anything — the account keeps working exactly as before until the
 * user opts to sort it out.
 */
export default function MixedHistoryPrompt({ refreshKey, onResolved }: { refreshKey?: number | string; onResolved?: () => void }) {
  const [flaggedProfiles, setFlaggedProfiles] = useState<PatientProfileSummary[]>([]);
  const [unassigned, setUnassigned] = useState<UnassignedReport[]>([]);
  const [dismissedLocal, setDismissedLocal] = useState(false);
  const [showPanel, setShowPanel] = useState(false);

  useEffect(() => {
    setDismissedLocal(false);
    getProfiles()
      .then((data) => {
        if (data && Array.isArray(data.profiles)) {
          setFlaggedProfiles(data.profiles.filter((p) => p.hasMixedNames));
        }
      })
      .catch(() => {
        // Ignore failures loading profiles — this is a non-blocking nudge.
      });
    getUnassignedReports().then(setUnassigned).catch(() => {
      // Ignore failures loading unassigned reports — this is a non-blocking nudge.
    });
  }, [refreshKey]);

  if (dismissedLocal || (flaggedProfiles.length === 0 && unassigned.length === 0)) return null;

  const handleDismiss = async () => {
    await Promise.all(flaggedProfiles.map((p) => dismissMixedWarning(p.id)));
    setDismissedLocal(true);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 pt-4">
      <div className="modal-card border-l-4 border-l-clinical-monitor flex items-start gap-3 px-4 py-3">
        <AlertCircle className="w-4 h-4 text-clinical-monitor-deep mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm text-clinical-ink font-medium">Some reports here might belong to different family members</p>
          <p className="text-xs text-clinical-muted mt-0.5">
            {unassigned.length > 0
              ? `${unassigned.length} report(s) haven't been matched to a profile yet.`
              : "A profile's history has reports under more than one name — worth double-checking they're all the same person."}
          </p>
        </div>
        {unassigned.length > 0 && (
          <button
            data-testid="button-review-unassigned"
            onClick={() => setShowPanel(true)}
            className="clinical-btn-secondary px-3 py-1.5 text-xs shrink-0"
          >
            Sort them out
          </button>
        )}
        <button
          data-testid="button-dismiss-mixed-history"
          onClick={handleDismiss}
          className="text-clinical-muted hover:text-clinical-ink transition-colors shrink-0"
          aria-label="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {showPanel && (
        <UnassignedReportsPanel
          onClose={() => setShowPanel(false)}
          onChanged={() => {
            getUnassignedReports().then(setUnassigned);
            onResolved?.();
          }}
        />
      )}
    </div>
  );
}
