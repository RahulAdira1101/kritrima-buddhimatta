import { useState } from 'react';
import { X, Volume2 } from 'lucide-react';
import { getVoiceGenderPreference, setVoiceGenderPreference, type VoiceGender } from '../narration/voicePreference';

interface SettingsModalProps {
  onClose: () => void;
}

/**
 * App-wide settings surface, opened from the account menu. Currently holds
 * the read-aloud voice preference; add future account-level preferences
 * here rather than scattering them across the header dropdown.
 */
export default function SettingsModal({ onClose }: SettingsModalProps) {
  const [voiceGender, setVoiceGenderState] = useState<VoiceGender>(() => getVoiceGenderPreference());

  function selectVoiceGender(gender: VoiceGender) {
    setVoiceGenderState(gender);
    setVoiceGenderPreference(gender);
  }

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-clinical-surface rounded-xl shadow-xl w-full max-w-sm overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-clinical-ink/10">
          <h2 className="text-sm font-semibold text-clinical-ink">Settings</h2>
          <button
            data-testid="button-close-settings"
            onClick={onClose}
            aria-label="Close settings"
            className="text-clinical-muted hover:text-clinical-ink transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-4">
          <div className="flex items-center gap-2 mb-2">
            <Volume2 className="w-4 h-4 text-clinical-muted flex-shrink-0" />
            <span className="text-sm font-medium text-clinical-ink">Read-aloud voice</span>
          </div>
          <p className="text-xs text-clinical-muted mb-3">
            Choose the voice used when you tap "Read aloud" anywhere in the app.
          </p>
          <div className="flex gap-2">
            <button
              data-testid="button-voice-female"
              onClick={() => selectVoiceGender('female')}
              className={`flex-1 text-xs font-semibold px-3 py-2 rounded-full border transition-colors ${
                voiceGender === 'female'
                  ? 'bg-[#1153C0] text-white border-[#1153C0]'
                  : 'border-clinical-ink text-clinical-ink hover:bg-clinical-bg'
              }`}
            >
              Female
            </button>
            <button
              data-testid="button-voice-male"
              onClick={() => selectVoiceGender('male')}
              className={`flex-1 text-xs font-semibold px-3 py-2 rounded-full border transition-colors ${
                voiceGender === 'male'
                  ? 'bg-[#1153C0] text-white border-[#1153C0]'
                  : 'border-clinical-ink text-clinical-ink hover:bg-clinical-bg'
              }`}
            >
              Male
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
