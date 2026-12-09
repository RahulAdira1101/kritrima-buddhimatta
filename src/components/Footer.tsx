interface FooterProps {
  /** 'landing' (default) keeps the dark editorial/brutalist footer used on the
   * pre-login landing pages. 'clinical' switches to the calmer post-login
   * palette used across the authenticated app (dashboard, results page). */
  theme?: 'landing' | 'clinical';
}

export default function Footer({ theme = 'landing' }: FooterProps) {
  const isClinical = theme === 'clinical';

  // The clinical footer is pinned to the bottom of a light app shell, so it
  // stays light — a tinted band behind a hairline rule rather than a dark
  // slab — and stays compact, since it occupies viewport height permanently.
  const bar = isClinical ? 'bg-clinical-bg border-t border-clinical-border' : 'bg-ink border-t-2 border-ink';
  const textPrimary = isClinical ? 'text-clinical-ink' : 'text-concrete';
  // 75% ink on the clinical band clears 4.5:1; clinical-muted itself does not.
  const textSecondary = isClinical ? 'text-clinical-ink/75' : 'text-deep';
  const textMuted = isClinical ? 'text-clinical-ink/75' : 'text-soft';
  // Decorative mark — a brand identity hue, never a clinical-zone color.
  const accent = isClinical ? 'text-brand-coral' : 'text-oxblood';

  return (
    <footer className="relative mt-auto w-full flex-shrink-0 z-10">
      {/* Identity moment: the brand gradient as the footer rule. */}
      <div className="brand-gradient h-1 w-full" />

      <div className={`px-6 w-full ${isClinical ? 'py-2.5' : 'py-5'} ${bar}`}>
        <div
          className={`w-full flex items-center ${
            isClinical
              ? 'flex-row flex-wrap justify-center md:justify-between gap-x-5 gap-y-1'
              : 'flex-col md:flex-row justify-between gap-4'
          }`}
        >
          <div className="flex items-center gap-3">
            <img
              src="/KB_ai_health_logo_with_plus-removebg-preview.png"
              alt="Kritrima Buddhimattā"
              className={`${isClinical ? 'w-6 h-6' : 'w-8 h-8'} object-contain opacity-80`}
            />
            <div>
              <p className={`${textPrimary} font-body font-medium text-sm leading-tight`}>
                Kritrima <span className="font-semibold">Buddhimattā</span>
              </p>
              <p className={`${textSecondary} text-xs font-mono ${isClinical ? 'hidden sm:block' : ''}`}>
                AI-Powered Medical Report Analysis
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center gap-1 text-center">
            <div className={`flex items-center gap-2 text-sm font-medium ${textPrimary}`}>
              <span className="text-xl" role="img" aria-label="Indian Flag">🇮🇳</span>
              <span className="whitespace-nowrap">Made in India</span>
              <span className={`text-xs font-normal ${textSecondary}`}>with</span>
              <span className={`${accent} text-base`}>♥</span>
            </div>
            <p className={`text-[11px] ${textSecondary} ${isClinical ? 'hidden md:block' : ''}`}>
              Proudly built for every Indian citizen
            </p>
          </div>

          <div className="text-center md:text-right">
            <p className={`text-xs ${textSecondary}`}>
              © {new Date().getFullYear()} Kritrima Buddhimattā
            </p>
            <p className={`text-xs ${textMuted} ${isClinical ? 'hidden md:block' : ''}`}>All Rights Reserved</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
