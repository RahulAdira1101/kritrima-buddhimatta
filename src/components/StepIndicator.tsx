import { Check, Loader2 } from 'lucide-react';

export interface ProcessingStep {
  id: string;
  label: string;
  status: 'pending' | 'processing' | 'completed' | 'error';
  subLabel?: string;
}

interface StepIndicatorProps {
  steps: ProcessingStep[];
  compact?: boolean;
}

export default function StepIndicator({ steps, compact = false }: StepIndicatorProps) {
  return (
    <div className={`w-full ${compact ? 'space-y-2' : 'space-y-4'}`}>
      {steps.map((step, index) => (
        <div key={step.id} className="flex items-start gap-3">
          <div className="flex flex-col items-center">
            <div
              className={`
                flex items-center justify-center rounded-full transition-all duration-300
                ${compact ? 'w-7 h-7' : 'w-9 h-9'}
                ${
                  step.status === 'completed'
                    ? 'bg-green-500 text-white'
                    : step.status === 'processing'
                    ? 'bg-blue-500 text-white'
                    : step.status === 'error'
                    ? 'bg-red-500 text-white'
                    : 'bg-gray-200 text-gray-400'
                }
              `}
            >
              {step.status === 'completed' ? (
                <Check className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
              ) : step.status === 'processing' ? (
                <Loader2 className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} animate-spin`} />
              ) : step.status === 'error' ? (
                <span className="text-lg font-bold">!</span>
              ) : (
                <span className={`${compact ? 'text-xs' : 'text-sm'} font-semibold`}>
                  {index + 1}
                </span>
              )}
            </div>
            {index < steps.length - 1 && (
              <div
                className={`
                  w-0.5 flex-1 transition-colors duration-300 mt-1
                  ${compact ? 'h-6' : 'h-8'}
                  ${
                    step.status === 'completed'
                      ? 'bg-green-500'
                      : step.status === 'processing'
                      ? 'bg-blue-500'
                      : 'bg-gray-200'
                  }
                `}
              />
            )}
          </div>
          <div className="flex-1 pb-2">
            <div
              className={`
                font-medium transition-colors duration-300
                ${compact ? 'text-sm' : 'text-base'}
                ${
                  step.status === 'completed'
                    ? 'text-green-700'
                    : step.status === 'processing'
                    ? 'text-blue-700'
                    : step.status === 'error'
                    ? 'text-red-700'
                    : 'text-gray-500'
                }
              `}
            >
              {step.label}
            </div>
            {step.subLabel && (
              <div
                className={`
                  text-gray-600 mt-0.5
                  ${compact ? 'text-xs' : 'text-sm'}
                `}
              >
                {step.subLabel}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
