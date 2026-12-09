# Kritrima Buddhimattā - AI Health Report Analysis

## Overview
AI-powered health report analysis platform that helps users understand their medical reports in simple terms. Users upload medical reports (PDF or photo), and the app extracts text, analyzes it using Anthropic Claude (claude-opus-4-5), and presents findings with precautions, dietary recommendations, and doctor referrals. Supports 12 Indian languages for full report translation, nearby healthcare facility search via OpenStreetMap, and a full diet chart generator.

## Architecture
- **Frontend**: React + TypeScript + Vite + Tailwind CSS (port 5000)
- **Backend**: Express API server (port 3001) with TypeScript via tsx
- **Database**: PostgreSQL via Drizzle ORM
- **AI**: Anthropic Claude (claude-opus-4-5) for medical report analysis
- **OCR**: Tesseract.js (client-side) for image-based reports
- **PDF**: pdfjs-dist (client-side) for PDF text extraction

## Project Structure
```
├── server/
│   ├── index.ts          # Express server setup (port 3001)
│   ├── routes.ts         # API routes (/api/*)
│   ├── analyze.ts        # Anthropic Claude medical report analysis logic
│   ├── storage.ts        # Database CRUD operations via Drizzle
│   └── db.ts             # Database connection setup
├── shared/
│   └── schema.ts         # Drizzle schema (healthReports, reportFindings, appointments)
├── src/
│   ├── App.tsx            # Main app component
│   ├── main.tsx           # Entry point
│   ├── index.css          # Tailwind CSS
│   ├── types/
│   │   └── simulation.ts  # Shared types for Disease Simulation Framework
│   ├── store/
│   │   └── simulationStore.ts  # Zustand store (localStorage-persisted simulation state)
│   ├── data/
│   │   └── demoData.ts    # Pre-computed demo datasets (breast cancer, diabetes, COVID-19)
│   ├── components/
│   │   ├── LandingPage.tsx        # Main upload + wizard flow
│   │   ├── ResultsPage.tsx        # Analysis results display
│   │   ├── FilePreview.tsx        # Document preview
│   │   ├── DoctorRecommendations.tsx  # Doctor cards
│   │   ├── AppointmentBooking.tsx # Booking modal
│   │   ├── AnimatedBackground.tsx # Background animations
│   │   ├── GraphVisualization.tsx # Charts
│   │   ├── ReferenceRangeBar.tsx  # Parameter range display
│   │   ├── Badge.tsx              # Severity badges
│   │   ├── ProgressBar.tsx        # Progress indicator
│   │   ├── StepIndicator.tsx      # Processing steps
│   │   ├── NameForm.tsx           # User name step
│   │   ├── EmailForm.tsx          # User email step
│   │   ├── LanguageSelection.tsx  # Language preference step
│   │   └── TermsAcceptance.tsx    # Terms step
│   ├── services/
│   │   ├── reportService.ts   # Report API calls
│   │   ├── storageService.ts  # File upload API calls
│   │   ├── pdfExtractor.ts    # Client-side PDF text extraction
│   │   └── ocrExtractor.ts    # Client-side OCR with Tesseract.js
│   ├── utils/
│   │   ├── severityCalculator.ts
│   │   └── textPreprocessor.ts
│   └── lib/
│       └── api.ts         # Appointment API calls
├── public/                # Static assets (logo, pdf.worker)
├── start.sh               # Startup script (runs both servers)
├── vite.config.ts         # Vite config with API proxy to port 3001
├── drizzle.config.ts      # Drizzle config for schema push
└── tsconfig.server.json   # TypeScript config for server code
```

## Key Features
- **Diet Chart Download**: After generating a diet chart, users can download it as a print-ready HTML file
- **Health Dashboard**: Circular progress rings per parameter category + Recharts line charts showing parameter trends across multiple reports, with "Good Job!" banner on improvement
- **Follow-up Reminder Email**: "Remind Me" button in Dashboard sends a branded email with follow-up test recommendations via Resend
- **Disease Simulation Framework**: Full-screen 5-stage AI pipeline (Ontology → Graph → Simulation → Report → Chat)
  - Stage 01: Entity extraction with animated line-scan and chip waterfall
  - Stage 02: ForceGraph2D interactive relationship graph with community detection
  - Stage 03: 30-round multi-agent canvas simulation across 3 microenvironments; rAF spatial rendering
  - Stage 04: Full clinical report with timeline, trajectory chart, PDF export (html2pdf.js)
  - Stage 05: Natural-language agent chat (per-agent multi-turn, Report Agent meta-narrator)
  - **Demo Mode**: 3 pre-computed datasets (HER2+ breast cancer, T2D, COVID-19) — all 5 stages pre-loaded, no API calls
  - **Zustand persistence**: State saved to localStorage (`kb-disease-sim-v1`); survives page refresh
  - **Stage help tooltips**: `?` icon on every stage tab explains what that stage does
  - **Descriptive loading**: Stage03 shows "Generating rounds X–Y of 30…" with real round count

## Key API Routes
- `POST /api/upload` - Upload medical report files
- `GET /api/files/:filename` - Serve uploaded files
- `POST /api/analyze` - Analyze extracted text with OpenAI
- `POST /api/reports` - Save analysis results to database
- `GET /api/reports` - List all reports
- `GET /api/reports/:id` - Get single report
- `DELETE /api/reports/:id` - Delete a report
- `POST /api/appointments` - Book an appointment
- `GET /api/appointments` - List appointments
- `PATCH /api/appointments/:id/status` - Update appointment status
- `POST /api/auth/signin` - Sign in with email + password
- `GET /api/users/exists?email=` - Check if email is registered
- `POST /api/auth/forgot-password` - Request password reset email (always returns 200)
- `POST /api/auth/reset-password` - Reset password with token
- `POST /api/followup-reminder` - Send follow-up test reminder email via Resend

## Database Tables
- `health_reports` - Uploaded reports with analysis data
- `report_findings` - Individual findings per report
- `appointments` - Doctor appointment bookings
- `password_reset_tokens` - Password reset tokens with 1-hour expiry

## Environment Variables
- `DATABASE_URL` - PostgreSQL connection string (auto-provided)
- `ANTHROPIC_API_KEY` - Anthropic API key for Claude claude-opus-4-5 analysis
- `RESEND_API_KEY` - Resend API key for password reset emails

## Running
The workflow runs `bash start.sh` which starts:
1. Express API server on port 3001
2. Vite dev server on port 5000 (proxies /api to 3001)

## Deployment
For production, set `NODE_ENV=production`. The Express server serves the built Vite frontend from `dist/`.

## AI model routing & health
Every AI call goes through one gateway (`server/ai/model.ts`'s `callGroq`, task-routed via `TASKS`/`MODELS`) so a model swap is a one-line change in that file, not a grep-and-replace across the codebase. `server/ai/checkModelHealth.ts` polls Groq's live model list at boot and every Monday 09:00, logging `[model-health] ⚠️` if a configured model has been deprecated — check that log first if several unrelated AI features start failing at once. `callGroq` also auto-retries the same slot (up to 3 attempts) when Groq's own JSON-mode validator rejects a `gpt-oss-*` response as malformed (`json_validate_failed`) — an occasional model-family quirk on larger nested-JSON schemas, not a capacity issue.

## Database schema changes
`shared/schema.ts` is the source of truth, but changes to it are **not** applied to any existing database automatically — `npx drizzle-kit push` still has to be run by hand against that environment's `DATABASE_URL`, and merging a task that adds a column does not do this for you. A column can ship in code, pass review, and still be missing from a real database until someone runs the push, at which point every query touching that column throws `column "..." does not exist` as a live 500.

`drizzle-kit push` can also stop and wait for an interactive answer it can't get in an unattended run — most notably a "truncate table?" confirmation when it wants to add a `UNIQUE` constraint to a column (e.g. `users.email`) that already has data. When that happens, do not force through the interactive prompt blindly. Check first whether the constraint is actually safe (e.g. query for duplicate values); if it's safe, apply it in a way that doesn't require the interactive confirmation; if you're not sure, add a plain `ALTER TABLE ... ADD COLUMN` for just the column that's actually needed and leave the unrelated constraint change for its own deliberate migration.

To catch drift before it reaches a user:
- The server checks `shared/schema.ts` against the live database at every startup (`server/schemaDrift.ts`, wired into `server/index.ts`). A missing column is logged loudly under `[schema-drift]`; in production (`NODE_ENV=production`) the server refuses to start rather than serve broken queries. In dev it logs and continues, so local iteration on `shared/schema.ts` before running the push isn't blocked.
- **`npm run check-schema-drift` is a standalone diagnostic, deliberately NOT wired into `npm run build`.** It was briefly part of the deploy `build` script, but that created a deadlock: production schema is only synced by Replit's Publish flow (introspect dev vs. prod → diff → apply), and that sync happens after a successful build — so gating the build on "prod already matches dev" made every publish that included a schema change fail before the platform ever got a chance to apply it. Run it manually against any environment's `DATABASE_URL` when you want an early warning (e.g. before a manual `drizzle-kit push`), but do not re-add it to `build`. It runs two checks and exits non-zero if either finds drift:
  1. Missing columns — same check as the startup one above.
  2. Push-diff drift — runs the same read-only diff `drizzle-kit push` computes (via `drizzle-kit/api`'s `pushSchema`) without applying anything or prompting. This catches drift a column-by-column comparison can't see, like a constraint named differently in the DB than Drizzle's snapshot expects (e.g. `users_email_key` vs. `users_email_unique`) or an undeclared table Drizzle would offer to `DROP` — both of which previously surfaced only when someone ran `drizzle-kit push` interactively and hit a "truncate/drop this table?" prompt. If the diff needs a confirmation Drizzle can't get non-interactively, that itself counts as data-loss drift and fails the check.
- The missing-column check only flags *missing* columns (schema has it, DB doesn't) — the exact failure mode that causes a 500. An extra column the DB has but the schema doesn't is not flagged; it's usually intentional and nothing queries it. The push-diff check is stricter: any pending statement at all (including a merely additive one, like a table whose migration hasn't been run against this DB yet) is reported as drift, since the whole point is that `drizzle-kit push` against this environment should be a no-op before you deploy to it.
- `drizzle.config.ts`'s `tablesFilter: ["!session"]` excludes the `connect-pg-simple`-owned `session` table from both Drizzle CLI and the push-diff check (`server/schemaDrift.ts`'s `TABLES_FILTER` mirrors it) — keep the two in sync if another externally-owned table is added.
