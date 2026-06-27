import { useState } from 'react';

interface ReferenceRangeBarProps {
  parameter: string;
  value: string;
  normalRange: string;
  status: 'normal' | 'warning' | 'critical';
  compact?: boolean;
}

interface ParsedRange {
  min: number;
  max: number;
  unit: string;
}

interface ParsedValue {
  numeric: number;
  unit: string;
}

export default function ReferenceRangeBar({
  parameter,
  value,
  normalRange,
  status,
  compact = false
}: ReferenceRangeBarProps) {
  const [showTooltip, setShowTooltip] = useState(false);

  const parseValue = (val: string): ParsedValue | null => {
    const match = val.match(/([\d.]+)\s*([a-zA-Z/%]*)/);
    if (match) {
      return { numeric: parseFloat(match[1]), unit: match[2] || '' };
    }
    return null;
  };

  const parseRange = (range: string): ParsedRange | null => {
    const rangeMatch = range.match(/([\d.]+)\s*-\s*([\d.]+)\s*([a-zA-Z/%]*)/);
    if (rangeMatch) {
      return { min: parseFloat(rangeMatch[1]), max: parseFloat(rangeMatch[2]), unit: rangeMatch[3] || '' };
    }
    const lessThanMatch = range.match(/<\s*([\d.]+)\s*([a-zA-Z/%]*)/);
    if (lessThanMatch) {
      return { min: 0, max: parseFloat(lessThanMatch[1]), unit: lessThanMatch[2] || '' };
    }
    const greaterThanMatch = range.match(/>\s*([\d.]+)\s*([a-zA-Z/%]*)/);
    if (greaterThanMatch) {
      const minVal = parseFloat(greaterThanMatch[1]);
      return { min: minVal, max: minVal * 2, unit: greaterThanMatch[2] || '' };
    }
    return null;
  };

  const getStatusColor = () => {
    switch (status) {
      case 'normal': return 'bg-green-500';
      case 'warning': return 'bg-yellow-500';
      case 'critical': return 'bg-red-500';
      default: return 'bg-gray-500';
    }
  };

  const parsedValue = parseValue(value);
  const parsedRange = parseRange(normalRange);

  if (!parsedValue || !parsedRange) {
    const statusDotPosition = status === 'critical' ? 15 : status === 'warning' ? 40 : 62;

    return (
      <div className={`${compact ? 'py-2' : 'py-3'}`}>
        <div className="flex items-center justify-between mb-2">
          <span className={`font-medium text-gray-700 ${compact ? 'text-xs' : 'text-sm'}`}>
            {parameter}
          </span>
          <div className="flex items-center gap-3">
            <span className={`text-gray-600 ${compact ? 'text-xs' : 'text-sm'}`}>
              <span className="font-semibold text-gray-900">{value}</span>
              {' / '}
              <span className="text-gray-500">{normalRange}</span>
            </span>
          </div>
        </div>

        <div
          className="relative"
          onMouseEnter={() => setShowTooltip(true)}
          onMouseLeave={() => setShowTooltip(false)}
        >
          <div className={`relative w-full ${compact ? 'h-6' : 'h-8'} rounded-lg overflow-hidden bg-gray-100`}>
            <div
              className="absolute h-full bg-gradient-to-r from-red-200 via-green-200 to-red-200"
              style={{ width: '100%' }}
            />
            <div
              className={`absolute top-1/2 -translate-y-1/2 z-20 transition-all duration-300 ${compact ? 'w-3 h-3' : 'w-4 h-4'}`}
              style={{ left: `calc(${statusDotPosition}% - ${compact ? '6px' : '8px'})` }}
            >
              <div className={`w-full h-full rounded-full ${getStatusColor()} border-2 border-white shadow-lg`} />
              <div className={`absolute -top-1 -left-1 w-full h-full rounded-full ${getStatusColor()} animate-ping opacity-75`} />
            </div>
          </div>

          <div className={`flex justify-between mt-1 text-xs text-gray-500`}>
            <span className="text-gray-400">Value: <span className="font-medium text-gray-700">{value}</span></span>
            <span className="text-gray-400">Expected: <span className="font-medium text-gray-700">{normalRange}</span></span>
          </div>

          {showTooltip && (
            <div className="absolute left-1/2 -translate-x-1/2 -top-20 bg-gray-900 text-white px-3 py-2 rounded-lg text-xs whitespace-nowrap z-30 shadow-xl">
              <div className="font-semibold mb-1">Reference Range Details</div>
              <div>Your Value: <span className="font-bold">{value}</span></div>
              <div>Normal Range: <span className="font-bold">{normalRange}</span></div>
              <div>Status: <span className={`font-bold ${status === 'normal' ? 'text-green-400' : status === 'warning' ? 'text-yellow-400' : 'text-red-400'}`}>{status.toUpperCase()}</span></div>
              <div className="absolute left-1/2 -translate-x-1/2 top-full w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900" />
            </div>
          )}
        </div>
      </div>
    );
  }

  const { numeric: valueNum } = parsedValue;
  const { min: rangeMin, max: rangeMax, unit } = parsedRange;

  const extendedMin = rangeMin - (rangeMax - rangeMin) * 0.5;
  const extendedMax = rangeMax + (rangeMax - rangeMin) * 0.5;
  const totalRange = extendedMax - extendedMin;
  const normalStart = ((rangeMin - extendedMin) / totalRange) * 100;
  const normalWidth = ((rangeMax - rangeMin) / totalRange) * 100;

  let valuePosition = ((valueNum - extendedMin) / totalRange) * 100;
  valuePosition = Math.max(0, Math.min(100, valuePosition));

  return (
    <div className={`${compact ? 'py-2' : 'py-3'}`}>
      <div className="flex items-center justify-between mb-2">
        <span className={`font-medium text-gray-700 ${compact ? 'text-xs' : 'text-sm'}`}>
          {parameter}
        </span>
        <div className="flex items-center gap-3">
          <span className={`text-gray-600 ${compact ? 'text-xs' : 'text-sm'}`}>
            <span className="font-semibold text-gray-900">{value}</span>
            {' / '}
            <span className="text-gray-500">{normalRange}</span>
          </span>
        </div>
      </div>

      <div
        className="relative"
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
      >
        <div className={`relative w-full ${compact ? 'h-6' : 'h-8'} rounded-lg overflow-hidden bg-gray-100`}>
          <div
            className="absolute h-full bg-gradient-to-r from-red-200 via-green-200 to-red-200"
            style={{ width: '100%' }}
          />
          <div
            className="absolute h-full bg-green-300 opacity-60"
            style={{ left: `${normalStart}%`, width: `${normalWidth}%` }}
          />
          <div className="absolute top-0 bottom-0 w-0.5 bg-green-700 z-10" style={{ left: `${normalStart}%` }} />
          <div className="absolute top-0 bottom-0 w-0.5 bg-green-700 z-10" style={{ left: `${normalStart + normalWidth}%` }} />
          <div
            className={`absolute top-1/2 -translate-y-1/2 z-20 transition-all duration-300 ${compact ? 'w-3 h-3' : 'w-4 h-4'}`}
            style={{ left: `calc(${valuePosition}% - ${compact ? '6px' : '8px'})` }}
          >
            <div className={`w-full h-full rounded-full ${getStatusColor()} border-2 border-white shadow-lg`} />
            <div className={`absolute -top-1 -left-1 w-full h-full rounded-full ${getStatusColor()} animate-ping opacity-75`} />
          </div>
        </div>

        <div className={`flex justify-between mt-1 text-xs text-gray-500`}>
          <span>{extendedMin.toFixed(1)}{unit}</span>
          <span className="font-medium text-green-700">{rangeMin}{unit} - {rangeMax}{unit}</span>
          <span>{extendedMax.toFixed(1)}{unit}</span>
        </div>

        {showTooltip && (
          <div className="absolute left-1/2 -translate-x-1/2 -top-20 bg-gray-900 text-white px-3 py-2 rounded-lg text-xs whitespace-nowrap z-30 shadow-xl">
            <div className="font-semibold mb-1">Reference Range Details</div>
            <div>Your Value: <span className="font-bold">{value}</span></div>
            <div>Normal Range: <span className="font-bold">{normalRange}</span></div>
            <div>Status: <span className={`font-bold ${status === 'normal' ? 'text-green-400' : status === 'warning' ? 'text-yellow-400' : 'text-red-400'}`}>{status.toUpperCase()}</span></div>
            <div className="absolute left-1/2 -translate-x-1/2 top-full w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900" />
          </div>
        )}
      </div>
    </div>
  );
}
