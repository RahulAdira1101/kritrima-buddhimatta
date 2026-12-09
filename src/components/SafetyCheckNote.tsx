import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { VerificationRecord } from './LandingPage';

function isVerificationRecord(value: unknown): value is VerificationRecord {
  const status = (value as VerificationRecord | undefined)?.status;
  return status === 'passed' || status === 'flagged' || status === 'skipped';
}

/** What the Tier-3 re-read in server/analyze.ts actually compares: the values
 *  and ranges recorded on the urgent findings against the status and wording
 *  written for them. The uploaded document is not re-read, so the note below
 *  must never describe this as agreement with the original report.
 *
 *  `degraded` means the check did not run on the slot designated for it. That
 *  slot is a fixed provider, not a provider compared against the one that
 *  produced the analysis, so a non-degraded check is not evidence of a
 *  second, independent vendor and is never described as one. */
const WHAT_IT_CHECKS = 'This check compares the values recorded for the urgent results with the wording written about them. It does not re-read your original report document.';

/** Shows whether the safety re-read of an urgent finding ran, ran on a backup
 *  service, or could not run. Reporting only: the findings themselves are
 *  never changed, downgraded or hidden by this value. */
export default function SafetyCheckNote({ verification, criticalCount }: { verification?: unknown; criticalCount: number }) {
  // Reports analysed before this record existed (and reports with nothing
  // urgent) simply show no note rather than guessing at an outcome.
  if (criticalCount < 1 || !isVerificationRecord(verification)) return null;

  const needsAttention = verification.status === 'flagged' || verification.status === 'skipped';
  const headline = verification.status === 'skipped'
    ? 'The automated safety re-read of your urgent result could not run.'
    : verification.status === 'flagged'
      ? 'The automated safety re-read flagged something worth confirming.'
      : verification.degraded
        ? 'The automated safety re-read ran on a backup service.'
        : 'An automated safety re-read of your urgent result ran.';
  const detail = verification.status === 'skipped'
    ? `Your results are shown exactly as analysed and were not changed. ${WHAT_IT_CHECKS} Because it was unavailable, please confirm the urgent result with a doctor.`
    : verification.status === 'flagged'
      ? `${WHAT_IT_CHECKS} It reported a possible mismatch between them. Nothing in your results was changed — please go through the urgent result with a doctor.`
      : `${WHAT_IT_CHECKS} It reported no mismatch${verification.degraded ? ', though the service normally used for it was unavailable' : ''}. It can only add this note; it never changes, lowers or removes a result.`;

  const Icon = verification.status === 'skipped' ? ShieldAlert : verification.status === 'flagged' ? AlertTriangle : ShieldCheck;
  const emphasis = needsAttention ? 'text-clinical-monitor-deep' : 'text-clinical-normal-deep';
  const tone = needsAttention
    ? 'bg-clinical-monitor/10 border-clinical-monitor/40'
    : 'bg-clinical-normal/10 border-clinical-normal';

  return (
    <div data-testid="safety-check-note" role="note" className={`flex items-start gap-2 text-xs rounded-xl border px-4 py-2.5 mb-4 ${tone}`}>
      <Icon className={`w-4 h-4 flex-shrink-0 mt-0.5 ${emphasis}`} aria-hidden="true" />
      <p className="leading-relaxed">
        <span className={`font-semibold ${emphasis}`}>{headline}</span>{' '}
        <span className="text-clinical-ink/80">{detail}</span>
      </p>
    </div>
  );
}
