import { sensitiveSessionStorage as storage } from '../privacy/storage';

export interface RecoveryTimeline {
  week1: string;
  weeks2to4: string;
  months2to3: string;
  longTerm: string;
}

export const recoveryTimelineKey = (email: string) => `kb_diet_recovery_timeline_${email}`;
export const outdatedRecoveryTipsKey = (email: string) => `kb_diet_recovery_timeline_outdated_${email}`;

export function readRecoveryTimelineState(email: string): { timeline: RecoveryTimeline | null; outdated: boolean } {
  if (!email) return { timeline: null, outdated: false };
  try {
    const raw = storage.getItem(recoveryTimelineKey(email));
    const timeline = raw ? JSON.parse(raw) : null;
    if (timeline && typeof timeline.week1 === 'string') return { timeline, outdated: false };
  } catch { /* Invalid/missing tips are not a reason to claim a first chart is outdated. */ }
  return { timeline: null, outdated: storage.getItem(outdatedRecoveryTipsKey(email)) === 'true' };
}

/** Preserve the reason across the tracker unmounting after a new analysis.
 * No health text is copied to the marker, and it is never persisted beyond
 * the existing private session-storage lifetime. */
export function invalidateRecoveryTimeline(email: string): void {
  if (!email) return;
  const previous = readRecoveryTimelineState(email);
  const outdated = !!previous.timeline || previous.outdated;
  if (outdated) storage.setItem(outdatedRecoveryTipsKey(email), 'true');
  storage.removeItem(recoveryTimelineKey(email));
  window.dispatchEvent(new CustomEvent('kb-recovery-timeline-cleared', { detail: { email, outdated } }));
}
