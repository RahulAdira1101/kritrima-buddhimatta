// Plain-language, one-sentence answer shown above the Summary tiles — gives
// the headline before the numbers. See attached_assets/CLINICAL-CALM-UI-REDESIGN.
interface SummaryBannerProps {
  counts: { critical: number; warning: number; normal: number };
}

export default function SummaryBanner({ counts }: SummaryBannerProps) {
  const parts: string[] = [];
  if (counts.critical > 0) {
    parts.push(`${counts.critical} area${counts.critical > 1 ? 's' : ''} need${counts.critical > 1 ? '' : 's'} care soon`);
  }
  if (counts.warning > 0) {
    parts.push(`${counts.warning} ${counts.warning > 1 ? 'are' : 'is'} worth discussing at your next visit`);
  }
  if (counts.normal > 0) {
    parts.push(`${counts.normal} look${counts.normal > 1 ? '' : 's'} healthy`);
  }

  if (parts.length === 0) return null;

  return (
    <div className="rounded-xl px-4 py-3 mb-4 text-sm text-clinical-normal-deep bg-clinical-normal/10">
      {parts.join(', ')}.
    </div>
  );
}
