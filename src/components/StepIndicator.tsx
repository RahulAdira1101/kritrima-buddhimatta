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
                flex items-center justify-center rounded-none border-2 border-ink transition-all duration-300
                ${compact ? 'w-7 h-7' : 'w-9 h-9'}
                ${
                  /* White on vivid Emerald is ~2.5:1, so a completed step fills
                     with the text-safe Emerald instead. Pending sits on white
                     rather than Mist: Charcoal on Mist is 4.2:1. */
                  step.status === 'completed'
                    ? 'bg-signal-deep text-white'
                    : step.status === 'processing'
                    ? 'bg-poster text-white'
                    : step.status === 'error'
                    ? 'bg-oxblood text-white'
                    : 'bg-white text-soft'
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
                      ? 'bg-signal-deep'
                      : step.status === 'processing'
                      ? 'bg-poster'
                      : 'bg-deep'
                  }
                `}
              />
            )}
          </div>
          <div className="flex-1 pb-2">
            <div
              className={`
                font-body font-medium transition-colors duration-300
                ${compact ? 'text-sm' : 'text-base'}
                ${
                  step.status === 'completed'
                    ? 'text-signal-deep'
                    : step.status === 'processing'
                    ? 'text-poster'
                    : step.status === 'error'
                    ? 'text-oxblood'
                    : 'text-soft'
                }
              `}
            >
              {step.label}
            </div>
            {step.subLabel && (
              <div
                className={`
                  text-soft mt-0.5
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
