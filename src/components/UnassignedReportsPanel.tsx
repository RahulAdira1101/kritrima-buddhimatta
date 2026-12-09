import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, FileQuestion, Loader2 } from 'lucide-react';
import {
  getProfiles,
  getUnassignedReports,
  assignReportToProfile,
  createProfile,
  type PatientProfileSummary,
  type UnassignedReport,
} from '../services/profileService';

interface Props {
  onClose: () => void;
  /** Called after at least one report was resolved, so the parent can refresh. */
  onChanged: () => void;
}

/**
 * The real "sort them out" workflow for reports the Patient Identity Guard
 * couldn't confidently place. Each report can be attached to an existing
 * family profile or used to create a new one — never guessed silently.
 */
export default function UnassignedReportsPanel({ onClose, onChanged }: Props) {
  const [reports, setReports] = useState<UnassignedReport[]>([]);
  const [profiles, setProfiles] = useState<PatientProfileSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [addingForId, setAddingForId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newRelationship, setNewRelationship] = useState('');
  const [newSex, setNewSex] = useState<'male' | 'female' | ''>('');

  const load = () => {
    setLoading(true);
    Promise.all([getUnassignedReports(), getProfiles()]).then(([r, p]) => {
      setReports(r);
      setProfiles(p?.profiles ?? []);
      setLoading(false);
    });
  };

  useEffect(load, []);

  const assignExisting = async (reportId: string, profileId: number) => {
    setBusyId(reportId);
    const ok = await assignReportToProfile(reportId, profileId);
    setBusyId(null);
    if (ok) {
      setReports((prev) => prev.filter((r) => r.id !== reportId));
      onChanged();
    }
  };

  const assignNew = async (reportId: string) => {
    if (!newName.trim()) return;
    setBusyId(reportId);
    const result = await createProfile(
      newName.trim(),
      newRelationship.trim() || 'family member',
      undefined,
      reportId,
      newSex || null,
    );
    setBusyId(null);
    if (result.success) {
      setReports((prev) => prev.filter((r) => r.id !== reportId));
      setAddingForId(null);
      setNewName('');
      setNewRelationship('');
      setNewSex('');
      load();
      onChanged();
    }
  };

  return createPortal(
    <div className="clinical-modal clinical-modal-backdrop fixed inset-0 z-[10000] flex items-center justify-center p-4">
      <div className="clinical-modal-panel w-full max-w-lg overflow-hidden max-h-[85vh] flex flex-col">
        <div className="modal-header flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 border border-clinical-ink bg-clinical-monitor flex items-center justify-center">
              <FileQuestion className="w-4 h-4 text-clinical-primary" />
            </div>
            <div>
              <h2 className="modal-title text-base">Sort out these reports</h2>
              <p className="modal-kicker">Assign each one to the right family member</p>
            </div>
          </div>
          <button onClick={onClose} className="modal-close transition-colors p-1" data-testid="button-close-unassigned-panel">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="w-6 h-6 text-clinical-normal-deep animate-spin" />
            </div>
          ) : reports.length === 0 ? (
            <p className="text-sm text-clinical-muted text-center py-6">Nothing left to sort out.</p>
          ) : (
            reports.map((report) => (
              <div key={report.id} className="modal-card px-4 py-3 space-y-2" data-testid={`row-unassigned-${report.id}`}>
                <div>
                  <p className="text-sm font-medium text-clinical-ink">
                    {report.patientName || 'Unknown name'} {report.patientAge ? `· ${report.patientAge}` : ''}
                  </p>
                  <p className="text-xs text-clinical-muted">{report.reportType} · {new Date(report.createdAt).toLocaleDateString()}</p>
                  {report.identityReview?.reasons?.length ? (
                    <p className="text-xs text-clinical-muted mt-1">{report.identityReview.reasons.join(' ')}</p>
                  ) : null}
                </div>

                {addingForId === report.id ? (
                  <div className="space-y-2 pt-1">
                    <input
                      data-testid={`input-new-name-${report.id}`}
                      autoFocus
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Name"
                      className="modal-input w-full px-2 py-1.5 text-sm outline-none"
                    />
                    <input
                      value={newRelationship}
                      onChange={(e) => setNewRelationship(e.target.value)}
                      placeholder="Relationship"
                      className="modal-input w-full px-2 py-1.5 text-sm outline-none"
                    />
                    <select
                      value={newSex}
                      onChange={(e) => setNewSex(e.target.value as 'male' | 'female' | '')}
                      className="modal-input w-full px-2 py-1.5 text-sm outline-none"
                    >
                      <option value="">Sex (optional)</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                    </select>
                    <div className="flex gap-2">
                      <button
                        data-testid={`button-save-new-${report.id}`}
                        onClick={() => assignNew(report.id)}
                        disabled={busyId === report.id || !newName.trim()}
                        className="modal-primary flex-1 py-1.5 text-xs disabled:opacity-40"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => { setAddingForId(null); setNewName(''); setNewRelationship(''); }}
                        className="clinical-btn-secondary flex-1 py-1.5 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {profiles.map((p) => (
                      <button
                        key={p.id}
                        data-testid={`button-assign-${report.id}-${p.id}`}
                        onClick={() => assignExisting(report.id, p.id)}
                        disabled={busyId === report.id}
                        className="clinical-btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
                      >
                        This is {p.displayName}
                      </button>
                    ))}
                    <button
                      data-testid={`button-new-profile-${report.id}`}
                      onClick={() => setAddingForId(report.id)}
                      disabled={busyId === report.id}
                      className="px-3 py-1.5 text-xs text-clinical-primary border border-clinical-ink hover:bg-clinical-monitor transition-colors disabled:opacity-40"
                    >
                      Someone new
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
