import { useEffect, useRef, useState } from 'react';
import { Users, ChevronDown, Plus, Check, Pencil } from 'lucide-react';
import { getProfiles, switchActiveProfile, createProfile, updateProfile, type PatientProfileSummary } from '../services/profileService';

interface Props {
  /** Bumped by the parent to force a refetch (e.g. right after an upload creates a new profile). */
  refreshKey?: number | string;
  onSwitch?: () => void;
}

/**
 * Family profile switcher. Shown once an account has more than one profile,
 * so a single-patient account never sees extra chrome for a feature it
 * doesn't use yet.
 */
export default function ProfileSwitcher({ refreshKey, onSwitch }: Props) {
  const [profiles, setProfiles] = useState<PatientProfileSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRelationship, setNewRelationship] = useState('');
  const [newSex, setNewSex] = useState<'male' | 'female' | ''>('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editSex, setEditSex] = useState<'male' | 'female' | ''>('');
  const [editName, setEditName] = useState('');
  const [editRelationship, setEditRelationship] = useState('');
  const [editApproxAge, setEditApproxAge] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingSwitchId, setPendingSwitchId] = useState<number | null>(null);
  // Snapshot of values at the moment the edit form was opened, used to detect unsaved changes.
  const [editOriginal, setEditOriginal] = useState<{ name: string; relationship: string; approxAge: string; sex: string }>({
    name: '', relationship: '', approxAge: '', sex: '',
  });
  const containerRef = useRef<HTMLDivElement>(null);

  const load = () => {
    getProfiles().then((data) => {
      if (data && Array.isArray(data.profiles)) setProfiles(data.profiles);
    });
  };

  useEffect(() => { load(); }, [refreshKey]);

  // True when the user has changed at least one field since opening the edit form.
  const isDirty =
    editingId !== null && (
      editName         !== editOriginal.name ||
      editRelationship !== editOriginal.relationship ||
      editApproxAge    !== editOriginal.approxAge ||
      editSex          !== editOriginal.sex
    );

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        // If the edit form has unsaved changes, keep it open rather than silently discarding.
        if (isDirty) return;
        setOpen(false);
        setShowAddForm(false);
        setPendingSwitchId(null);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [isDirty]);

  // Warn on tab close / refresh / external navigation while the edit form has unsaved changes.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  if (profiles.length === 0) return null;

  const active = profiles.find((p) => p.isActive) ?? profiles[0];

  const doSwitch = async (profileId: number) => {
    setBusy(true);
    const ok = await switchActiveProfile(profileId);
    setBusy(false);
    if (ok) {
      setOpen(false);
      load();
      onSwitch?.();
    }
  };

  const handleSwitch = (profileId: number) => {
    // If an edit form is open with unsaved changes, ask before discarding.
    if (editingId !== null && isDirty) {
      setPendingSwitchId(profileId);
      return;
    }
    // If editing but no changes, just close the form and switch.
    if (editingId !== null) {
      setEditingId(null);
    }
    doSwitch(profileId);
  };

  const handleAdd = async () => {
    if (!newName.trim()) return;
    setBusy(true);
    const result = await createProfile(
      newName.trim(),
      newRelationship.trim() || 'family member',
      undefined,
      undefined,
      newSex || null,
    );
    setBusy(false);
    if (result.success) {
      setNewName('');
      setNewRelationship('');
      setNewSex('');
      setShowAddForm(false);
      load();
      if (result.id) await doSwitch(result.id);
    }
  };

  const openEdit = (p: PatientProfileSummary) => {
    const sex = p.sex ?? '';
    const approxAge = p.approxAge != null ? String(p.approxAge) : '';
    // Snapshot original values so we can detect unsaved changes later.
    setEditOriginal({
      name: p.displayName,
      relationship: p.relationship,
      approxAge,
      sex,
    });
    setEditingId(p.id);
    setEditSex(sex);
    setEditName(p.displayName);
    setEditRelationship(p.relationship);
    setEditApproxAge(approxAge);
    setEditError(null);
    setPendingSwitchId(null);
    setOpen(true);
  };

  const handleEditSave = async (profileId: number) => {
    if (!editName.trim()) return;
    setEditError(null);
    setBusy(true);
    const age = editApproxAge.trim() ? Number(editApproxAge.trim()) : null;
    const result = await updateProfile(profileId, {
      displayName: editName.trim(),
      relationship: editRelationship.trim() || 'family member',
      approxAge: age !== null && !Number.isNaN(age) ? age : null,
      sex: editSex || null,
    });
    setBusy(false);
    if (!result.success) {
      setEditError(result.error ?? 'Failed to save changes');
      return;
    }
    setEditingId(null);
    setOpen(false);
    load();
    onSwitch?.();
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        data-testid="button-profile-switcher"
        onClick={() => setOpen((v) => !v)}
        className="clinical-btn-secondary flex items-center gap-2 px-3 py-1.5 text-sm"
      >
        <Users className="w-3.5 h-3.5" />
        <span className="max-w-[120px] truncate">{active.displayName}</span>
        {profiles.length > 1 && <ChevronDown className="w-3.5 h-3.5" />}
      </button>

      {open && (
        <div className="absolute top-full right-0 mt-1 border border-clinical-ink bg-clinical-surface shadow-xl z-30 py-1 min-w-[220px]">
          {/* Inline confirmation shown when the user clicks another profile while edit form has unsaved changes */}
          {pendingSwitchId !== null && (
            <div className="px-4 py-3 bg-clinical-monitor/10 border-b border-clinical-monitor/30">
              <p className="text-xs font-medium text-clinical-monitor-deep mb-2">Discard unsaved changes?</p>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    const id = pendingSwitchId;
                    setPendingSwitchId(null);
                    setEditingId(null);
                    doSwitch(id);
                  }}
                  className="flex-1 py-1.5 text-xs bg-clinical-monitor-deep text-white hover:bg-clinical-discuss-deep transition-colors"
                >
                  Discard
                </button>
                <button
                  onClick={() => setPendingSwitchId(null)}
                  className="flex-1 py-1.5 text-xs clinical-btn-secondary"
                >
                  Keep editing
                </button>
              </div>
            </div>
          )}
          {profiles.map((p) => (
            <div key={p.id}>
              {editingId === p.id ? (
                <div className="px-4 py-2 space-y-2">
                  <p className="text-xs font-medium text-clinical-muted">Edit profile</p>
                  <input
                    autoFocus
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Name"
                    className="modal-input w-full px-2 py-1.5 text-sm outline-none"
                  />
                  <input
                    value={editRelationship}
                    onChange={(e) => setEditRelationship(e.target.value)}
                    placeholder="Relationship (e.g. spouse)"
                    className="modal-input w-full px-2 py-1.5 text-sm outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    max={150}
                    value={editApproxAge}
                    onChange={(e) => setEditApproxAge(e.target.value)}
                    placeholder="Approx. age (optional)"
                    className="modal-input w-full px-2 py-1.5 text-sm outline-none"
                  />
                  <select
                    value={editSex}
                    onChange={(e) => setEditSex(e.target.value as 'male' | 'female' | '')}
                    className="modal-input w-full px-2 py-1.5 text-sm outline-none"
                  >
                    <option value="">Sex (unspecified)</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                  {editError && (
                    <p className="text-xs text-clinical-urgent-deep">{editError}</p>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleEditSave(p.id)}
                      disabled={busy || !editName.trim()}
                      className="modal-primary flex-1 py-1.5 text-xs disabled:opacity-40"
                    >
                      Save
                    </button>
                    <button
                      onClick={() => setEditingId(null)}
                      className="clinical-btn-secondary flex-1 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center group">
                  <button
                    data-testid={`option-profile-${p.id}`}
                    onClick={() => handleSwitch(p.id)}
                    disabled={busy}
                    className="flex-1 flex items-center justify-between gap-2 px-4 py-2 hover:bg-clinical-monitor transition-colors text-sm text-clinical-ink text-left"
                  >
                    <span className="flex flex-col">
                      <span>{p.displayName}</span>
                      <span className="text-xs text-clinical-muted capitalize">
                        {p.relationship}
                        {p.approxAge != null ? ` · ${p.approxAge}y` : ''}
                        {p.sex ? ` · ${p.sex}` : ''}
                      </span>
                    </span>
                    {p.isActive && <Check className="w-3.5 h-3.5 text-clinical-normal-deep shrink-0" />}
                  </button>
                  <button
                    data-testid={`button-edit-profile-${p.id}`}
                    onClick={() => openEdit(p)}
                    disabled={busy}
                    title="Edit profile"
                    className="px-2 py-2 opacity-0 group-hover:opacity-100 transition-opacity text-clinical-muted hover:text-clinical-ink"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          ))}
          <div className="border-t border-clinical-ink/20 mt-1 pt-1">
            {!showAddForm ? (
              <button
                data-testid="button-add-family-member"
                onClick={() => setShowAddForm(true)}
                className="w-full flex items-center gap-2 px-4 py-2 hover:bg-clinical-monitor transition-colors text-sm text-clinical-primary"
              >
                <Plus className="w-3.5 h-3.5" /> Add family member
              </button>
            ) : (
              <div className="px-4 py-2 space-y-2">
                <input
                  data-testid="input-new-profile-name"
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Name"
                  className="modal-input w-full px-2 py-1.5 text-sm outline-none"
                />
                <input
                  value={newRelationship}
                  onChange={(e) => setNewRelationship(e.target.value)}
                  placeholder="Relationship (e.g. spouse)"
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
                <button
                  data-testid="button-save-new-profile"
                  onClick={handleAdd}
                  disabled={busy || !newName.trim()}
                  className="modal-primary w-full py-1.5 text-xs disabled:opacity-40"
                >
                  Add
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
