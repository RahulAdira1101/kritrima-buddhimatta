import { useState } from 'react';
import { User, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface NameFormProps {
  onNext: (firstName: string, lastName: string) => void;
  onClose?: () => void;
  initialFirstName?: string;
  initialLastName?: string;
}

export default function NameForm({ onNext, onClose, initialFirstName = '', initialLastName = '' }: NameFormProps) {
  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName, setLastName] = useState(initialLastName);
  const [errors, setErrors] = useState({ firstName: '', lastName: '' });
  const dialogRef = useDialogFocus<HTMLDivElement>();

  const validateName = (name: string, fieldName: string): string => {
    if (!name.trim()) return `${fieldName} is required`;
    if (name.trim().length < 2) return `${fieldName} must be at least 2 characters`;
    if (!/^[a-zA-Z\s'-]+$/.test(name)) return `${fieldName} can only contain letters, spaces, hyphens, and apostrophes`;
    return '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const firstNameError = validateName(firstName, 'First name');
    const lastNameError = validateName(lastName, 'Last name');
    setErrors({ firstName: firstNameError, lastName: lastNameError });
    if (!firstNameError && !lastNameError) onNext(firstName.trim(), lastName.trim());
  };

  return (
    <div
      ref={dialogRef}
      className="editorial-modal editorial-modal-backdrop fixed inset-0 flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="name-form-title"
    >
      <div className="editorial-modal-panel max-w-md w-full p-8 relative">
        {onClose && (
          <button
            type="button"
            data-testid="button-close-name-form"
            onClick={onClose}
            aria-label="Close name form"
            className="modal-close absolute top-4 right-4 w-8 h-8 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 border-2 border-ink bg-butter mb-4">
            <User className="w-8 h-8 text-poster" />
          </div>
          <h2 className="modal-title text-2xl mb-2" id="name-form-title">What's your name?</h2>
          <p className="text-soft text-sm">We'll use this to personalise your health report</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label htmlFor="firstName" className="block text-sm font-medium text-ink mb-2">First Name</label>
            <input
              type="text"
              id="firstName"
              value={firstName}
              onChange={(e) => { setFirstName(e.target.value); if (errors.firstName) setErrors({ ...errors, firstName: '' }); }}
              className={`modal-input w-full px-4 py-3 ${errors.firstName ? 'border-oxblood' : ''} focus:outline-none transition-colors`}
              placeholder="Enter your first name"
              autoFocus
            />
            {errors.firstName && <p className="mt-2 text-sm text-oxblood">{errors.firstName}</p>}
          </div>

          <div>
            <label htmlFor="lastName" className="block text-sm font-medium text-ink mb-2">Last Name</label>
            <input
              type="text"
              id="lastName"
              value={lastName}
              onChange={(e) => { setLastName(e.target.value); if (errors.lastName) setErrors({ ...errors, lastName: '' }); }}
              className={`modal-input w-full px-4 py-3 ${errors.lastName ? 'border-oxblood' : ''} focus:outline-none transition-colors`}
              placeholder="Enter your last name"
            />
            {errors.lastName && <p className="mt-2 text-sm text-oxblood">{errors.lastName}</p>}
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
