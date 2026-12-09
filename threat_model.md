# Threat Model

## Project Overview

Kritrima Buddhimattā is a Node.js/Express + React/TypeScript health-report analysis platform. Users upload medical reports (PDF/image), which are OCR'd client-side and sent to the backend for AI analysis via Anthropic Claude / OpenAI GPT-4o. Results include findings, diet charts, appointments, disease simulation, and follow-up email reminders. The backend runs on port 3001 (Express), the frontend on port 5000 (Vite dev) or served from `dist/` in production.

**Tech Stack:** Express 4, Drizzle ORM + PostgreSQL, React + TypeScript + Vite, Multer (uploads), bcryptjs, Resend (email), node-cron.

## Assets

- **Patient medical records** — health_reports rows include patient name, email, password_hash, full AI analysis, lab findings, doctor referrals. Extremely sensitive PII/PHI.
- **Report findings** — detailed per-parameter medical analysis linked to a patient.
- **Uploaded files** — PDFs and images of real medical lab reports stored in `uploads/`.
- **Diet charts & progress** — diet_charts and diet_progress tables contain individualised clinical recommendations and milestone tracking keyed by patient email.
- **Password hashes** — bcrypt hashes stored in `health_reports.password_hash`.
- **Application secrets** — `ANTHROPIC_API_KEY`, `OPENAI_API_KEY_KB`, `RESEND_API_KEY`, `DATABASE_URL` in environment variables.
- **Appointments** — patient name, email, phone, booked doctor, date/time.

## Trust Boundaries

- **Browser → API (port 3001)** — all client requests cross here. Currently no session tokens or auth middleware; the API is effectively public.
- **API → PostgreSQL** — Drizzle ORM with parameterized queries; low SQL-injection risk.
- **API → OpenAI / Anthropic** — server-side calls with secret keys; SSRF not present but prompt injection from user-supplied text is a concern.
- **API → Resend email service** — key in env var; email content is partially AI/user-controlled.
- **Authenticated vs Unauthenticated** — intended authentication exists (sign-in returns latest report row), but NO middleware enforces authentication on any route. Every endpoint is effectively public.
- **Uploaded files directory** — served by `GET /api/files/:filename` without path-containment check.

## Scan Anchors

- **Production entry points:** `server/index.ts` (port 3001), all routes in `server/routes.ts`
- **Highest-risk areas:** `server/routes.ts` (auth/data endpoints), `server/storage.ts` (DB layer), file upload/serve at `/api/upload` and `/api/files/:filename`, `buildDietChartHtml()` in routes.ts
- **Public surface:** ALL API endpoints — no auth middleware is present anywhere
- **Dev-only:** `src/data/demoData.ts` (pre-computed demo datasets, no server-side impact)

## Threat Categories

### Spoofing / Authentication Bypass

The application has a sign-in endpoint (`POST /api/auth/signin`) but no session middleware, JWT issuance, or token validation on any other route. Every data endpoint is reachable without credentials. An attacker doesn't need to spoof any identity — they can access all patient data unauthenticated.

**Required guarantees:** All endpoints that read, write, or delete patient-specific data MUST require a valid authenticated session. Authentication state must be tracked server-side (session cookie or signed JWT) and validated by middleware on every protected route.

### Information Disclosure

`GET /api/reports` with no email parameter returns every health report in the database — including `password_hash`, PII, and full medical analysis. `GET /api/reports/:id` leaks all fields for any report. The sign-in response (`POST /api/auth/signin`) returns the raw DB row including `password_hash`.

`GET /api/files/:filename` serves uploaded files without constraining the resolved path to the `uploads/` directory, enabling path traversal to read arbitrary server files.

**Required guarantees:** API responses must omit `password_hash`. All data endpoints must be scoped to the authenticated user. File serving must validate the resolved path is inside `uploads/`.

### Tampering / Broken Access Control

`DELETE /api/reports/:id` is unauthenticated — any caller can delete any patient's report. `PATCH /api/appointments/:id/status` updates appointment status with no ownership check. `POST /api/diet-progress` overwrites any patient's milestone progress given just their email address.

### Denial of Service / Email Abuse

`POST /api/followup-reminder` and `POST /api/weekly-checkin` send emails to any supplied address with no authentication or meaningful rate limiting (the in-memory IP rate limiter applies only to `/diet-chart/email`). These endpoints can be used to spam arbitrary addresses.

### Elevation of Privilege

No roles or admin boundary exists, so this is currently not a distinct threat beyond the authentication gap.

### Injection

The `buildDietChartHtml` function in `routes.ts` constructs HTML email bodies by interpolating AI-generated and user-supplied strings (chartData fields, patientName, etc.) without HTML-entity encoding. Malicious AI output or a manipulated chartData payload could inject arbitrary HTML/script into the email.

CORS is set to wildcard (`app.use(cors())`), allowing any origin to make cross-origin requests to the API, amplifying cross-site attack surface.
