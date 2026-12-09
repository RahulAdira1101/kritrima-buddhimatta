/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // ═══════════════════════════════════════════════════════════════════
      // KT AI Health — Brand & Design System v1.0
      // (attached_assets/KT_AI_Health_-_Brand_Guidelines_v1.0.pdf)
      //
      // Three layers, in the order the guidelines define them:
      //   1. BRAND GRADIENT — identity moments only (logo, covers, hero
      //      dividers). Never used to encode clinical meaning.
      //   2. FOUNDATION — navy neutrals that give the gradient a calm
      //      surface: structure and credibility.
      //   3. FOUR-ZONE SYSTEM + NEUTRALS — the product palette. The four
      //      zone colors carry FIXED clinical meaning everywhere and must
      //      always be paired with a label or icon, never color alone.
      // ═══════════════════════════════════════════════════════════════════
      colors: {
        // ── 1. Brand gradient (sampled from the logo mark) ───────────────
        //   orange → coral → magenta → violet → cobalt
        //   "the raw, unread report" resolving into "clarity, calm".
        //   Use via the .brand-gradient / .brand-gradient-text helpers in
        //   src/index.css; the individual stops are here for one-off accents.
        'brand-orange': '#F87841', // gradient start
        'brand-coral': '#E24D66', // transition
        'brand-coral-deep': '#A81E45', // text-safe coral (brand-coral is ~3.4:1 on white)
        'brand-magenta': '#B73794', // midpoint
        'brand-violet': '#7A2FC0', // single-color accent when gradient isn't possible
        'brand-violet-light': '#A97BE0', // violet for DARK surfaces — brand-violet is ~2.6:1 on navy
        'brand-cobalt': '#1153C0', // gradient end — also the product's primary action color
        'brand-cobalt-light': '#7FA3EE', // cobalt for DARK surfaces — brand-cobalt is ~2.6:1 on navy

        // ── 2. Foundation ────────────────────────────────────────────────
        'brand-navy': '#0B1437', // Midnight Navy — dark backgrounds, primary text
        'brand-indigo': '#1E2A5E', // Deep Indigo — secondary dark, section headers

        // ── 3a. Legacy editorial tokens ──────────────────────────────────
        // The pre-brand landing/editorial theme kept these names; they are
        // now aliases onto brand values so the older surfaces (legacy
        // landing page, editorial modals) inherit the identity for free.
        //   concrete → Cloud page background     deep → Mist section fill
        //   ink → Midnight Navy                  soft → Charcoal body text
        //   signal → Emerald (positive)          poster → Cobalt (info)
        //   butter → Amber tint (annotation)     oxblood → deep Alert Red
        concrete: '#F5F7FB',
        deep: '#EEF2FB',
        ink: '#0B1437',
        soft: '#5F6779',
        signal: '#10B981',
        'signal-deep': '#0A7D5A',
        poster: '#1153C0',
        butter: '#FDECC8',
        oxblood: '#C22C2C',

        // ── 3b. Product palette ("clinical-*") ───────────────────────────
        // Every post-login screen (dashboard, results, glossary, modals,
        // doctor/appointment flows, simulations) is built from these.
        //
        //   clinical-bg            — Cloud, page background
        //   clinical-surface       — White, card/panel background
        //   clinical-border        — Fog, hairline border
        //   clinical-border-strong — emphasis border (selected/focus)
        //   clinical-ink           — Midnight Navy, primary text
        //   clinical-muted         — Charcoal, secondary/meta text
        //   clinical-primary       — Cobalt Blue, links/CTAs/informational
        //   clinical-primary-deep  — hover/emphasis on primary
        //   clinical-teal          — Teal zone: neutral / informational
        //   clinical-teal-deep     — text-safe teal
        //
        // Severity scale — the four-zone meanings, fixed everywhere:
        //   clinical-normal   Emerald — healthy / in range / defenders
        //   clinical-monitor  Amber   — annotation / worth watching
        //   clinical-discuss  deep Amber — talk to a doctor soon
        //   clinical-urgent   Alert Red — clinical risk only, never decorative
        //
        // Each vivid zone color is a FILL (chips, dots, bars, borders). Its
        // `-deep` sibling is the text-safe variant: the brand hues are tuned
        // for fills and drop below 4.5:1 as small text on white/Cloud, so
        // body copy and labels use `-deep` and reserve the vivid tone for
        // the shape the eye actually reads as a status.
        //
        // The `-deep` siblings are text-safe on LIGHT surfaces ONLY. On a dark
        // (Midnight Navy) panel the relationship inverts: `-deep` lands around
        // 3:1 and the *vivid* tone is the readable one. So: light surface →
        // `-deep` text; dark surface → vivid text. Cobalt and Violet have no
        // vivid tone bright enough for navy, hence `brand-cobalt-light` /
        // `brand-violet-light` above.
        //
        // A `-deep` tone on top of its OWN vivid fill also fails (e.g.
        // monitor-deep on monitor is ~2.8:1); put `clinical-ink` on a vivid
        // fill instead, or move the text onto a /10–/20 tint of it.
        'clinical-bg': '#F5F7FB', // Cloud
        'clinical-surface': '#FFFFFF', // White
        'clinical-border': '#E2E6EE', // Fog
        'clinical-border-strong': '#C2C9D8',
        'clinical-ink': '#0B1437', // Midnight Navy
        'clinical-muted': '#5F6779', // Charcoal
        'clinical-primary': '#1153C0', // Cobalt Blue
        'clinical-primary-deep': '#0E45A0',
        'clinical-teal': '#14B8A6', // Teal zone
        'clinical-teal-deep': '#0B7A6E',
        'clinical-normal': '#10B981', // Emerald zone
        'clinical-normal-deep': '#0A7D5A',
        'clinical-monitor': '#F59E0B', // Amber zone
        'clinical-monitor-deep': '#8A5A0B',
        'clinical-discuss': '#D97706',
        'clinical-discuss-deep': '#92400E',
        'clinical-urgent': '#FF6B6B', // Alert Red zone
        'clinical-urgent-deep': '#C22C2C',
        // Slate — placeholders and captions only (never body copy).
        'clinical-slate': '#98A0B3',
      },
      // ── Typography: three faces, three jobs ────────────────────────────
      // Georgia   → headlines, wordmarks, Patient Mode narrative. Bold only.
      // Calibri   → body copy, UI labels, buttons. The workhorse.
      // Consolas  → Clinician Mode output, lab values, code, audit trails.
      //
      // Georgia and Consolas ship with Windows/macOS/iOS; Calibri with
      // Windows/Office. Gelasio, Carlito and Inconsolata are the
      // metric-compatible open substitutes loaded from index.html, so Linux
      // and Android render the same shapes and line breaks.
      //
      //   font-display / font-serif → Georgia (display register)
      //   font-body / font-clinical → Calibri (UI register)
      //   font-mono                 → Consolas (clinical/data register)
      fontFamily: {
        // Calibri is the default UI face; `sans` is overridden so surfaces that
        // never opt into a font utility still land on the brand body stack.
        sans: ['Calibri', 'Carlito', '"Segoe UI"', 'system-ui', 'sans-serif'],
        display: ['Georgia', 'Gelasio', '"Times New Roman"', 'serif'],
        serif: ['Georgia', 'Gelasio', '"Times New Roman"', 'serif'],
        body: ['Calibri', 'Carlito', '"Segoe UI"', 'system-ui', 'sans-serif'],
        clinical: ['Calibri', 'Carlito', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['Consolas', 'Inconsolata', '"Cascadia Mono"', 'Menlo', 'monospace'],
      },
      backgroundImage: {
        // The signature identity device. Identity moments only — never data.
        'brand-gradient': 'linear-gradient(90deg, #F87841 0%, #E24D66 27%, #B73794 52%, #7A2FC0 76%, #1153C0 100%)',
      },
    },
  },
  plugins: [],
};
