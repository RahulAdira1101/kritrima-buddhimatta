import { useState } from 'react';
import { Globe, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface LanguageSelectionProps {
  onNext: (language: string) => void;
  onClose?: () => void;
  initialLanguage?: string;
}

const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'Hindi (हिन्दी)' },
  { code: 'bn', name: 'Bengali (বাংলা)' },
  { code: 'ta', name: 'Tamil (தமிழ்)' },
  { code: 'te', name: 'Telugu (తెలుగు)' },
  { code: 'mr', name: 'Marathi (मराठी)' },
  { code: 'gu', name: 'Gujarati (ગુજરાતી)' },
  { code: 'kn', name: 'Kannada (ಕನ್ನಡ)' },
  { code: 'ml', name: 'Malayalam (മലയാളം)' },
  { code: 'pa', name: 'Punjabi (ਪੰਜਾਬੀ)' },
  { code: 'es', name: 'Spanish (Español)' },
  { code: 'fr', name: 'French (Français)' },
  { code: 'de', name: 'German (Deutsch)' },
  { code: 'zh', name: 'Chinese (中文)' },
  { code: 'ar', name: 'Arabic (العربية)' },
  { code: 'pt', name: 'Portuguese (Português)' },
  { code: 'ru', name: 'Russian (Русский)' },
  { code: 'ja', name: 'Japanese (日本語)' },
  { code: 'ko', name: 'Korean (한국어)' },
  { code: 'it', name: 'Italian (Italiano)' },
];

export default function LanguageSelection({ onNext, onClose, initialLanguage = 'English' }: LanguageSelectionProps) {
  const [selectedLanguage, setSelectedLanguage] = useState(initialLanguage);
  const dialogRef = useDialogFocus<HTMLDivElement>();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNext(selectedLanguage);
  };

  return (
    <div
      ref={dialogRef}
      className="editorial-modal editorial-modal-backdrop fixed inset-0 flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="language-selection-title"
    >
      <div className="editorial-modal-panel max-w-md w-full p-8 relative">
        {onClose && (
          <button
            type="button"
            data-testid="button-close-language-form"
            onClick={onClose}
            aria-label="Close language selection"
            className="modal-close absolute top-4 right-4 w-8 h-8 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 border-2 border-ink bg-butter mb-4">
            <Globe className="w-8 h-8 text-poster" />
          </div>
          <h2 className="modal-title text-2xl mb-2" id="language-selection-title">Choose your language</h2>
          <p className="text-soft text-sm">Your report, read-aloud voice, and any questions you ask about it will all use this language</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label htmlFor="language" className="block text-sm font-medium text-ink mb-2">Preferred Language</label>
            <select
              id="language"
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="modal-input w-full px-4 py-3 focus:outline-none transition-colors"
              autoFocus
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.name}>{lang.name}</option>
              ))}
            </select>
          </div>

          <div className="modal-info p-4">
            <p className="text-xs">
              Your medical analysis, read-aloud narration, and answers to any questions you ask will all be in <strong>{selectedLanguage}</strong>, while maintaining medical accuracy and clarity.
            </p>
          </div>

          <button
            type="submit"
            className="modal-primary w-full px-6 py-3 transition-colors"
          >
            Next →
          </button>
        </form>
      </div>
    </div>
  );
}
