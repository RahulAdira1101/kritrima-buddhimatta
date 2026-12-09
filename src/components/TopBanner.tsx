import { useEffect, useRef, useState } from 'react';
import { TrendingUp, Dna, Upload, User, ChevronDown, ArrowLeft, Settings } from 'lucide-react';
import SettingsModal from './SettingsModal';

type ActiveView = 'dashboard' | 'disease_simulation' | null;

interface TopBannerProps {
  activeView: ActiveView;
  userName: string;
  onNavigateDashboard: () => void;
  onNavigateSimulation: () => void;
  onUpload: () => void;
  onSignOut: () => void;
  signOutLabel?: string;
  /** Optional slot rendered just before the account menu — used for the credit balance badge. */
  extraSlot?: React.ReactNode;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + last).toUpperCase();
}

/**
 * Re-skin of the results-page header into the calm-clinical pill-nav pattern —
 * same actions (Dashboard / Disease Simulation / Upload / Sign Out) as
 * before, only the presentation changes. The account menu follows the same
 * click-outside dropdown pattern as ProfileSwitcher, since the app has no
 * other existing menu convention to hook into.
 */
export default function TopBanner({
  activeView,
  userName,
  onNavigateDashboard,
  onNavigateSimulation,
  onUpload,
  onSignOut,
  signOutLabel = 'Sign Out',
  extraSlot,
}: TopBannerProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [menuOpen]);

  return (
    <header className="bg-clinical-surface border-b border-clinical-border shadow-[0_2px_8px_rgba(31,42,35,0.06)] sticky top-0 z-20">
      <div className="px-4 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src="/KB_ai_health_logo_with_plus-removebg-preview.png"
            alt="Kritrima Buddhimattā"
            className="w-7 h-7 object-contain"
          />
          <span className="text-sm text-clinical-ink hidden sm:inline">
            Kritrima <span className="font-semibold">Buddhimattā</span>
          </span>
        </div>

        <nav className="flex items-center gap-1.5">
          <button
            data-testid="button-view-dashboard"
            onClick={onNavigateDashboard}
            className={`flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-semibold transition-colors ${
              activeView === 'dashboard'
                ? 'bg-[#1153C0] text-white'
                : 'border border-clinical-ink text-clinical-ink hover:bg-clinical-bg'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Dashboard
          </button>
          <button
            data-testid="button-disease-simulation"
            onClick={onNavigateSimulation}
            className={`flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-semibold transition-colors ${
              activeView === 'disease_simulation'
                ? 'bg-[#1153C0] text-white'
                : 'border border-clinical-ink text-clinical-ink hover:bg-clinical-bg'
            }`}
          >
            <Dna className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Disease Simulation</span>
          </button>
          <button
            data-testid="button-upload-new"
            onClick={onUpload}
            className="flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-semibold border border-clinical-ink text-clinical-ink hover:bg-clinical-bg transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Upload report</span>
          </button>

          {extraSlot}

          <div className="w-px h-5 bg-clinical-ink/20 mx-1" />

          <div className="relative" ref={containerRef}>
            <button
              data-testid="button-account-menu"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Account menu"
              className="flex items-center gap-1 h-8 pl-1 pr-2 rounded-full border border-clinical-ink hover:bg-clinical-bg transition-colors"
            >
              <span className="w-6 h-6 rounded-full bg-clinical-normal/15 text-clinical-normal-deep text-[10px] font-bold flex items-center justify-center">
                {initialsOf(userName)}
              </span>
              <ChevronDown className="w-3 h-3 text-clinical-muted" />
            </button>

            {menuOpen && (
              <div className="absolute top-full right-0 mt-1.5 border border-clinical-ink bg-clinical-surface shadow-xl z-30 py-1 min-w-[180px] rounded-lg overflow-hidden">
                <div className="px-3 py-2 flex items-center gap-2 border-b border-clinical-ink/10">
                  <User className="w-3.5 h-3.5 text-clinical-muted flex-shrink-0" />
                  <span className="text-xs font-medium text-clinical-ink truncate">{userName}</span>
                </div>
                <button
                  data-testid="button-open-settings"
                  onClick={() => { setMenuOpen(false); setSettingsOpen(true); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-clinical-ink hover:bg-clinical-bg transition-colors border-b border-clinical-ink/10"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Settings
                </button>
                <button
                  data-testid="button-sign-out"
                  onClick={() => { setMenuOpen(false); onSignOut(); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-clinical-ink hover:bg-clinical-bg transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {signOutLabel}
                </button>
              </div>
            )}
          </div>
        </nav>
      </div>

      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </header>
  );
}
