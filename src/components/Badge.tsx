import { SeverityTag } from '../services/reportService';

interface BadgeProps {
  variant: SeverityTag;
  children?: React.ReactNode;
}

const severityConfig = {
  optimal: {
    bg: 'bg-clinical-normal/15',
    text: 'text-clinical-normal-deep',
    border: 'border-clinical-normal',
    label: 'Optimal'
  },
  normal: {
    bg: 'bg-clinical-normal/10',
    text: 'text-clinical-normal-deep',
    border: 'border-clinical-normal',
    label: 'Normal'
  },
  average: {
    bg: 'bg-clinical-primary/10',
    text: 'text-clinical-primary',
    border: 'border-clinical-primary',
    label: 'Average'
  },
  below_line: {
    bg: 'bg-clinical-monitor/40',
    text: 'text-clinical-ink',
    border: 'border-clinical-ink',
    label: 'Below Line'
  },
  danger: {
    bg: 'bg-clinical-urgent/10',
    text: 'text-clinical-urgent-deep',
    border: 'border-clinical-urgent',
    label: 'Danger'
  }
};

export default function Badge({ variant, children }: BadgeProps) {
  const config = severityConfig[variant] || severityConfig.normal;

  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full border font-clinical text-[11px] tracking-wide font-semibold ${config.bg} ${config.text} ${config.border}`}>
      {children || config.label}
    </span>
  );
}
