import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, UserCheck } from 'lucide-react';
import { assignReportToProfile, createProfile } from '../services/profileService';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { ensureClinicalFont } from '../lib/ensureClinicalFont';

export interface PendingIdentityReview {
  reportId: string;
  confidence: 'uncertain' | 'different_person';
  matchedProfileId: number | null;
  matchedProfileName?: string;
  extractedName: string | null;
  /** Human-readable reasons from identityMatch — e.g. name similarity, age gap, sex conflict. */
  reasons: string[];
  /** The profile the patient was viewing/uploading as when this report came in.
   * Lets the dialog offer an explicit "still this profile" override that is
   * independent of the guard's best guess (matchedProfileId). */
  activeProfileId?: number | null;
  activeProfileName?: string;
}

interface Props {
  review: PendingIdentityReview;
  onResolved: () => void;
  onDismiss: () => void;
}

/**
 * The report is already saved and its analysis is already available — this
 * dialog only decides which family profile it belongs to. Never blocks
 * access to the just-generated report; "I'll decide later" simply leaves it
 * where the deterministic match put it (or unassigned) for now.
 */
export default function IdentityMismatchDialog({ review, onResolved, onDismiss }: Props) {
  const [mode, setMode] = useState<'ask' | 'addFamily'>('ask');
  const [newName, setNewName] = useState(review.extractedName || '');
  const [relationship, setRelationship] = useState('');
  const [sex, setSex] = useState<'male' | 'female' | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Portalled to <body> on top of the upload dialog — it needs its own trap so
  // the parent dialog's trap does not pull focus back out of it.
  const dialogRef = useDialogFocus<HTMLDivElement>();

  // This is the one clinical-styled surface that can open on a public landing
  // route, where Inter is not part of the initial page load.
  useEffect(() => {
    ensureClinicalFont();
  }, []);

  const isDifferentPerson = review.confidence === 'different_person';
  // No usable name was extracted at all — the "why" copy and button labels
  // below are worded around a similarity score, which is meaningless here.
  const isUnreadableName = !review.extractedName;
  // Whether the guard's best guess already *is* the profile the patient was
  // viewing/uploading as — the common case, and the only one where a plain
  // "yes/no" framing makes sense.
  const suggestedIsActive =
    review.matchedProfileId != null && review.activeProfileId != null && review.matchedProfileId === review.activeProfileId;

  const confirmSamePerson = async () => {
    if (!review.matchedProfileId) return;
    setBusy(true);
    const ok = await assignReportToProfile(review.reportId, review.matchedProfileId);
    setBusy(false);
    if (ok) onResolved();
    else setError('Could not update this report. Please try again.');
  };

  // Explicit override, independent of the guard's best guess: attach to
  // whichever profile the patient was actually viewing/uploading as. Needed
  // because a "different_person" verdict previously offered no way back to
  // the active profile at all — only "add family member" or "defer" — which
  // meant a false positive (e.g. a large age-gap heuristic misfiring) could
  // block a real user from confirming their own report.
  const confirmActiveProfile = async () => {
    if (!review.activeProfileId) return;
    setBusy(true);
    const ok = await assignReportToProfile(review.reportId, review.activeProfileId);
    setBusy(false);
    if (ok) onResolved();
    else setError('Could not update this report. Please try again.');
  };

  const saveAsNewFamilyMember = async () => {
    if (!newName.trim()) return;
    setBusy(true);
    const result = await createProfile(
      newName.trim(),
      relationship.trim() || 'family member',
      undefined,
      review.reportId,
      sex || null,
    );
    setBusy(false);
    if (result.success) onResolved();
    else setError(result.error || 'Could not create the new family profile.');
  };

  return createPortal(
    <div
      ref={dialogRef}
      className="clinical-modal clinical-modal-backdrop fixed inset-0 z-[10000] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="identity-mismatch-title"
    >
      <div className="clinical-modal-panel w-full max-w-md overflow-hidden">
        <div className="modal-header flex items-center gap-3 px-6 py-4">
          <div className="w-8 h-8 border border-clinical-ink bg-clinical-monitor flex items-center justify-center">
            <AlertTriangle className="w-4 h-4 text-clinical-ink" />
          </div>
          <div>
            <h2 className="modal-title text-base" id="identity-mismatch-title">
              {isUnreadableName
                ? "We couldn't confirm the patient name"
                : isDifferentPerson
                  ? "This doesn't look like the same person"
                  : 'Quick check'}
            </h2>
            <p className="modal-kicker">Keeping everyone's history separate</p>
          </div>
        </div>

        <div className="px-6 py-5 space-y-4">
          {mode === 'ask' ? (
            <>
              <p className="text-sm text-clinical-ink">
                {isUnreadableName
                  ? "The name field on this report didn't come through clearly. Who is this report for?"
                  : isDifferentPerson
                    ? `This report is for "${review.extractedName || 'someone'}", which doesn't match ${review.matchedProfileName ? `"${review.matchedProfileName}"` : 'your existing profile'}. Is this a different family member?`
                    : `This report looks like it might be for ${review.matchedProfileName ? `"${review.matchedProfileName}"` : 'a different profile'} — is that right?`}
              </p>

              {review.reasons.length > 0 && (
                <div className="rounded border border-clinical-rule bg-clinical-canvas px-4 py-3 space-y-1">
                  <p className="text-xs font-medium text-clinical-muted uppercase tracking-wide mb-1">Why we're asking</p>
                  <ul className="space-y-1">
                    {review.reasons.map((reason, i) => (
                      <li key={i} className="text-xs text-clinical-ink flex gap-2">
                        <span className="mt-0.5 text-clinical-muted shrink-0">•</span>
                        <span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {error && <p className="text-sm text-clinical-urgent-deep">{error}</p>}

              <div className="space-y-2">
                {review.matchedProfileId && (
                  <button
                    data-testid="button-confirm-same-person"
                    onClick={confirmSamePerson}
                    disabled={busy}
                    className="modal-primary w-full py-2.5 text-sm flex items-center justify-center gap-2 disabled:opacity-40"
                  >
                    <UserCheck className="w-4 h-4" />
                    {isUnreadableName
                      ? 'This is me'
                      : suggestedIsActive
                        ? "Yes, that's correct"
                        : `Attach to ${review.matchedProfileName || 'that profile'} instead`}
                  </button>
                )}
                {!suggestedIsActive && review.activeProfileId != null && (
                  <button
                    data-testid="button-confirm-active-profile"
                    onClick={confirmActiveProfile}
                    disabled={busy}
                    className="clinical-btn-secondary w-full py-2.5 text-sm"
                  >
                    Still {review.activeProfileName || 'this profile'} — recorded differently
                  </button>
                )}
                <button
                  data-testid="button-add-as-family-member"
                  onClick={() => setMode('addFamily')}
                  disabled={busy}
                  className="clinical-btn-secondary w-full py-2.5 text-sm"
                >
                  It's someone else — add a family profile
                </button>
                <button
                  data-testid="button-decide-later"
                  onClick={onDismiss}
                  disabled={busy}
                  className="w-full py-2 text-sm text-clinical-muted hover:text-clinical-ink transition-colors"
                >
                  I'll sort this out later
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-clinical-ink">Who is this report for?</p>
              {error && <p className="text-sm text-clinical-urgent-deep">{error}</p>}
              <input
                data-testid="input-family-member-name"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Name"
                className="modal-input w-full px-3 py-2.5 text-sm outline-none"
              />
              <input
                data-testid="input-family-member-relationship"
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                placeholder="Relationship (e.g. spouse, child)"
                className="modal-input w-full px-3 py-2.5 text-sm outline-none"
              />
              <select
                data-testid="select-family-member-sex"
                value={sex}
                onChange={(e) => setSex(e.target.value as 'male' | 'female' | '')}
                className="modal-input w-full px-3 py-2.5 text-sm outline-none"
              >
                <option value="">Sex (optional)</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
              <button
                data-testid="button-save-family-member"
                onClick={saveAsNewFamilyMember}
                disabled={busy || !newName.trim()}
                className="modal-primary w-full py-2.5 text-sm disabled:opacity-40"
              >
                Save and attach this report
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
