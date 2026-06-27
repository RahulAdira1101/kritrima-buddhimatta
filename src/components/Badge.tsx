import { SeverityTag } from '../services/reportService';

interface BadgeProps {
  variant: SeverityTag;
  children?: React.ReactNode;
}

const severityConfig = {
  optimal: {
    bg: 'bg-emerald-100',
    text: 'text-emerald-800',
    label: 'Optimal'
  },
  normal: {
    bg: 'bg-green-100',
    text: 'text-green-800',
    label: 'Normal'
  },
  average: {
    bg: 'bg-blue-100',
    text: 'text-blue-800',
    label: 'Average'
  },
  below_line: {
    bg: 'bg-amber-100',
    text: 'text-amber-800',
    label: 'Below Line'
  },
  danger: {
    bg: 'bg-red-100',
    text: 'text-red-800',
    label: 'Danger'
  }
};

export default function Badge({ variant, children }: BadgeProps) {
  const config = severityConfig[variant] || severityConfig.normal;

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${config.bg} ${config.text}`}>
      {children || config.label}
    </span>
  );
}
