interface ProgressBarProps {
  percentage: number;
  label?: string;
  showPercentage?: boolean;
  color?: 'blue' | 'green' | 'yellow' | 'red';
}

export default function ProgressBar({
  percentage,
  label,
  showPercentage = true,
  color = 'blue'
}: ProgressBarProps) {
  const colorClasses = {
    blue: 'bg-poster',
    green: 'bg-signal',
    yellow: 'bg-butter',
    red: 'bg-oxblood'
  };

  const bgColorClasses = {
    blue: 'bg-[#E4ECFB]',
    green: 'bg-[#E7F7F0]',
    yellow: 'bg-[#FDECC8]',
    red: 'bg-[#FDECEC]'
  };

  return (
    <div className="w-full">
      {(label || showPercentage) && (
        <div className="flex items-center justify-between mb-2">
          {label && <span className="text-sm font-medium font-body text-ink">{label}</span>}
          {showPercentage && (
            <span className="text-sm font-semibold font-mono text-ink">{Math.round(percentage)}%</span>
          )}
        </div>
      )}
      <div className={`w-full h-3 rounded-none border-2 border-ink overflow-hidden ${bgColorClasses[color]}`}>
        <div
          className={`h-full ${colorClasses[color]} transition-all duration-500 ease-out rounded-none`}
          style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}
        />
      </div>
    </div>
  );
}
