import '../styles/clinical-font.css';
import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { sensitiveSessionStorage as localStorage } from '../privacy/storage';
import { privacyFetch as fetch } from '../privacy/client';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ReferenceLine,
  ReferenceArea, ResponsiveContainer, CartesianGrid
} from 'recharts';
import { ArrowLeft, TrendingUp, TrendingDown, Minus, Mail, CheckCircle, X, Loader2, Activity, AlertCircle, Upload, Pencil, Download, Share2, Bell, BellOff } from 'lucide-react';
import { AnalysisResults, Finding } from '../components/LandingPage';
import UploadNewReportModal from '../components/UploadNewReportModal';
import ProfileSwitcher from '../components/ProfileSwitcher';
import MixedHistoryPrompt from '../components/MixedHistoryPrompt';
import { trackEvent } from '../lib/analytics';
import { PDF_COLOR, PDF_FONT, type Rgb } from '../lib/pdfBrand';
import DietChartModal from '../components/DietChartModal';
import { outdatedRecoveryTipsKey, readRecoveryTimelineState, recoveryTimelineKey, type RecoveryTimeline } from '../lib/recoveryTimeline';

// ─── Diet Progress Tracker ───────────────────────────────────────────────────

export interface MilestoneEntry {
  completed: boolean;
  completedAt: string | null;
  note: string;
}

export interface DietProgress {
  startDate: string;
  milestones: Record<string, MilestoneEntry>;
}

export const RECOVERY_MILESTONES = [
  { id: 'week1',      label: 'Week 1',     sublabel: 'First steps & initial adjustment',   icon: '🌱' },
  { id: 'weeks2to4',  label: 'Weeks 2–4',  sublabel: 'Building healthy daily habits',      icon: '📈' },
  { id: 'months2to3', label: 'Months 2–3', sublabel: 'Follow-up blood tests scheduled',    icon: '🔬' },
  { id: 'longTerm',   label: '6+ Months',  sublabel: 'Target levels achieved — celebrate!', icon: '🏆' },
] as const;

/**
 * jsPDF's built-in (standard-14) fonts only support the WinAnsi (cp1252)
 * character set. AI-generated recovery tips can contain arrows, check marks, fancy
 * quotes, or other Unicode symbols that would silently render as blank spaces
 * or garbage glyphs. This maps common typographic characters to safe
 * equivalents and replaces anything else outside cp1252 with '?' so the text
 * is always visibly rendered rather than silently dropped.
 */
export function toPdfSafeText(text: string): string {
  const replacements: Record<string, string> = {
    '\u2018': "'", '\u2019': "'", '\u201A': "'",           // smart single quotes
    '\u201C': '"', '\u201D': '"', '\u201E': '"',           // smart double quotes
    '\u2013': '-', '\u2014': '-', '\u2212': '-',           // en/em dash, minus
    '\u2026': '...',                                        // ellipsis
    '\u2192': '->', '\u2190': '<-', '\u2194': '<->',       // arrows
    '\u2191': '^', '\u2193': 'v',
    '\u2022': '-', '\u00B7': '-',                          // bullets
    '\u2713': '[x]', '\u2714': '[x]', '\u2717': '[ ]', '\u2718': '[ ]', // checks
    '\u00A0': ' ',                                          // nbsp
    '\u20B9': 'Rs. ',                                       // rupee sign
  };
  let out = '';
  for (const ch of text.normalize('NFC')) {
    if (ch in replacements) {
      out += replacements[ch];
    } else if (ch.charCodeAt(0) <= 0xFF) {
      out += ch; // Latin-1 range is safe in jsPDF standard fonts
    } else {
      // Try to decompose accented characters (e.g. ā → a); fall back to '?'
      const decomposed = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      out += decomposed.length > 0 && decomposed.charCodeAt(0) <= 0xFF ? decomposed : '?';
    }
  }
  return out;
}

function defaultProgress(): DietProgress {
  return {
    startDate: new Date().toISOString().slice(0, 10),
    milestones: Object.fromEntries(
      RECOVERY_MILESTONES.map(m => [m.id, { completed: false, completedAt: null, note: '' }])
    ),
  };
}

export function DietProgressTracker({ email, abnormalCount, abnormalFindings, onRegenerateDietChart }: {
  email: string;
  abnormalCount: number;
  abnormalFindings: Finding[];
  onRegenerateDietChart?: () => void;
}) {
  const storageKey  = `kb_diet_progress_${email}`;
  const pendingKey  = `kb_diet_progress_pending_${email}`;
  const timelineKey = recoveryTimelineKey(email);
  const outdatedKey = outdatedRecoveryTipsKey(email);

  const [timelineState, setTimelineState] = useState(() => readRecoveryTimelineState(email));
  const { timeline: recoveryTimeline, outdated: tipsOutdated } = timelineState;

  // Re-read timeline on storage changes and same-tab chart generation.
  useEffect(() => {
    const refreshTimeline = () => {
      const next = readRecoveryTimelineState(email);
      if (next.timeline) localStorage.removeItem(outdatedKey);
      setTimelineState(next);
    };
    refreshTimeline();
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ email?: string }>).detail;
      if (detail?.email !== email) return;
      refreshTimeline();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === timelineKey || e.key === outdatedKey) refreshTimeline();
    };
    const onCleared = (e: Event) => {
      const detail = (e as CustomEvent<{ email?: string; outdated?: boolean }>).detail;
      if (detail && detail.email !== email) return;
      const markedOutdated = readRecoveryTimelineState(email).outdated;
      setTimelineState(previous => ({
        timeline: null,
        outdated: detail?.outdated ?? (markedOutdated || (!!detail && !!previous.timeline)),
      }));
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('kb-recovery-timeline-updated', onUpdated);
    window.addEventListener('kb-recovery-timeline-cleared', onCleared);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('kb-recovery-timeline-updated', onUpdated);
      window.removeEventListener('kb-recovery-timeline-cleared', onCleared);
    };
  }, [timelineKey, outdatedKey, email]);

  // Load initial progress from localStorage (fast, synchronous)
  const localProgress = (): DietProgress => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as DietProgress;
        if (typeof parsed.startDate === 'string' && parsed.milestones && typeof parsed.milestones === 'object') {
          return parsed;
        }
      }
    } catch { /* ignore */ }
    return defaultProgress();
  };

  const [progress, setProgress] = useState<DietProgress>(localProgress);

  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [noteText, setNoteText]       = useState('');
  // Shown beneath the note editor when a server refresh brought a different
  // saved note for the milestone currently being edited.
  const [noteConflictWarning, setNoteConflictWarning] = useState(false);
  // Ref mirrors editingNote so applyServerRecord (called from effects with
  // stale closures) always reads the current value.
  const editingNoteRef = useRef<string | null>(null);
  useEffect(() => { editingNoteRef.current = editingNote; }, [editingNote]);
  // The saved note value for the milestone at the moment editing began.
  // A conflict exists only when a server refresh brings a note that differs
  // from this baseline (i.e. another device saved something newer) — the
  // patient's own unsaved typing must not trigger the warning.
  const editBaselineNoteRef = useRef('');
  // Any conflict warning is scoped to the milestone being edited; clear it
  // whenever the editor target changes (open, close, or switch milestone).
  useEffect(() => { setNoteConflictWarning(false); }, [editingNote]);
  const [editingStart, setEditingStart] = useState(false);
  const [shareToast, setShareToast]   = useState<string | null>(null);
  const shareToastTimerRef            = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [reminderToast, setReminderToast] = useState<string | null>(null);
  const reminderToastTimerRef         = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [syncToast, setSyncToast]     = useState(false);
  const syncToastTimerRef             = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pdfErrorToast, setPdfErrorToast] = useState<string | null>(null);
  const pdfErrorToastTimerRef         = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear all toast timers when the component unmounts so no setState fires
  // on an unmounted component (avoids memory leaks and React warnings).
  useEffect(() => {
    return () => {
      if (shareToastTimerRef.current)    clearTimeout(shareToastTimerRef.current);
      if (reminderToastTimerRef.current) clearTimeout(reminderToastTimerRef.current);
      if (syncToastTimerRef.current)     clearTimeout(syncToastTimerRef.current);
      if (pdfErrorToastTimerRef.current) clearTimeout(pdfErrorToastTimerRef.current);
    };
  }, []);
  const [emailRemindersEnabled, setEmailRemindersEnabled] = useState(false);
  const [reminderTogglingLoading, setReminderTogglingLoading] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [clipboardFallbackText, setClipboardFallbackText] = useState<string | null>(null);
  // True when a POST to /api/diet-progress failed (e.g. offline) and is
  // queued in localStorage for retry once the network comes back.
  const [pendingSync, setPendingSync] = useState<boolean>(() => {
    if (!email) return false;
    try { return !!localStorage.getItem(`kb_diet_progress_pending_${email}`); } catch { return false; }
  });

  // Tracks the server's last-known updated_at for this record.
  // Stored in a ref so syncToServer always reads the current value without
  // stale-closure issues, even when called rapidly.
  const serverUpdatedAtRef = useRef<string | null>(null);

  // Helper: apply a server record to local state and ref.
  // Pass showToast=true from re-sync paths (visibility change, 409) so the
  // patient is told their view was refreshed.  The initial mount fetch leaves
  // it false so no toast appears on first load.
  // noteText (the in-flight textarea value) is a separate state variable and
  // is intentionally NOT touched here, so any note the patient is mid-typing
  // is preserved even when the server record overwrites the rest of the state.
  const applyServerRecord = (
    record: { start_date: string; milestones: Record<string, any>; updated_at?: string },
    showToast = false,
  ) => {
    const serverProgress: DietProgress = {
      startDate: record.start_date,
      milestones: record.milestones as Record<string, any>,
    };
    setProgress(serverProgress);
    if (record.updated_at) serverUpdatedAtRef.current = record.updated_at;
    try { localStorage.setItem(storageKey, JSON.stringify(serverProgress)); } catch { /* ignore */ }
    if (showToast) {
      // If the patient is mid-editing a note and the server record has a
      // different saved note for that milestone, warn them before they save.
      const editingId = editingNoteRef.current;
      if (editingId !== null) {
        const serverNote = serverProgress.milestones[editingId]?.note ?? '';
        if (serverNote !== editBaselineNoteRef.current) {
          setNoteConflictWarning(true);
          // Update the baseline so the same server note doesn't re-trigger
          // the warning on subsequent refreshes after a dismissal.
          editBaselineNoteRef.current = serverNote;
        }
      }
      setSyncToast(true);
      if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
      syncToastTimerRef.current = setTimeout(() => setSyncToast(false), 4000);
    }
  };

  // On mount: fetch email reminder preference from server
  useEffect(() => {
    if (!email) return;
    fetch(`/api/diet-charts/email-reminders?email=${encodeURIComponent(email)}`)
      .then(r => r.ok ? r.json() : null)
      .then((data: { email_reminders_enabled: boolean } | null) => {
        if (data && typeof data.email_reminders_enabled === 'boolean') {
          setEmailRemindersEnabled(data.email_reminders_enabled);
        }
      })
      .catch(() => { /* server unavailable — default true remains */ });
  }, [email]); // eslint-disable-line react-hooks/exhaustive-deps

  // On mount: fetch server progress and use it as source of truth
  useEffect(() => {
    if (!email) return;
    fetch(`/api/diet-progress?email=${encodeURIComponent(email)}`)
      .then(r => r.ok ? r.json() : null)
      .then((record: { start_date: string; milestones: Record<string, any>; updated_at?: string } | null) => {
        if (!record) return;
        applyServerRecord(record);
      })
      .catch(() => { /* server unavailable — localStorage fallback already loaded */ });
  }, [email]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-fetch server state when the tab regains visibility.
  // This prevents a tab that was idle from overwriting newer data saved by
  // another tab or device when the patient switches back to it.
  useEffect(() => {
    if (!email) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      fetch(`/api/diet-progress?email=${encodeURIComponent(email)}`)
        .then(r => r.ok ? r.json() : null)
        .then((record: { start_date: string; milestones: Record<string, any>; updated_at?: string } | null) => {
          if (!record) return;
          // Only apply if server has a newer record than we last saw
          if (
            !serverUpdatedAtRef.current ||
            (record.updated_at && new Date(record.updated_at) > new Date(serverUpdatedAtRef.current))
          ) {
            applyServerRecord(record, true);
          }
        })
        .catch(() => { /* offline — keep current state */ });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [email]); // eslint-disable-line react-hooks/exhaustive-deps

  // Push progress to server.  Includes the client's last-known updatedAt so the
  // server can reject writes that are older than its stored record (409 Conflict).
  // On a 409 the server returns the current record which we apply locally so the
  // tab stays in sync rather than silently losing the patient's newer data.
  // On a network failure the payload is persisted to `pendingKey` in localStorage
  // and retried automatically when the `online` event fires.
  const syncToServer = (updated: DietProgress) => {
    fetch('/api/diet-progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        startDate: updated.startDate,
        milestones: updated.milestones,
        clientUpdatedAt: serverUpdatedAtRef.current,
      }),
    })
      .then(async (r) => {
        if (r.status === 409) {
          // Another tab saved newer data — adopt the server's record
          const current: { start_date: string; milestones: Record<string, any>; updated_at?: string } | null = await r.json();
          if (current && current.start_date) applyServerRecord(current, true);
        } else if (r.ok) {
          const saved: { updated_at?: string } = await r.json();
          if (saved.updated_at) serverUpdatedAtRef.current = saved.updated_at;
          // Sync succeeded — clear any pending-retry entry
          try { localStorage.removeItem(pendingKey); } catch { /* ignore */ }
          setPendingSync(false);
        }
      })
      .catch(() => {
        // Offline or network error — queue the update for retry when back online
        try { localStorage.setItem(pendingKey, JSON.stringify(updated)); } catch { /* ignore */ }
        setPendingSync(true);
      });
  };

  // When the browser comes back online, flush any queued-but-unsynced progress.
  useEffect(() => {
    if (!email) return;
    const flush = () => {
      try {
        const raw = localStorage.getItem(pendingKey);
        if (!raw) return;
        const queued = JSON.parse(raw) as DietProgress;
        localStorage.removeItem(pendingKey);
        setPendingSync(false);
        syncToServer(queued);
      } catch { /* ignore */ }
    };
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [email]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (updated: DietProgress) => {
    setProgress(updated);
    try { localStorage.setItem(storageKey, JSON.stringify(updated)); } catch { /* ignore */ }
    syncToServer(updated);
  };

  const toggleMilestone = (id: string) => {
    const cur = progress.milestones[id] ?? { completed: false, completedAt: null, note: '' };
    save({
      ...progress,
      milestones: {
        ...progress.milestones,
        [id]: { ...cur, completed: !cur.completed, completedAt: !cur.completed ? new Date().toISOString().slice(0, 10) : null },
      },
    });
  };

  const saveNote = (id: string) => {
    const cur = progress.milestones[id] ?? { completed: false, completedAt: null, note: '' };
    save({ ...progress, milestones: { ...progress.milestones, [id]: { ...cur, note: noteText } } });
    setEditingNote(null);
    setNoteText('');
    setNoteConflictWarning(false);
  };

  const resetProgress = () => {
    const fresh = defaultProgress();
    save(fresh);
  };

  const toggleEmailReminders = async () => {
    if (reminderTogglingLoading) return;
    const previous = emailRemindersEnabled;
    const next = !previous;
    setReminderTogglingLoading(true);
    setEmailRemindersEnabled(next); // optimistic update
    const rollback = () => {
      setEmailRemindersEnabled(previous);
      setReminderToast("Couldn't save your email preference — please try again.");
      if (reminderToastTimerRef.current) clearTimeout(reminderToastTimerRef.current);
      reminderToastTimerRef.current = setTimeout(() => setReminderToast(null), 4000);
    };
    try {
      const res = await fetch('/api/diet-charts/email-reminders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, enabled: next }),
      });
      if (!res.ok) rollback();
    } catch { rollback(); }
    finally { setReminderTogglingLoading(false); }
  };

  const exportProgressReport = async () => {
    if (pdfExporting) return;
    setPdfExporting(true);
    try {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 15;
    const contentW = pageW - margin * 2;
    // Do not show a partial address or a string of '?' as a patient identifier.
    const unsupportedPatientScript = Array.from(email.normalize('NFC'))
      .some(ch => ch !== '?' && toPdfSafeText(ch).includes('?'));
    const patientLabel = toPdfSafeText(unsupportedPatientScript
      ? 'Not shown (unsupported script)'
      : email || 'Patient');
    const exportDate = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

    // Computed values needed here (also computed below in render path)
    const completedNow = RECOVERY_MILESTONES.filter(m => progress.milestones[m.id]?.completed).length;
    const pctNow = Math.round((completedNow / RECOVERY_MILESTONES.length) * 100);
    const daysSinceStartNow = Math.max(0, Math.floor((Date.now() - new Date(progress.startDate).getTime()) / 86_400_000));

    let y = margin;

    // ── Helper: add a new page when close to bottom ───────────────────────────
    const checkPageBreak = (needed = 10) => {
      if (y + needed > pageH - margin) {
        doc.addPage();
        y = margin;
      }
    };

    // ── Helper: draw a section heading ────────────────────────────────────────
    // Headings carry the display (serif) register, with a cobalt rule to the
    // left — the same wayfinding the app uses, in the palette's action colour.
    const sectionHeading = (title: string) => {
      checkPageBreak(14);
      doc.setFillColor(...PDF_COLOR.mist);
      doc.roundedRect(margin, y, contentW, 9, 2, 2, 'F');
      doc.setFillColor(...PDF_COLOR.primary);
      doc.rect(margin, y, 1.6, 9, 'F');
      doc.setFont(PDF_FONT.display, 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...PDF_COLOR.ink);
      doc.text(title, margin + 4.5, y + 6.2);
      y += 13;
    };

    // ── Cover header band ─────────────────────────────────────────────────────
    // Identity moment: the navy foundation, not a zone colour — a masthead
    // must not read as a clinical verdict about the patient's results.
    doc.setFillColor(...PDF_COLOR.navy);
    doc.roundedRect(margin, y, contentW, 32, 3, 3, 'F');

    doc.setFont(PDF_FONT.mono, 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...PDF_COLOR.onNavyMuted);
    doc.text('KRITRIMA BUDDHIMATTA \u2014 RECOVERY PROGRESS JOURNAL', margin + 4, y + 7);

    doc.setFont(PDF_FONT.display, 'bold');
    doc.setFontSize(17);
    doc.setTextColor(...PDF_COLOR.surface);
    doc.text('Recovery Progress Report', margin + 4, y + 15.5);

    doc.setFont(PDF_FONT.body, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...PDF_COLOR.onNavyMuted);
    doc.text(`Patient: ${patientLabel}   |   Exported: ${exportDate}`, margin + 4, y + 22);

    // Stats pills inside header — cobalt on navy (an earlier white-with-alpha
    // fill was read by jsPDF as a 4-channel CMYK colour, not a translucent
    // white, so the pills came out an unbranded muddy tone).
    const stats = [`${completedNow}/${RECOVERY_MILESTONES.length} milestones`, `${pctNow}% complete`, `Day ${daysSinceStartNow + 1}`];
    let pillX = margin + 4;
    doc.setFont(PDF_FONT.mono, 'bold');
    doc.setFontSize(7);
    stats.forEach(stat => {
      const tw = doc.getTextWidth(stat);
      doc.setFillColor(...PDF_COLOR.primary);
      doc.roundedRect(pillX - 1.5, y + 25, tw + 5, 5, 1.5, 1.5, 'F');
      doc.setFont(PDF_FONT.mono, 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...PDF_COLOR.surface);
      doc.text(stat, pillX, y + 28.5);
      pillX += tw + 9;
    });

    y += 37;

    if (unsupportedPatientScript) {
      // A reversible ASCII reference preserves the complete address without
      // requiring a different font or mistaking a Latin fragment for the patient.
      doc.setFont(PDF_FONT.body, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...PDF_COLOR.ink);
      doc.text('Patient reference (URL-encoded email):', margin, y);
      y += 5;
      doc.setFont(PDF_FONT.mono, 'normal');
      doc.setFontSize(7);
      const referenceLines = doc.splitTextToSize(encodeURIComponent(email), contentW - 1) as string[];
      referenceLines.forEach(line => {
        checkPageBreak(5);
        doc.text(line, margin, y);
        y += 4;
      });
      y += 5;
    }

    // ── Section 1: Abnormal Parameters ───────────────────────────────────────
    sectionHeading('Abnormal Parameters Under Recovery');

    if (abnormalFindings.length === 0) {
      doc.setFont(PDF_FONT.body, 'italic');
      doc.setFontSize(9);
      doc.setTextColor(...PDF_COLOR.slate);
      doc.text('No abnormal parameters recorded.', margin + 3, y);
      y += 8;
    } else {
      // Table header — column labels are eyebrows, so they take the mono face.
      const colW = [contentW * 0.40, contentW * 0.22, contentW * 0.22, contentW * 0.16];
      const cols = ['Parameter', 'Your Value', 'Normal Range', 'Status'];
      doc.setFillColor(...PDF_COLOR.bg);
      doc.rect(margin, y, contentW, 7, 'F');
      doc.setFont(PDF_FONT.mono, 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...PDF_COLOR.muted);
      let cx = margin + 2;
      cols.forEach((col, i) => { doc.text(col, cx, y + 5); cx += colW[i]; });
      y += 7;

      // Table rows — the value and status carry the zone meaning: a critical
      // reading is Alert Red (risk), one to watch is Amber. The value itself
      // is a lab number, so it renders in the mono face.
      abnormalFindings.forEach((f, idx) => {
        checkPageBreak(8);
        if (idx % 2 === 0) {
          doc.setFillColor(...PDF_COLOR.bg);
          doc.rect(margin, y, contentW, 7, 'F');
        }
        const zoneColor: Rgb = f.status === 'critical' ? PDF_COLOR.urgentDeep : PDF_COLOR.monitorDeep;

        doc.setFont(PDF_FONT.body, 'bold'); doc.setFontSize(8.5); doc.setTextColor(...PDF_COLOR.ink);
        doc.text(toPdfSafeText(f.parameter), margin + 2, y + 5);
        doc.setFont(PDF_FONT.mono, 'bold'); doc.setFontSize(8); doc.setTextColor(...zoneColor);
        doc.text(toPdfSafeText(f.value), margin + colW[0] + 2, y + 5);
        doc.setFont(PDF_FONT.mono, 'normal'); doc.setFontSize(8); doc.setTextColor(...PDF_COLOR.muted);
        doc.text(toPdfSafeText(f.normalRange || '\u2014'), margin + colW[0] + colW[1] + 2, y + 5);
        doc.setFont(PDF_FONT.mono, 'bold'); doc.setFontSize(7.5); doc.setTextColor(...zoneColor);
        doc.text(toPdfSafeText(f.status.toUpperCase()), margin + colW[0] + colW[1] + colW[2] + 2, y + 5);
        y += 7;
      });
      y += 4;
    }

    // ── Section 2: Milestone Progress ────────────────────────────────────────
    sectionHeading('Milestone Progress');

    RECOVERY_MILESTONES.forEach((ms, idx) => {
      checkPageBreak(22);
      const entry = progress.milestones[ms.id] ?? { completed: false, completedAt: null, note: '' };
      const prevsDone = RECOVERY_MILESTONES.slice(0, idx).every(m => progress.milestones[m.id]?.completed);
      const isActive = !entry.completed && prevsDone;

      // Same colour language as the on-screen tracker: a completed milestone
      // is Emerald (healthy / done), the one in progress is cobalt (the action
      // colour, not a clinical state), and anything still pending is neutral.
      const accent: Rgb = entry.completed ? PDF_COLOR.normalDeep : isActive ? PDF_COLOR.primary : PDF_COLOR.slate;
      const [borderR, borderG, borderB] = accent;
      const [bgR, bgG, bgB] = entry.completed || isActive ? PDF_COLOR.bg : PDF_COLOR.surface;

      const statusLabel = entry.completed ? 'Completed' : isActive ? 'In Progress' : 'Pending';
      const completedDate = entry.completed && entry.completedAt
        ? new Date(entry.completedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
        : null;
      const tipText = toPdfSafeText(recoveryTimeline?.[ms.id as keyof RecoveryTimeline] || '');

      // Pre-compute wrapped tip/note lines so the block height accounts for
      // every wrapped line (a long note previously overflowed the fixed-height
      // block and obscured the next milestone).  splitTextToSize measures with
      // the current font, so set it to match the render settings below.
      doc.setFont(PDF_FONT.body, 'italic');
      doc.setFontSize(7.5);
      const tipLines = tipText
        ? (doc.splitTextToSize(`Tip: ${tipText}`, contentW - 10) as string[])
        : [];
      const safeNote = entry.note ? toPdfSafeText(entry.note) : '';
      const noteLines = safeNote
        ? (doc.splitTextToSize(`Note: ${safeNote}`, contentW - 10) as string[])
        : [];
      const totalInnerLines = tipLines.length + noteLines.length;
      const innerStart = completedDate ? 14 : 11; // first inner-text baseline offset from block top
      // Each inner line advances 4mm; keep ~3mm padding below the last baseline.
      const blockH = totalInnerLines > 0 ? innerStart + totalInnerLines * 4 - 1 : 10;

      checkPageBreak(blockH + 4);
      doc.setFillColor(bgR, bgG, bgB);
      doc.setDrawColor(borderR, borderG, borderB);
      // Oversized notes paginate below. Keep their card within this page's
      // content area; continuation lines intentionally have no background.
      const visibleBlockH = Math.min(blockH, pageH - margin - y);
      doc.roundedRect(margin, y, contentW, visibleBlockH, 2, 2, 'FD');

      // Milestone label
      doc.setFont(PDF_FONT.display, 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(borderR, borderG, borderB);
      doc.text(`${ms.label}  ·  ${ms.sublabel}`, margin + 4, y + 6.5);

      // Status badge
      const labelW = doc.getTextWidth(`${ms.label}  ·  ${ms.sublabel}`) + 8;
      doc.setFont(PDF_FONT.mono, 'bold');
      doc.setFontSize(7);
      doc.text(statusLabel, margin + labelW, y + 6.5);

      // Completion date
      if (completedDate) {
        doc.setFont(PDF_FONT.mono, 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...PDF_COLOR.muted);
        doc.text(`Completed: ${completedDate}`, margin + 4, y + 11);
      }

      let innerY = y + (completedDate ? 14 : 11);

      // Recovery tip
      if (tipLines.length > 0) {
        doc.setFont(PDF_FONT.body, 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(borderR, borderG, borderB);
        tipLines.forEach((line: string) => {
          // If this line would land past the bottom margin, start a new page.
          if (innerY > pageH - margin) {
            doc.addPage();
            y = margin;
            innerY = margin + 6;
          }
          doc.text(line, margin + 4, innerY);
          innerY += 4;
        });
      }

      // Personal note
      if (noteLines.length > 0) {
        doc.setFont(PDF_FONT.body, 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(...PDF_COLOR.muted);
        noteLines.forEach((line: string) => {
          // If this line would land past the bottom margin, start a new page.
          if (innerY > pageH - margin) {
            doc.addPage();
            y = margin;
            innerY = margin + 6;
          }
          doc.text(line, margin + 4, innerY);
          innerY += 4;
        });
      }

      // Advance y to wherever the last rendered line actually landed (this
      // correctly accounts for pagination that may have reset y mid-block).
      y = innerY + 3;
    });

    y += 2;

    // ── Section 3: Recovery Timeline ─────────────────────────────────────────
    const timelineTips = RECOVERY_MILESTONES.filter(ms => recoveryTimeline?.[ms.id as keyof RecoveryTimeline]);
    if (timelineTips.length > 0) {
      sectionHeading('Personalised Recovery Timeline');
      timelineTips.forEach(ms => {
        const tip = toPdfSafeText(recoveryTimeline![ms.id as keyof RecoveryTimeline]);
        checkPageBreak(14);
        // Teal — the neutral/informational zone. A tip is guidance, not a
        // verdict, so it must not borrow Emerald, Amber or Alert Red.
        doc.setFillColor(...PDF_COLOR.bg);
        doc.setDrawColor(...PDF_COLOR.teal);
        doc.roundedRect(margin, y, contentW, 4, 1, 1, 'F');
        // accent bar
        doc.setFillColor(...PDF_COLOR.teal);
        doc.rect(margin, y, 2.5, 4 + doc.splitTextToSize(tip, contentW - 12).length * 4 + 4, 'F');

        doc.setFont(PDF_FONT.display, 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...PDF_COLOR.ink);
        doc.text(`${ms.label}`, margin + 6, y + 3.5);
        y += 6;

        const tipLines = doc.splitTextToSize(tip, contentW - 10) as string[];
        doc.setFont(PDF_FONT.body, 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...PDF_COLOR.muted);
        tipLines.forEach((line: string) => {
          checkPageBreak(5);
          doc.text(line, margin + 6, y);
          y += 4;
        });
        y += 4;
      });
    }

    // ── Footer ────────────────────────────────────────────────────────────────
    const totalPages = (doc.internal as unknown as { getNumberOfPages: () => number }).getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setDrawColor(...PDF_COLOR.border);
      doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
      doc.setFont(PDF_FONT.body, 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...PDF_COLOR.slate);
      doc.text('Generated by Kritrima Buddhimatta · AI-Powered Medical Analysis · Made in India', margin, pageH - 7.5);
      doc.setFont(PDF_FONT.mono, 'normal');
      doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 7.5, { align: 'right' });
    }

    doc.save(`recovery-progress-${(email || 'Patient').replace(/[^a-z0-9]/gi, '-').toLowerCase()}.pdf`);
    trackEvent('progress_report_pdf_downloaded');
    } catch (err) {
      // PDF generation failed — UI is reset in the finally block below.
      // We swallow the error here so it does not surface as an unhandled
      // promise rejection (the button has already been visually reset).
      console.error('PDF export failed:', err);
      setPdfErrorToast("Couldn't generate the PDF — please try again.");
      if (pdfErrorToastTimerRef.current) clearTimeout(pdfErrorToastTimerRef.current);
      pdfErrorToastTimerRef.current = setTimeout(() => setPdfErrorToast(null), 4000);
    } finally {
      setPdfExporting(false);
    }
  };

  const shareProgressReport = async () => {
    const exportDate = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    const completedNow = RECOVERY_MILESTONES.filter(m => progress.milestones[m.id]?.completed).length;
    const pctNow = Math.round((completedNow / RECOVERY_MILESTONES.length) * 100);
    const daysSinceStartNow = Math.max(0, Math.floor((Date.now() - new Date(progress.startDate).getTime()) / 86_400_000));

    const lines: string[] = [
      '🩺 Recovery Progress Report',
      `Patient: ${email}`,
      `Exported: ${exportDate}`,
      `Progress: ${completedNow}/${RECOVERY_MILESTONES.length} milestones · ${pctNow}% complete · Day ${daysSinceStartNow + 1}`,
      '',
      '📋 Milestone Summary',
    ];

    RECOVERY_MILESTONES.forEach(ms => {
      const entry = progress.milestones[ms.id] ?? { completed: false, completedAt: null, note: '' };
      const status = entry.completed
        ? `✅ Completed${entry.completedAt ? ' on ' + new Date(entry.completedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}`
        : '⏳ Pending';
      lines.push(`${ms.icon} ${ms.label} — ${ms.sublabel}`);
      lines.push(`   ${status}`);
      if (entry.note) lines.push(`   📝 "${entry.note}"`);
    });

    lines.push('');
    lines.push('Generated by Kritrima Buddhimatta · AI-Powered Medical Analysis');

    const text = lines.join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: 'Recovery Progress Report', text });
        trackEvent('progress_shared', { method: 'share_sheet' });
      } catch (err) {
        // User cancelled share — no toast needed
        if ((err as DOMException).name !== 'AbortError') {
          setShareToast('Could not open share sheet. Try copying instead.');
          if (shareToastTimerRef.current) clearTimeout(shareToastTimerRef.current);
          shareToastTimerRef.current = setTimeout(() => setShareToast(null), 3000);
        }
      }
    } else {
      try {
        await navigator.clipboard.writeText(text);
        trackEvent('progress_shared', { method: 'clipboard' });
        setShareToast('Progress summary copied to clipboard!');
        if (shareToastTimerRef.current) clearTimeout(shareToastTimerRef.current);
        shareToastTimerRef.current = setTimeout(() => setShareToast(null), 3000);
      } catch {
        setShareToast('Could not copy — please try manually.');
        if (shareToastTimerRef.current) clearTimeout(shareToastTimerRef.current);
        shareToastTimerRef.current = setTimeout(() => setShareToast(null), 3000);
        setClipboardFallbackText(text);
      }
    }
  };

  // When there are no abnormal findings (no diet chart yet), show just the
  // email reminder toggle so patients who received a check-in email can still
  // opt out without needing to generate a chart first.
  const outdatedTipsNotice = tipsOutdated && !recoveryTimeline ? (
    <div data-testid="recovery-tips-outdated" role="status" className="mb-4 border border-clinical-primary/20 bg-clinical-primary/5 p-3 text-sm text-clinical-ink">
      <p>{abnormalCount > 0
        ? 'Your diet chart tips are outdated — regenerate your diet chart to get fresh tips.'
        : 'Your previous diet chart tips are outdated. This report has no findings that need a recovery diet plan.'}</p>
      {onRegenerateDietChart && (
        <button type="button" onClick={onRegenerateDietChart} className="mt-2 font-semibold text-clinical-primary underline underline-offset-2">
          {abnormalCount > 0 ? 'Regenerate diet chart' : 'Review diet guidance'}
        </button>
      )}
    </div>
  ) : null;

  if (abnormalCount === 0) {
    return (
      <div className="clinical-card p-4">
        {outdatedTipsNotice}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {emailRemindersEnabled ? <Bell className="w-4 h-4 text-clinical-normal-deep flex-shrink-0" /> : <BellOff className="w-4 h-4 text-clinical-muted flex-shrink-0" />}
            <div>
              <p className="text-xs font-semibold text-clinical-ink">Weekly check-in emails</p>
              <p className="text-xs text-clinical-muted">{emailRemindersEnabled ? 'You\'ll receive a progress email every Monday' : 'Automatic weekly emails are paused'}</p>
            </div>
          </div>
          <button
            data-testid="button-toggle-email-reminders"
            onClick={toggleEmailReminders}
            disabled={reminderTogglingLoading}
            title={emailRemindersEnabled ? 'Turn off weekly emails' : 'Turn on weekly emails'}
            className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border border-clinical-ink transition-colors duration-200 focus:outline-none disabled:opacity-50 ${emailRemindersEnabled ? 'bg-clinical-normal' : 'bg-clinical-bg'}`}
            role="switch"
            aria-checked={emailRemindersEnabled}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-clinical-surface shadow-sm ring-0 transition duration-200 ${emailRemindersEnabled ? 'translate-x-5' : 'translate-x-0'}`}
            />
          </button>
        </div>
        {reminderToast && (
          <div
            data-testid="reminder-toast"
            role="status"
            className="mt-3 flex items-center gap-2 px-3 py-2 bg-clinical-ink text-white text-xs shadow-lg animate-fade-in"
          >
            <AlertCircle className="w-3.5 h-3.5 text-clinical-primary flex-shrink-0" />
            {reminderToast}
          </div>
        )}
      </div>
    );
  }

  const completedCount = RECOVERY_MILESTONES.filter(m => progress.milestones[m.id]?.completed).length;
  const allDone       = completedCount === RECOVERY_MILESTONES.length;
  const pct           = Math.round((completedCount / RECOVERY_MILESTONES.length) * 100);
  const daysSinceStart = Math.max(0, Math.floor((Date.now() - new Date(progress.startDate).getTime()) / 86_400_000));

  return (
    <div className="clinical-card p-6">
      {outdatedTipsNotice}
      {/* Header row */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h2 className="font-clinical font-bold text-base text-clinical-ink flex items-center gap-2">
            <span className="w-1 h-5 bg-clinical-normal inline-block" />
            Recovery Progress Tracker
          </h2>
          <p className="theme-eyebrow mt-1 ml-3 normal-case tracking-normal">
            {abnormalCount} parameter{abnormalCount > 1 ? 's' : ''} need{abnormalCount === 1 ? 's' : ''} dietary recovery — track your milestones here
          </p>
        </div>
        <div className="text-right flex-shrink-0">
          <div className="text-2xl font-clinical font-bold text-clinical-normal-deep">{completedCount}<span className="text-base font-medium text-clinical-muted">/{RECOVERY_MILESTONES.length}</span></div>
          <div className="text-xs text-clinical-muted">milestones</div>
        </div>
      </div>

      {/* Progress bar + start date */}
      <div className="mb-5">
        <div className="flex items-center justify-between text-xs text-clinical-muted mb-1.5">
          {editingStart ? (
            <span className="flex items-center gap-1.5">
              <span>Started:</span>
              <input
                data-testid="input-start-date"
                type="date"
                value={progress.startDate}
                max={new Date().toISOString().slice(0, 10)}
                onChange={e => { save({ ...progress, startDate: e.target.value }); setEditingStart(false); }}
                className="text-xs border border-clinical-ink rounded-xl px-1.5 py-0.5 bg-clinical-surface focus:outline-none focus:ring-1 focus:ring-clinical-normal"
              />
              <button onClick={() => setEditingStart(false)} className="text-clinical-muted hover:text-clinical-ink">×</button>
            </span>
          ) : (
            <button
              data-testid="button-edit-start-date"
              onClick={() => setEditingStart(true)}
              className="flex items-center gap-1 hover:text-clinical-ink transition-colors"
            >
              <Pencil className="w-2.5 h-2.5" />
              Started {new Date(progress.startDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · Day {daysSinceStart + 1}
            </button>
          )}
          <span className="font-semibold text-clinical-normal-deep">{pct}% complete</span>
        </div>
        <div className="h-2.5 bg-clinical-bg border border-clinical-ink overflow-hidden">
          <div
            className="h-full bg-clinical-normal transition-all duration-700"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Celebration banner */}
      {allDone && (
        <div className="mb-5 flex items-center gap-3 p-4 bg-clinical-surface border border-clinical-normal">
          <span className="text-3xl flex-shrink-0">🎉</span>
          <div>
            <div className="font-bold text-clinical-normal-deep text-sm">Congratulations! Recovery milestones complete!</div>
            <div className="text-xs text-clinical-normal-deep/80 mt-0.5">
              Get your follow-up blood test now to confirm your levels are back to normal.
            </div>
          </div>
        </div>
      )}

      {/* Milestone list */}
      <div className="space-y-3">
        {RECOVERY_MILESTONES.map((ms, idx) => {
          const entry      = progress.milestones[ms.id] ?? { completed: false, completedAt: null, note: '' };
          const prevsDone  = RECOVERY_MILESTONES.slice(0, idx).every(m => progress.milestones[m.id]?.completed);
          const isActive   = !entry.completed && prevsDone;
          const isEditHere = editingNote === ms.id;

          const bg         = entry.completed ? 'bg-clinical-surface border-clinical-normal'
                           : isActive        ? 'bg-clinical-surface border-clinical-primary'
                           :                   'bg-clinical-bg/40 border-clinical-muted/40';
          const btnBg      = entry.completed ? 'bg-clinical-primary hover:bg-clinical-primary-deep'
                           : isActive        ? 'bg-clinical-primary hover:opacity-90'
                           :                   'bg-clinical-muted/50 hover:bg-clinical-muted/70';
          const labelColor = entry.completed ? 'text-clinical-normal-deep'
                           : isActive        ? 'text-clinical-primary'
                           :                   'text-clinical-muted';
          const subColor   = entry.completed ? 'text-clinical-normal-deep/80'
                           : isActive        ? 'text-clinical-primary/80'
                           :                   'text-clinical-muted';

          return (
            <div key={ms.id} className={`border p-4 transition-all ${bg}`}>
              <div className="flex items-start gap-3">
                {/* Toggle button */}
                <button
                  data-testid={`milestone-checkbox-${ms.id}`}
                  onClick={() => toggleMilestone(ms.id)}
                  title={entry.completed ? 'Mark incomplete' : 'Mark complete'}
                  className={`w-9 h-9 rounded-full border border-clinical-ink flex items-center justify-center flex-shrink-0 text-white text-base transition-all hover:scale-105 active:scale-95 ${btnBg}`}
                >
                  {entry.completed ? <CheckCircle className="w-5 h-5" /> : <span>{ms.icon}</span>}
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`font-semibold text-sm ${entry.completed ? 'line-through opacity-60' : ''} ${labelColor}`}>
                      {ms.label}
                    </span>
                    {isActive && (
                      <span className="text-xs bg-clinical-primary/10 border border-clinical-primary text-clinical-primary px-2 py-0.5 rounded-full font-medium">
                        Current phase
                      </span>
                    )}
                    {entry.completed && entry.completedAt && (
                      <span className="text-xs text-clinical-normal-deep font-medium">
                        ✓ {new Date(entry.completedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                      </span>
                    )}
                  </div>
                  <p className={`text-xs mt-0.5 ${subColor}`}>{ms.sublabel}</p>
                  {/* Personalised recovery tip from generated diet chart */}
                  {recoveryTimeline?.[ms.id as keyof RecoveryTimeline] && (
                    <p className={`text-xs mt-1.5 leading-relaxed ${
                      entry.completed ? 'text-clinical-normal-deep' : isActive ? 'text-clinical-primary' : 'text-clinical-muted'
                    }`}>
                      <span className="font-medium">💡 </span>
                      {recoveryTimeline[ms.id as keyof RecoveryTimeline]}
                    </p>
                  )}

                  {/* Note display */}
                  {entry.note && !isEditHere && (
                    <div className="mt-1.5 flex items-start gap-1">
                      <span className="text-xs text-clinical-muted flex-shrink-0">📝</span>
                      <p className="text-xs text-clinical-muted italic">{entry.note}</p>
                    </div>
                  )}

                  {/* Note editor */}
                  {isEditHere && (
                    <div className="mt-2">
                      <div className="flex items-center gap-2">
                        <input
                          data-testid={`milestone-note-input-${ms.id}`}
                          autoFocus
                          value={noteText}
                          onChange={e => setNoteText(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') saveNote(ms.id); if (e.key === 'Escape') { setEditingNote(null); setNoteConflictWarning(false); } }}
                          placeholder="How are you feeling? Any changes noticed?"
                          maxLength={200}
                          className="flex-1 text-xs px-2.5 py-1.5 border border-clinical-ink rounded-xl focus:outline-none focus:ring-1 focus:ring-clinical-normal bg-clinical-surface"
                        />
                        <button
                          onClick={() => saveNote(ms.id)}
                          className="text-xs px-2.5 py-1.5 bg-clinical-normal-deep border border-clinical-ink text-white rounded-xl hover:bg-clinical-normal-deep/90 transition-colors font-semibold"
                        >
                          Save
                        </button>
                        <button onClick={() => { setEditingNote(null); setNoteConflictWarning(false); }} className="text-xs text-clinical-muted hover:text-clinical-ink">✕</button>
                      </div>
                      {noteConflictWarning && (
                        <div
                          data-testid={`milestone-note-conflict-${ms.id}`}
                          className="mt-1.5 flex items-start gap-1.5 px-2 py-1.5 bg-clinical-monitor/15 border border-clinical-monitor text-clinical-monitor-deep"
                        >
                          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-px" />
                          <span className="text-xs flex-1">A newer note from another device exists — saving will overwrite it.</span>
                          <button
                            data-testid={`milestone-note-conflict-dismiss-${ms.id}`}
                            onClick={() => setNoteConflictWarning(false)}
                            aria-label="Dismiss warning"
                            className="text-clinical-monitor-deep hover:text-clinical-ink flex-shrink-0"
                          >
                            ✕
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Add/edit note button */}
                {!isEditHere && (entry.completed || isActive) && (
                  <button
                    data-testid={`milestone-note-btn-${ms.id}`}
                    onClick={() => { setEditingNote(ms.id); setNoteText(entry.note); editBaselineNoteRef.current = entry.note; }}
                    className="text-xs text-clinical-muted hover:text-clinical-primary flex-shrink-0 transition-colors flex items-center gap-0.5"
                  >
                    <Pencil className="w-3 h-3" />
                    {entry.note ? 'edit' : 'note'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Weekly email reminder toggle */}
      <div className="mt-4 flex items-center justify-between px-3 py-2.5 bg-clinical-bg/40 border border-clinical-ink">
        <div className="flex items-center gap-2">
          {emailRemindersEnabled ? <Bell className="w-4 h-4 text-clinical-normal-deep flex-shrink-0" /> : <BellOff className="w-4 h-4 text-clinical-muted flex-shrink-0" />}
          <div>
            <p className="text-xs font-semibold text-clinical-ink">Weekly check-in emails</p>
            <p className="text-xs text-clinical-muted">{emailRemindersEnabled ? 'You\'ll receive a progress email every Monday' : 'Automatic weekly emails are paused'}</p>
          </div>
        </div>
        <button
          data-testid="button-toggle-email-reminders"
          onClick={toggleEmailReminders}
          disabled={reminderTogglingLoading}
          title={emailRemindersEnabled ? 'Turn off weekly emails' : 'Turn on weekly emails'}
          className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border border-clinical-ink transition-colors duration-200 focus:outline-none disabled:opacity-50 ${emailRemindersEnabled ? 'bg-clinical-normal' : 'bg-clinical-bg'}`}
          role="switch"
          aria-checked={emailRemindersEnabled}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-clinical-surface shadow-sm ring-0 transition duration-200 ${emailRemindersEnabled ? 'translate-x-5' : 'translate-x-0'}`}
          />
        </button>
      </div>

      <div className="flex items-center justify-between mt-3 gap-3">
        <p className="text-xs text-clinical-muted">Tap any milestone to mark it complete · Progress saves to your account</p>
        <div className="flex items-center gap-3 flex-shrink-0">
          <button
            data-testid="button-share-progress"
            onClick={shareProgressReport}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 border border-clinical-ink bg-clinical-primary hover:opacity-90 text-white rounded-xl transition-all font-semibold"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share
          </button>
          <button
            data-testid="button-export-progress"
            onClick={exportProgressReport}
            disabled={pdfExporting}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 border border-clinical-ink bg-clinical-primary hover:bg-clinical-primary-deep disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-xl transition-all font-semibold"
          >
            {pdfExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {pdfExporting ? 'Generating…' : 'Export Progress'}
          </button>
          <button
            data-testid="button-reset-progress"
            onClick={resetProgress}
            className="text-xs text-clinical-muted hover:text-clinical-urgent-deep transition-colors underline underline-offset-2"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Pending sync indicator — shown when a save failed due to being offline */}
      {pendingSync && (
        <div
          data-testid="pending-sync-indicator"
          className="mt-3 flex items-center gap-2 px-3 py-2 bg-clinical-monitor/40 border border-clinical-ink text-clinical-ink text-xs"
        >
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          Progress saved on this device — will sync to your account once you're back online
        </div>
      )}

      {/* Email-reminder toast — shown when the opt-out request fails and the toggle is rolled back */}
      {reminderToast && (
        <div
          data-testid="reminder-toast"
          role="status"
          className="mt-3 flex items-center gap-2 px-3 py-2 bg-clinical-ink text-white text-xs shadow-lg animate-fade-in"
        >
          <AlertCircle className="w-3.5 h-3.5 text-clinical-primary flex-shrink-0" />
          {reminderToast}
        </div>
      )}

      {/* Cross-device sync toast — shown when a re-sync overwrites the local state */}
      {syncToast && (
        <div
          data-testid="sync-toast"
          className="mt-3 flex items-center justify-between gap-2 px-3 py-2 bg-clinical-ink text-white text-xs shadow-lg animate-fade-in"
        >
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-clinical-primary flex-shrink-0" />
            Progress updated from another device
          </div>
          <button
            data-testid="sync-toast-dismiss"
            onClick={() => {
              setSyncToast(false);
              if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
            }}
            aria-label="Dismiss"
            className="text-clinical-primary hover:text-white transition-colors flex-shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* PDF export error toast */}
      {pdfErrorToast && (
        <div
          data-testid="pdf-error-toast"
          role="status"
          className="mt-3 flex items-center gap-2 px-3 py-2 bg-clinical-ink text-white text-xs shadow-lg animate-fade-in"
        >
          <AlertCircle className="w-3.5 h-3.5 text-clinical-primary flex-shrink-0" />
          {pdfErrorToast}
        </div>
      )}

      {/* Share confirmation toast */}
      {shareToast && (
        <div className="mt-3 flex items-center gap-2 px-3 py-2 bg-clinical-ink text-white text-xs shadow-lg animate-fade-in">
          <CheckCircle className="w-3.5 h-3.5 text-clinical-normal-deep flex-shrink-0" />
          {shareToast}
        </div>
      )}

      {/* Clipboard fallback — shown when browser blocks clipboard access */}
      {clipboardFallbackText && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clipboard-fallback-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={e => { if (e.target === e.currentTarget) setClipboardFallbackText(null); }}
        >
          <div className="bg-clinical-surface border border-clinical-ink shadow-2xl w-full max-w-lg p-6">
            <div className="flex items-start justify-between mb-3">
              <div>
                <h3 id="clipboard-fallback-title" className="font-clinical font-bold text-clinical-ink text-sm ">Copy your progress report</h3>
                <p className="text-xs text-clinical-muted mt-0.5">Clipboard access was blocked. Select all the text below and copy it manually.</p>
              </div>
              <button
                data-testid="clipboard-fallback-close"
                onClick={() => setClipboardFallbackText(null)}
                aria-label="Close"
                className="text-clinical-muted hover:text-clinical-ink transition-colors ml-4 flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              data-testid="clipboard-fallback-textarea"
              readOnly
              value={clipboardFallbackText}
              onClick={e => (e.target as HTMLTextAreaElement).select()}
              rows={12}
              className="w-full text-xs font-mono border border-clinical-ink rounded-xl p-3 resize-none focus:outline-none focus:ring-2 focus:ring-clinical-normal bg-clinical-bg/30 text-clinical-ink"
            />
            <p className="text-xs text-clinical-muted mt-2">Click inside the text box to select all text, then press Ctrl+C (or Cmd+C on Mac).</p>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// ─── Dashboard Props ─────────────────────────────────────────────────────────

interface DashboardProps {
  user: { firstName: string; lastName: string; email: string };
  currentResults: AnalysisResults | null;
  onBack: () => void;
  onUploadNew: () => void;
  onNewAnalysisComplete: (results: AnalysisResults) => void;
}

interface HistoryReport {
  id: string;
  report_type: string;
  file_name: string;
  analysis_data: AnalysisResults;
  created_at: string;
}

interface TrendPoint {
  date: string;
  value: number;
  status: string;
  label: string;
  normalRange: string;
  unit: string;
}

interface TrendSeries {
  param: string;
  points: TrendPoint[];
  range: { min: number; max: number } | null;
  unit: string;
}

/* `color` is the FILL (the progress ring stroke); `text` is the text-safe
 * sibling used for the percentage and status caption. The vivid zone hues sit
 * at 1.8–2.8:1 against their own pale card tint, so they can never carry the
 * label — see the contrast note in tailwind.config.js. */
const CATEGORIES = [
  { name: 'Blood Count', keywords: ['hemoglobin', 'wbc', 'rbc', 'platelet', 'hematocrit', 'mcv', 'mch', 'mchc', 'neutrophil', 'lymphocyte', 'eosinophil', 'basophil', 'monocyte', 'blood count', 'leukocyte', 'esr', 'packed cell'], color: '#14B8A6', text: '#0B7A6E', bg: '#E1F6F3', border: '#B7EBE4', emoji: '🩸' },
  { name: 'Metabolic', keywords: ['glucose', 'hba1c', 'cholesterol', 'triglyceride', 'hdl', 'ldl', 'vldl', 'insulin', 'sugar', 'lipid', 'fasting'], color: '#F59E0B', text: '#8A5A0B', bg: '#FDECC8', border: '#FDECC8', emoji: '⚡' },
  { name: 'Liver', keywords: ['alt', 'sgpt', 'ast', 'sgot', 'bilirubin', 'albumin', 'alkaline phosphatase', 'ggt', 'total protein', 'liver', 'indirect bilirubin', 'direct bilirubin'], color: '#7A2FC0', text: '#7A2FC0', bg: '#F3EBFB', border: '#DCCBF2', emoji: '🫀' },
  { name: 'Kidney', keywords: ['creatinine', 'urea', 'bun', 'egfr', 'kidney', 'potassium', 'sodium', 'chloride', 'bicarbonate', 'uric acid'], color: '#10B981', text: '#0A7D5A', bg: '#E7F7F0', border: '#BFE3CD', emoji: '💚' },
  { name: 'Thyroid', keywords: ['tsh', 't3', 't4', 'thyroid', 'triiodothyronine', 'thyroxine', 'free t3', 'free t4'], color: '#E24D66', text: '#A81E45', bg: '#FFD1D1', border: '#FFD1D1', emoji: '🦋' },
  { name: 'Vitamins & Minerals', keywords: ['vitamin', 'b12', 'folate', 'iron', 'ferritin', 'calcium', 'd3', 'd2', 'zinc', 'magnesium', 'phosphorus', 'folic acid'], color: '#1153C0', text: '#1153C0', bg: '#E4ECFB', border: '#C9D8F5', emoji: '💊' },
];

function getCategory(parameter: string) {
  const lower = parameter.toLowerCase();
  for (const cat of CATEGORIES) {
    if (cat.keywords.some(k => lower.includes(k))) return cat;
  }
  return null;
}

/** Matches a (possibly comma-grouped) number, e.g. "165,000", "11,200", "4.1",
 * "228". Large lab counts (platelet/WBC) are routinely printed with thousands
 * separators — without allowing commas inside the digit run, `[\d.]+` alone
 * stops at the first comma and silently truncates e.g. "165,000" to "165". */
const NUMBER = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;

/** Parses a comma-grouped number string (as matched by NUMBER) into a float. */
function toFloat(raw: string): number {
  return parseFloat(raw.replace(/,/g, ''));
}

function parseNumber(val: string): number | null {
  if (!val) return null;
  const match = val.match(new RegExp(NUMBER));
  return match ? toFloat(match[0]) : null;
}

function parseRange(range: string): { min: number; max: number } | null {
  if (!range) return null;
  const m1 = range.match(new RegExp(`(${NUMBER})\\s*[-–]\\s*(${NUMBER})`));
  if (m1) return { min: toFloat(m1[1]), max: toFloat(m1[2]) };
  const m2 = range.match(new RegExp(`[<≤]\\s*(${NUMBER})`));
  if (m2) return { min: 0, max: toFloat(m2[1]) };
  const m3 = range.match(new RegExp(`[>≥]\\s*(${NUMBER})`));
  if (m3) return { min: toFloat(m3[1]), max: toFloat(m3[1]) * 3 };
  return null;
}

function formatDate(dateStr: string) {
  try {
    return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
  } catch { return dateStr; }
}

function CircleRing({ percentage, label, color, text, bg, border: _border, emoji, normal, total }: {
  percentage: number; label: string; color: string; text: string; bg: string; border: string; emoji: string; normal: number; total: number;
}) {
  const r = 32;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.min(percentage, 100) / 100);
  return (
    <div className="clinical-card flex items-center gap-4 p-4" style={{ background: bg }}>
      <div className="relative flex-shrink-0">
        <svg width="84" height="84" viewBox="0 0 84 84">
          <circle cx="42" cy="42" r={r} fill="none" stroke="#E2E6EE" strokeWidth="7" />
          <circle cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="7"
            strokeDasharray={circ} strokeDashoffset={offset}
            strokeLinecap="round" transform="rotate(-90 42 42)"
            style={{ transition: 'stroke-dashoffset 1s ease' }} />
          <text x="42" y="38" textAnchor="middle" fontSize="13" fontWeight="800" fill={text}>{Math.round(percentage)}%</text>
          <text x="42" y="53" textAnchor="middle" fontSize="18">{emoji}</text>
        </svg>
      </div>
      <div>
        <div className="font-bold text-clinical-ink text-sm">{label}</div>
        <div className="text-xs text-clinical-muted mt-0.5">{normal}/{total} normal</div>
        <div className="text-xs font-semibold mt-1" style={{ color: text }}>
          {percentage >= 80 ? 'Excellent' : percentage >= 60 ? 'Good' : percentage >= 40 ? 'Fair' : 'Needs attention'}
        </div>
      </div>
    </div>
  );
}

interface CustomDotProps {
  cx?: number;
  cy?: number;
  payload?: { status?: string; value?: number };
}

function CustomDot({ cx, cy, payload }: CustomDotProps) {
  if (cx === undefined || cy === undefined || !payload) return null;
  const color = payload.status === 'normal' ? '#0A7D5A' : payload.status === 'critical' ? '#C22C2C' : '#8A5A0B';
  return <circle cx={cx} cy={cy} r={5} fill={color} stroke="#fff" strokeWidth={2} />;
}

interface TrendChartProps {
  paramName: string;
  dataPoints: TrendPoint[];
  range: { min: number; max: number } | null;
  unit: string;
}

function TrendChart({ paramName, dataPoints, range, unit }: TrendChartProps) {
  const latest = dataPoints[dataPoints.length - 1];
  const prev = dataPoints[dataPoints.length - 2];
  const improved = prev && latest && latest.status !== 'critical' && (
    (prev.status === 'critical' && latest.status !== 'critical') ||
    (prev.status === 'warning' && latest.status === 'normal')
  );
  const worsened = prev && latest && (
    (prev.status === 'normal' && latest.status !== 'normal') ||
    (prev.status !== 'critical' && latest.status === 'critical')
  );

  const initial = range?.min ?? Math.min(...dataPoints.map(d => d.value)) * 0.8;
  const limit = range?.max ?? Math.max(...dataPoints.map(d => d.value)) * 1.2;
  const yMin = Math.min(initial * 0.9, ...dataPoints.map(d => d.value * 0.9));
  const yMax = Math.max(limit * 1.1, ...dataPoints.map(d => d.value * 1.1));

  return (
    <div className="clinical-card p-5">
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full border border-clinical-ink flex items-center justify-center text-xs font-bold text-white bg-clinical-primary">
              {paramName.charAt(0).toUpperCase()}
            </div>
            <span className="font-bold text-clinical-ink">{paramName}</span>
          </div>
          <div className="text-xs text-clinical-muted mt-1 ml-10">
            Current: <span className="font-semibold text-clinical-ink">{latest.value} {unit}</span>
          </div>
        </div>
        {improved && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-clinical-normal/10 border border-clinical-normal rounded-full">
            <TrendingUp className="w-3.5 h-3.5 text-clinical-normal-deep" />
            <span className="text-xs font-semibold text-clinical-normal-deep">Improving!</span>
          </div>
        )}
        {worsened && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-clinical-urgent/10 border border-clinical-urgent rounded-full">
            <TrendingDown className="w-3.5 h-3.5 text-clinical-urgent-deep" />
            <span className="text-xs font-semibold text-clinical-urgent-deep">Needs attention</span>
          </div>
        )}
        {!improved && !worsened && prev && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-clinical-bg/40 border border-clinical-muted/40 rounded-full">
            <Minus className="w-3.5 h-3.5 text-clinical-muted" />
            <span className="text-xs font-semibold text-clinical-muted">Stable</span>
          </div>
        )}
      </div>
      <ResponsiveContainer width="100%" height={160}>
        <LineChart data={dataPoints} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EE" />
          {range && (
            <ReferenceArea y1={range.min} y2={range.max} fill="#0A7D5A" fillOpacity={0.12} />
          )}
          {range && <ReferenceLine y={range.min} stroke="#0A7D5A" strokeDasharray="4 2" strokeWidth={1} />}
          {range && <ReferenceLine y={range.max} stroke="#0A7D5A" strokeDasharray="4 2" strokeWidth={1} />}
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#5F6779' }} axisLine={false} tickLine={false} />
          <YAxis domain={[yMin, yMax]} tick={{ fontSize: 10, fill: '#5F6779' }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{ fontSize: 12, borderRadius: 12, border: '1px solid #E2E6EE', boxShadow: '0 8px 24px -6px rgb(16 24 40 / .18)' }}
            formatter={(val: number) => [`${val} ${unit}`, paramName]}
            labelFormatter={(l) => `Date: ${l}`}
          />
          <Line type="monotone" dataKey="value" stroke="#1153C0" strokeWidth={2.5}
            dot={<CustomDot />} activeDot={{ r: 6 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

interface ReminderModalProps {
  email: string;
  patientName: string;
  followUpItems: string[];
  doctorName: string;
  reportDate: string;
  dietProgress: DietProgress;
  onClose: () => void;
}

export function ReminderModal({ email, patientName, followUpItems, doctorName, reportDate, dietProgress, onClose }: ReminderModalProps) {
  const [tab, setTab] = useState<'followup' | 'checkin'>('checkin');
  const [recipientEmail, setRecipientEmail] = useState(email);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const [shareToast, setShareToast] = useState<string | null>(null);
  const shareToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [clipboardFallbackText, setClipboardFallbackText] = useState<string | null>(null);

  // Clear share toast timer on unmount to avoid setState on an unmounted component.
  useEffect(() => {
    return () => {
      if (shareToastTimerRef.current) clearTimeout(shareToastTimerRef.current);
    };
  }, []);

  const shareProgress = async () => {
    const exportDate = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    const completedNow = RECOVERY_MILESTONES.filter(m => dietProgress.milestones[m.id]?.completed).length;
    const pctNow = Math.round((completedNow / RECOVERY_MILESTONES.length) * 100);
    const daysSinceStartNow = Math.max(0, Math.floor((Date.now() - new Date(dietProgress.startDate).getTime()) / 86_400_000));

    const lines: string[] = [
      '🩺 Recovery Progress Report',
      `Patient: ${email}`,
      `Exported: ${exportDate}`,
      `Progress: ${completedNow}/${RECOVERY_MILESTONES.length} milestones · ${pctNow}% complete · Day ${daysSinceStartNow + 1}`,
      '',
      '📋 Milestone Summary',
    ];

    RECOVERY_MILESTONES.forEach(ms => {
      const entry = dietProgress.milestones[ms.id] ?? { completed: false, completedAt: null, note: '' };
      const status = entry.completed
        ? `✅ Completed${entry.completedAt ? ' on ' + new Date(entry.completedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}`
        : '⏳ Pending';
      lines.push(`${ms.icon} ${ms.label} — ${ms.sublabel}`);
      lines.push(`   ${status}`);
      if (entry.note) lines.push(`   📝 "${entry.note}"`);
    });

    lines.push('');
    lines.push('Generated by Kritrima Buddhimatta · AI-Powered Medical Analysis');

    const text = lines.join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: 'Recovery Progress Report', text });
      } catch (err) {
        if ((err as DOMException).name !== 'AbortError') {
          setShareToast('Could not open share sheet. Try copying instead.');
          if (shareToastTimerRef.current) clearTimeout(shareToastTimerRef.current);
          shareToastTimerRef.current = setTimeout(() => setShareToast(null), 3000);
        }
      }
    } else {
      try {
        await navigator.clipboard.writeText(text);
        setShareToast('Progress summary copied to clipboard!');
        if (shareToastTimerRef.current) clearTimeout(shareToastTimerRef.current);
        shareToastTimerRef.current = setTimeout(() => setShareToast(null), 3000);
      } catch {
        setShareToast('Could not copy — please try manually.');
        if (shareToastTimerRef.current) clearTimeout(shareToastTimerRef.current);
        shareToastTimerRef.current = setTimeout(() => setShareToast(null), 3000);
        setClipboardFallbackText(text);
      }
    }
  };

  // Reset sent/err when switching tabs
  const switchTab = (t: 'followup' | 'checkin') => {
    setTab(t);
    setSent(false);
    setErr('');
    setSending(false);
  };

  // Diet progress computed values
  const completedCount = RECOVERY_MILESTONES.filter(m => dietProgress.milestones[m.id]?.completed).length;
  const nextMilestone = RECOVERY_MILESTONES.find(m => !dietProgress.milestones[m.id]?.completed) ?? null;
  const daysSinceStart = Math.max(0, Math.floor((Date.now() - new Date(dietProgress.startDate).getTime()) / 86_400_000));
  const completedMilestones = RECOVERY_MILESTONES
    .filter(m => dietProgress.milestones[m.id]?.completed)
    .map(m => ({
      label: m.label,
      icon: m.icon,
      completedAt: dietProgress.milestones[m.id]?.completedAt ?? null,
      note: dietProgress.milestones[m.id]?.note ?? '',
    }));

  const sendFollowup = async () => {
    if (!recipientEmail.trim()) { setErr('Email is required'); return; }
    setSending(true);
    setErr('');
    try {
      const res = await fetch('/api/followup-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recipientEmail.trim(), patientName, followUpItems, doctorName, reportDate }),
      });
      if (res.ok) {
        setSent(true);
      } else {
        const d = await res.json();
        setErr(d.code === 'EMAIL_SERVICE_UNAVAILABLE'
          ? 'Email sending is not available right now.'
          : d.error || 'Failed to send reminder');
      }
    } catch {
      setErr('Something went wrong. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const sendCheckin = async () => {
    if (!recipientEmail.trim()) { setErr('Email is required'); return; }
    setSending(true);
    setErr('');
    try {
      const res = await fetch('/api/weekly-checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: recipientEmail.trim(),
          patientName,
          completedCount,
          totalMilestones: RECOVERY_MILESTONES.length,
          nextMilestone: nextMilestone ? { label: nextMilestone.label, sublabel: nextMilestone.sublabel, icon: nextMilestone.icon } : null,
          startDate: dietProgress.startDate,
          daysSinceStart,
          completedMilestones,
        }),
      });
      if (res.ok) {
        setSent(true);
      } else {
        const d = await res.json();
        setErr(d.code === 'EMAIL_SERVICE_UNAVAILABLE'
          ? 'Email sending is not available right now.'
          : d.error || 'Failed to send check-in email');
      }
    } catch {
      setErr('Something went wrong. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 bg-clinical-ink/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-clinical-surface border border-clinical-ink shadow-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b-2 border-clinical-ink">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-clinical-primary/10 border border-clinical-primary flex items-center justify-center">
              <Mail className="w-4 h-4 text-clinical-primary" />
            </div>
            <div>
              <h3 className="font-clinical font-bold text-clinical-ink text-sm">Email Reminders</h3>
              <p className="text-xs text-clinical-muted">Send a reminder to your inbox</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-clinical-muted hover:text-clinical-ink hover:bg-clinical-bg/40 rounded-full transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b-2 border-clinical-ink px-5 pt-3 gap-1">
          <button
            data-testid="tab-weekly-checkin"
            onClick={() => switchTab('checkin')}
            className={`px-4 py-2 text-sm font-semibold transition-colors ${tab === 'checkin' ? 'text-clinical-primary border-b-2 border-clinical-primary' : 'text-clinical-muted hover:text-clinical-ink'}`}
          >
            📅 Weekly Check-in
          </button>
          <button
            data-testid="tab-followup-reminder"
            onClick={() => switchTab('followup')}
            className={`px-4 py-2 text-sm font-semibold transition-colors ${tab === 'followup' ? 'text-clinical-primary border-b-2 border-clinical-primary' : 'text-clinical-muted hover:text-clinical-ink'}`}
          >
            🔬 Follow-up Tests
          </button>
        </div>

        <div className="p-5">
          {sent ? (
            <div className="text-center py-6">
              <CheckCircle className="w-12 h-12 text-clinical-normal-deep mx-auto mb-3" />
              <h4 className="font-bold text-clinical-ink mb-1">Email sent!</h4>
              <p className="text-sm text-clinical-muted">Check your inbox at <strong>{recipientEmail}</strong></p>
              <button onClick={onClose} className="mt-4 px-6 py-2 bg-clinical-primary hover:bg-clinical-primary-deep border border-clinical-ink text-white rounded-xl text-sm font-semibold transition-colors">Done</button>
            </div>
          ) : tab === 'checkin' ? (
            <>
              {/* Diet milestone progress summary */}
              <div className="bg-clinical-primary/5 border border-clinical-primary p-3 mb-4">
                <p className="text-xs font-semibold text-clinical-primary mb-2">Your current diet milestone progress:</p>
                <div className="flex items-center gap-2 mb-1.5">
                  <div className="flex-1 bg-clinical-bg rounded-full h-2 overflow-hidden">
                    <div
                      className="h-2 rounded-full bg-clinical-primary"
                      style={{ width: `${Math.round((completedCount / RECOVERY_MILESTONES.length) * 100)}%` }}
                    />
                  </div>
                  <span className="text-xs font-bold text-clinical-primary whitespace-nowrap">{completedCount}/{RECOVERY_MILESTONES.length}</span>
                </div>
                {nextMilestone && (
                  <p className="text-xs text-clinical-primary">Next: {nextMilestone.icon} <strong>{nextMilestone.label}</strong> — {nextMilestone.sublabel}</p>
                )}
                {!nextMilestone && (
                  <p className="text-xs text-clinical-normal-deep font-semibold">🏆 All milestones complete!</p>
                )}
                <p className="text-xs text-clinical-primary/70 mt-1">Day {daysSinceStart} of recovery · started {dietProgress.startDate}</p>
              </div>
              <div className="mb-4">
                <label className="block text-sm font-medium text-clinical-ink mb-1.5">Send to email</label>
                <input
                  data-testid="input-checkin-email"
                  type="email"
                  value={recipientEmail}
                  onChange={e => { setRecipientEmail(e.target.value); setErr(''); }}
                  className="w-full px-4 py-2.5 border border-clinical-ink rounded-xl text-sm bg-clinical-surface focus:outline-none focus:ring-2 focus:ring-clinical-normal"
                  placeholder="your@email.com"
                />
                {err && <p className="mt-1 text-xs text-clinical-urgent-deep">{err}</p>}
              </div>
              <div className="flex gap-2">
                <button
                  data-testid="button-send-checkin"
                  onClick={sendCheckin}
                  disabled={sending}
                  className="flex-1 py-3 border border-clinical-ink bg-clinical-primary hover:bg-clinical-primary-deep text-white rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {sending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending…</> : <><Mail className="w-4 h-4" /> Send Weekly Check-in</>}
                </button>
                <button
                  data-testid="button-share-progress-modal"
                  onClick={shareProgress}
                  className="px-4 py-3 border border-clinical-ink bg-clinical-primary hover:opacity-90 text-white rounded-xl text-sm font-semibold transition-colors flex items-center gap-1.5 flex-shrink-0"
                  title="Share your progress summary"
                >
                  <Share2 className="w-4 h-4" />
                  Share
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="bg-clinical-monitor/40 border border-clinical-ink p-3 mb-4">
                <p className="text-xs font-semibold text-clinical-ink mb-2">Follow-up tests included:</p>
                <ul className="space-y-1">
                  {followUpItems.slice(0, 5).map((item, i) => (
                    <li key={i} className="text-xs text-clinical-ink flex items-start gap-1.5">
                      <span className="flex-shrink-0 mt-0.5">🔬</span>{item}
                    </li>
                  ))}
                  {followUpItems.length > 5 && <li className="text-xs text-clinical-muted">+{followUpItems.length - 5} more</li>}
                </ul>
              </div>
              <div className="mb-4">
                <label className="block text-sm font-medium text-clinical-ink mb-1.5">Send to email</label>
                <input
                  data-testid="input-reminder-email"
                  type="email"
                  value={recipientEmail}
                  onChange={e => { setRecipientEmail(e.target.value); setErr(''); }}
                  className="w-full px-4 py-2.5 border border-clinical-ink rounded-xl text-sm bg-clinical-surface focus:outline-none focus:ring-2 focus:ring-clinical-normal"
                  placeholder="your@email.com"
                />
                {err && <p className="mt-1 text-xs text-clinical-urgent-deep">{err}</p>}
              </div>
              <div className="flex gap-2">
                <button
                  data-testid="button-send-reminder"
                  onClick={sendFollowup}
                  disabled={sending}
                  className="flex-1 py-3 border border-clinical-ink bg-clinical-primary hover:bg-clinical-primary-deep text-white rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {sending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending…</> : <><Mail className="w-4 h-4" /> Send Reminder</>}
                </button>
                <button
                  data-testid="button-share-progress-modal"
                  onClick={shareProgress}
                  className="px-4 py-3 border border-clinical-ink bg-clinical-primary hover:opacity-90 text-white rounded-xl text-sm font-semibold transition-colors flex items-center gap-1.5 flex-shrink-0"
                  title="Share your progress summary"
                >
                  <Share2 className="w-4 h-4" />
                  Share
                </button>
              </div>
            </>
          )}
          {shareToast && (
            <div className="mt-3 flex items-center gap-2 px-3 py-2 bg-clinical-ink text-white text-xs shadow-lg">
              <CheckCircle className="w-3.5 h-3.5 text-clinical-normal-deep flex-shrink-0" />
              {shareToast}
            </div>
          )}

          {/* Clipboard fallback — shown when browser blocks clipboard access */}
          {clipboardFallbackText && (
            <div className="mt-3 border border-clinical-ink bg-clinical-bg/30 p-3">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <p className="text-xs font-semibold text-clinical-ink">Copy your progress report</p>
                  <p className="text-xs text-clinical-muted mt-0.5">Clipboard access was blocked — select all the text below and copy it manually.</p>
                </div>
                <button
                  data-testid="clipboard-fallback-close"
                  onClick={() => setClipboardFallbackText(null)}
                  aria-label="Close"
                  className="text-clinical-muted hover:text-clinical-ink transition-colors ml-3 flex-shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <textarea
                data-testid="clipboard-fallback-textarea"
                readOnly
                value={clipboardFallbackText}
                onClick={e => (e.target as HTMLTextAreaElement).select()}
                rows={8}
                className="w-full text-xs font-mono border border-clinical-ink rounded-xl p-2 resize-none focus:outline-none focus:ring-1 focus:ring-clinical-normal bg-clinical-surface text-clinical-ink"
              />
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function Dashboard({ user, currentResults, onBack, onNewAnalysisComplete }: DashboardProps) {
  const [reports, setReports] = useState<HistoryReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showDietChart, setShowDietChart] = useState(false);
  const [profileRefreshKey, setProfileRefreshKey] = useState(0);

  useEffect(() => {
    // Identity comes from the session server-side — the email query param is
    // ignored by the server, so it's not sent.
    fetch(`/api/reports`)
      .then(r => r.ok ? r.json() : [])
      .then(setReports)
      .catch(() => setReports([]))
      .finally(() => setLoading(false));
  }, [user.email, profileRefreshKey]);

  const latestReport = useMemo(() => reports[0] ?? null, [reports]);
  const dietResults = latestReport?.analysis_data ?? currentResults;
  const prevReport = useMemo(() => reports[1] ?? null, [reports]);

  const latestFindings: Finding[] = useMemo(() => latestReport?.analysis_data?.findings ?? currentResults?.findings ?? [], [latestReport, currentResults]);
  const prevFindings: Finding[] = useMemo(() => prevReport?.analysis_data?.findings ?? [], [prevReport]);

  const categoryStats = useMemo(() => {
    return CATEGORIES.map(cat => {
      const matching = latestFindings.filter(f => getCategory(f.parameter) === cat);
      if (matching.length === 0) return null;
      const normal = matching.filter(f => f.status === 'normal').length;
      return { ...cat, normal, total: matching.length, percentage: Math.round((normal / matching.length) * 100) };
    }).filter(Boolean) as (typeof CATEGORIES[0] & { normal: number; total: number; percentage: number })[];
  }, [latestFindings]);

  const improvement = useMemo(() => {
    if (!prevFindings.length) return null;
    const prevMap = new Map(prevFindings.map(f => [f.parameter.toLowerCase(), f]));
    let improved = 0, worsened = 0, total = 0;
    for (const f of latestFindings) {
      const prev = prevMap.get(f.parameter.toLowerCase());
      if (!prev) continue;
      total++;
      if (prev.status !== 'normal' && f.status === 'normal') improved++;
      if (prev.status === 'normal' && f.status !== 'normal') worsened++;
    }
    return total > 0 ? { improved, worsened, total } : null;
  }, [latestFindings, prevFindings]);

  const trendData = useMemo(() => {
    if (reports.length < 2) return [];
    const paramMap = new Map<string, { date: string; value: number; status: string; label: string; normalRange: string; unit: string }[]>();
    const sorted = [...reports].reverse();
    for (const report of sorted) {
      const label = formatDate(report.created_at);
      for (const f of (report.analysis_data?.findings ?? [])) {
        const val = parseNumber(f.value);
        if (val === null) continue;
        const unit = f.value.replace(/[\d.,\s]+/, '').trim();
        const key = f.parameter.toLowerCase();
        if (!paramMap.has(key)) paramMap.set(key, []);
        paramMap.get(key)!.push({ date: report.created_at, value: val, status: f.status, label, normalRange: f.normalRange ?? '', unit });
      }
    }
    const result: TrendSeries[] = [];
    paramMap.forEach((points, param) => {
      if (points.length < 2) return;
      const range = parseRange(points[0].normalRange);
      const unit = points[0].unit;
      const displayName = (reports[reports.length - 1].analysis_data?.findings ?? [])
        .find(f => f.parameter.toLowerCase() === param)?.parameter ?? param;
      result.push({ param: displayName, points, range, unit });
    });
    return result.slice(0, 8);
  }, [reports]);

  const followUpItems = useMemo(() => {
    const items: string[] = [];
    const seen = new Set<string>();
    for (const f of latestFindings) {
      if (f.status !== 'normal' && f.futureAnalysis) {
        const text = f.futureAnalysis.trim();
        if (text && !seen.has(text)) {
          seen.add(text);
          items.push(text);
        }
      }
    }
    return items;
  }, [latestFindings]);

  const doctorName = latestReport?.analysis_data?.referredByDoctor ?? currentResults?.referredByDoctor ?? '';
  const reportDate = latestReport ? formatDate(latestReport.created_at) : formatDate(new Date().toISOString());

  const improvedPct   = improvement ? Math.round((improvement.improved / improvement.total) * 100) : 0;
  const abnormalCount = latestFindings.filter(f => f.status !== 'normal').length;

  return (
    <div className="min-h-screen bg-clinical-surface font-body">
      <div className="bg-clinical-surface border-b-2 border-clinical-ink sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-4">
          <button
            data-testid="button-back-to-results"
            onClick={onBack}
            className="flex items-center gap-2 px-3 py-1.5 border border-clinical-ink rounded-xl text-sm font-semibold text-clinical-ink hover:bg-clinical-bg/40 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Report
          </button>
          <div className="flex items-center gap-2 ml-2">
            <Activity className="w-4 h-4 text-clinical-normal-deep" />
            <span className="font-clinical font-bold text-clinical-ink text-sm">Health Dashboard</span>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <span className="text-sm text-clinical-muted hidden sm:block">{user.firstName} {user.lastName}</span>
            <ProfileSwitcher refreshKey={profileRefreshKey} onSwitch={() => setProfileRefreshKey((k) => k + 1)} />
            <button
              data-testid="button-upload-new"
              onClick={() => setShowUploadModal(true)}
              className="clinical-btn-secondary flex items-center gap-2 px-3 py-1.5 text-sm"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload New Report
            </button>
            <button
              data-testid="button-remind-me"
              onClick={() => setShowReminderModal(true)}
              className="clinical-btn-primary flex items-center gap-2 px-3 py-1.5 text-sm"
            >
              <Mail className="w-3.5 h-3.5" />
              Remind Me
            </button>
          </div>
        </div>
      </div>

      <MixedHistoryPrompt refreshKey={profileRefreshKey} onResolved={() => setProfileRefreshKey((k) => k + 1)} />

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 text-clinical-normal-deep animate-spin" />
          </div>
        ) : (
          <>
            {improvement && improvement.improved > 0 && (
              <div
                data-testid="banner-good-job"
                className="flex items-center gap-4 p-5 border border-clinical-normal bg-clinical-normal/10"
              >
                <div className="w-10 h-10 bg-clinical-normal border border-clinical-ink rounded-full flex items-center justify-center flex-shrink-0">
                  <CheckCircle className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="font-clinical font-bold text-clinical-normal-deep text-lg">Good Job!</div>
                  <div className="text-clinical-normal-deep text-sm">{improvedPct}% of your biomarkers improved since your last report!</div>
                </div>
              </div>
            )}

            {reports.length === 0 && (
              <div className="text-center py-10 clinical-card">
                <AlertCircle className="w-10 h-10 text-clinical-muted mx-auto mb-3" />
                <p className="text-clinical-muted text-sm">No reports found. Upload a report to see your dashboard.</p>
              </div>
            )}

            {categoryStats.length > 0 && (
              <div>
                <h2 className="font-clinical font-bold text-clinical-ink text-lg mb-4 flex items-center gap-2">
                  <span className="w-1 h-5 bg-clinical-normal inline-block" />
                  Parameter Categories
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {categoryStats.map(cat => (
                    <CircleRing
                      key={cat.name}
                      percentage={cat.percentage}
                      label={cat.name}
                      color={cat.color}
                      text={cat.text}
                      bg={cat.bg}
                      border={cat.border}
                      emoji={cat.emoji}
                      normal={cat.normal}
                      total={cat.total}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Diet Recovery Progress Tracker — hidden automatically when abnormalCount is 0 */}
            <DietProgressTracker
              email={user.email}
              abnormalCount={abnormalCount}
              abnormalFindings={latestFindings.filter(f => f.status !== 'normal')}
              onRegenerateDietChart={dietResults ? () => setShowDietChart(true) : undefined}
            />

            {trendData.length > 0 && (
              <div>
                <h2 className="font-clinical font-bold text-clinical-ink text-lg mb-4 flex items-center gap-2">
                  <span className="w-1 h-5 bg-clinical-normal inline-block" />
                  Parameter Trends
                  <span className="theme-eyebrow font-normal normal-case tracking-normal ml-1">(across {reports.length} reports)</span>
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {trendData.map(t => (
                    <TrendChart
                      key={t.param}
                      paramName={t.param}
                      dataPoints={t.points}
                      range={t.range}
                      unit={t.unit}
                    />
                  ))}
                </div>
              </div>
            )}

            {reports.length === 1 && trendData.length === 0 && (
              <div className="clinical-card p-6 text-center">
                <TrendingUp className="w-8 h-8 text-clinical-muted mx-auto mb-3" />
                <p className="font-semibold text-clinical-ink mb-1">Trend charts coming soon</p>
                <p className="text-sm text-clinical-muted">Upload a second report to see how your parameters have changed over time.</p>
              </div>
            )}

            {followUpItems.length > 0 && (
              <div className="clinical-card p-6">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-7 h-7 bg-clinical-monitor border border-clinical-ink flex items-center justify-center">
                    <span className="text-sm">⏰</span>
                  </div>
                  <h2 className="font-clinical font-bold text-clinical-ink text-sm">Follow-up Testing</h2>
                </div>
                {doctorName && (
                  <p className="text-xs text-clinical-muted mb-3 ml-9">As recommended by Dr. {doctorName}</p>
                )}
                <ul className="space-y-2 mt-3">
                  {followUpItems.map((item, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-clinical-ink">
                      <span className="text-clinical-urgent-deep flex-shrink-0 mt-0.5">🔬</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      {showReminderModal && (
        <ReminderModal
          email={user.email}
          patientName={`${user.firstName} ${user.lastName}`.trim()}
          followUpItems={followUpItems}
          doctorName={doctorName}
          reportDate={reportDate}
          dietProgress={(() => {
            try {
              const raw = localStorage.getItem(`kb_diet_progress_${user.email}`);
              if (raw) {
                const parsed = JSON.parse(raw) as DietProgress;
                if (typeof parsed.startDate === 'string' && parsed.milestones && typeof parsed.milestones === 'object') return parsed;
              }
            } catch { /* ignore */ }
            return defaultProgress();
          })()}
          onClose={() => setShowReminderModal(false)}
        />
      )}

      {showDietChart && dietResults && (
        <DietChartModal
          results={dietResults}
          reportId={latestReport?.id}
          onClose={() => setShowDietChart(false)}
        />
      )}

      <UploadNewReportModal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        user={user}
        onComplete={(newResults) => {
          setShowUploadModal(false);
          // A new/family profile or an identity-review resolution may have
          // just happened inside the upload modal — refresh the switcher,
          // mixed-history banner, and the report list (now profile-scoped).
          setProfileRefreshKey((k) => k + 1);
          onNewAnalysisComplete(newResults);
        }}
      />
    </div>
  );
}
