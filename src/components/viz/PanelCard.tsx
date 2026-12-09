// Shared card chrome every shape renderer uses, matching the app's existing
// clinical-* card conventions (see ResultsPage.tsx / FindingCard.tsx).
import type { ReactNode } from 'react';

interface PanelCardProps {
  title: string;
  subtitle?: string;
  tone?: 'default' | 'muted';
  children: ReactNode;
}

export default function PanelCard({ title, subtitle, tone = 'default', children }: PanelCardProps) {
  return (
    <div
      className={`rounded-xl shadow-[0_2px_10px_rgba(31,42,35,0.06)] border border-clinical-border overflow-hidden p-6 ${
        tone === 'muted' ? 'bg-clinical-bg/60' : 'bg-clinical-surface'
      }`}
    >
      <h3 className="font-clinical font-bold text-lg text-clinical-ink mb-1">{title}</h3>
      {subtitle && <p className="text-sm text-clinical-muted mb-4">{subtitle}</p>}
      <div className={subtitle ? '' : 'mt-4'}>{children}</div>
    </div>
  );
}
