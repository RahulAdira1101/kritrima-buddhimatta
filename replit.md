# Kritrima Buddhimattā - AI Health Report Analysis

## Overview
AI-powered health report analysis platform that helps users understand their medical reports in simple terms. Users upload medical reports (PDF or photo), and the app extracts text, analyzes it using OpenAI GPT-4o, and presents findings with precautions, dietary recommendations, and doctor referrals. Supports 12 Indian languages for full report translation, nearby healthcare facility search via OpenStreetMap, and a full diet chart generator.

## Architecture
- **Frontend**: React + TypeScript + Vite + Tailwind CSS (port 5000)
- **Backend**: Express API server (port 3001) with TypeScript via tsx
- **Database**: PostgreSQL via Drizzle ORM
- **AI**: OpenAI GPT-4o for medical report analysis
- **OCR**: Tesseract.js (client-side) for image-based reports
- **PDF**: pdfjs-dist (client-side) for PDF text extraction

## Project Structure
```
├── server/
│   ├── index.ts          # Express server setup (port 3001)
│   ├── routes.ts         # API routes (/api/*)
│   ├── analyze.ts        # OpenAI medical report analysis logic
│   ├── storage.ts        # Database CRUD operations via Drizzle
│   └── db.ts             # Database connection setup
├── shared/
│   └── schema.ts         # Drizzle schema (healthReports, reportFindings, appointments)
├── src/
│   ├── App.tsx            # Main app component
│   ├── main.tsx           # Entry point
│   ├── index.css          # Tailwind CSS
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
- `OPENAI_API_KEY` - OpenAI API key for GPT-4o analysis
- `RESEND_API_KEY` - Resend API key for password reset emails

## Running
The workflow runs `bash start.sh` which starts:
1. Express API server on port 3001
2. Vite dev server on port 5000 (proxies /api to 3001)

## Deployment
For production, set `NODE_ENV=production`. The Express server serves the built Vite frontend from `dist/`.
