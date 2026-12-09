# Privacy remediation and release checklist

## Scope and legal basis

This addresses the attached checkDPDP scan dated 17 October 2026 (one page,
heuristic score 29/100). It is not legal certification. A higher scan score is
not evidence of operational compliance. The scanner's assertions that a missing
banner proves tracking, that all rights fall under section 11, or that every
operator must promise a statutory 30-day response are not adopted uncritically.

Authoritative references consulted:
- [MeitY notified Rules, enforcement timeline and corrigendum](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa)
- [Government explanation, 14 November 2025](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190014)

The phased commencement timetable, applicability, required officer designation,
lawful retention exceptions and final guardian method require legal review.
Service targets are acknowledgement within 7 days and response within 30 days,
subject to any shorter applicable deadline. These are targets, not a false
statement of a universal legal deadline.

## Scan finding matrix

| Scan check | Engineering response | Remaining limitation |
|---|---|---|
| Consent banner | First-visit preferences, no preselected optional storage | Essential session use does not depend on optional acceptance |
| Reject equal to Accept | Equally styled buttons and customisation | Remembering settings is not permission for analytics |
| Tracker gating | Custom application analytics disabled; production CSP restricts scripts/connections | Platform/proxy-injected tracking needs published-site verification; official docs search did not establish an opt-out |
| Consent Mode v2 | No Google Analytics/GTM configured | Not applicable; do not add Google scripts to satisfy a scanner |
| Withdrawal | Preferences reopen everywhere; anonymous withdrawal and password-confirmed account withdrawal | Already dispatched processor requests cannot be recalled |
| Privacy notice link | Global links and build-time readable public routes | Publishing is a separate user action |
| Itemised notice | Categories, purposes, AI/email/hosting recipients, storage and actual limits | Legal identity, address, contact, provider terms not supplied/verified |
| Data principal rights | All six rights listed; durable encrypted owner-only intake/status/operator responses; export/erasure | Correction/nomination/grievance require a real operator handling the queue |
| Grievance contact | Working in-app grievance intake and explicit pending-contact notice | Actual operator identity, monitored email and legitimate correspondence address must be supplied |
| Children's data | Adult account holders; independent guardian checks; never treat a checkbox as verification | Collection/approvals remain paused until a method is approved; no blanket adults-only report policy |
| Security headers | CSP, HSTS in production, nosniff, referrer/permissions restrictions, no-store API, same-origin mutations | CSP deliberately permits existing font/OCR providers; voice Q&A retains user-authorised microphone access |
| Form-level consent | Separate current, explicit notice enforced before upload/AI/storage in public and signed-in flows | No prechecked processing boxes; authentication and rights remain reachable without health processing |
| Cross-border disclosure | AI/email/hosting recipients and unverified transfer limits disclosed | Actual geography/contracts need operator confirmation; no India-only or blanket no-training claim |

Check labels are grouped by subject where the heuristic report duplicates
requirements. Re-scan the actual published pages after release prerequisites
are met; no new score has been claimed.

## Owner-approved policy and safeguards

- New orphan uploads and temporary analysis/translation results: 24 hours.
  Reads reject expired results. Hourly cleanup only touches ownership-tagged
  new temporary records, never legacy files or saved reports.
- Saved reports: user-directed erasure. The approved future inactive-account
  schedule is 12 months plus at least 30 days advance warning; it remains
  disabled, rather than silently deleting real patients' records.
- Weekly reminders: separate opt-in, off for new users/charts. Historical
  default-true rows do not prove opt-in; scheduled sends require a new explicit
  timestamp, active current consent and a fresh ownership check.
- Browser health UI caches are session-only, cleared on sign-out, report
  deletion, withdrawal and account erasure. Persistent display preferences are
  optional; necessary privacy choices themselves can be saved locally.
- No real bulk cleanup was run. The development preview found **15 legacy
  untracked upload files**, zero expired new temporary rows and zero inactive
  accounts. Review those files without exposing contents or filenames publicly.
- Historical unowned caches are not read by new requests. Their old ownership
  cannot be reconstructed reliably: do not claim they were erased per-user.
  A separate approved purge must address these copies before release.
- Security/consent/request/financial retention schedules and provider/backup
  deletion limits still need review. Do not invent immediate deletion or
  universal no-training/India-only-storage claims.

## Data and processor inventory

| Data | Purpose/location | Third parties / limits |
|---|---|---|
| Account email/password hash/session | Login and ownership in Postgres/session store | Hosting/database; password hash never exported |
| File, extracted text, findings, analyses | Requested report interpretation; encrypted uploads and selected fields | Groq/Anthropic receive necessary submitted content; contract, training controls, processing geography, subprocessors and retention unverified |
| Family profiles / approximate age | Report organisation and guardian eligibility | No new child collection until independent verification procedure approved |
| Diet/simulation/chat/progress | Features requested by the account | AI processors, database; no browser localStorage health persistence |
| Appointments/contact details | User-requested booking | Existing booking flow; operator must confirm actual downstream recipients |
| Email address and message | Requested service email / opted-in weekly check-in | Resend; verified sending domain required; delivery/provider copies are not recalled by account erasure |
| Consent version/subject/time/withdrawal | Demonstrate current choices and enforce processing | Database; no health text, IP or identity document added to consent evidence |
| Rights/grievance/verification request | Identity-confirmed handling | Details/responses/reference encrypted; do not paste identity-document content |
| Browser font/OCR requests | Rendering and local extraction | Google Fonts, OCR worker/CDN/tessdata endpoints as used by existing code; do not claim these never contact third parties |

## Rights and erasure runbook

1. Direct the person to `/data-rights`. Existing password holders sign in;
   privacy-only accounts do not require a completed medical report. Requests
   require password reauthentication. Do not reveal someone else's records or
   account existence through the request intake.
2. An operator already authorised through `ADMIN_EMAILS` opens the same page's
   administration panel. No administrator is fabricated or auto-appointed.
   Acknowledge, investigate ownership and record a minimised response; pending
   requests show their due date. Resolve the actual correction/nomination or
   grievance, not just its UI status.
3. For a guardian, approve an independent adult-age/authority procedure first.
   Accept only minimised references to independently reviewed evidence.
   Approval is disabled in code until that prerequisite is resolved. Never
   approve yourself, infer authority from an email/relationship label, or
   store government ID scans in the rights form.
4. Withdrawal waits for already-running work under the same account lock,
   then revokes every active grant, stops queued analyses/reminders and removes
   owned translation tasks. It does not pretend to recall a request already
   sent to an AI provider.
5. Erasure requires password + exact destructive confirmation. Owned files
   must unlink successfully (missing files are idempotent). DB deletion runs
   transactionally across reports, child rows, uploads, profiles, progress,
   appointments, requests, reset tokens, wallet/demo billing rows and sessions.
   Cache/task erasure follows consent provenance, including other browser
   sessions. Failure is not reported as success. Another user's records are
   never purged. A file-I/O/DB failure is retryable; no startup bulk purge.
6. Do not claim backup/provider/previous-email deletion. Follow the verified
   processor-specific process when available and communicate actual limits.
   Legacy unowned copies need the separately approved purge above.

## Incident response

Restrict access, contain the affected route/account, preserve minimised
evidence outside health-content logs, determine data/people/processors
affected, and have the operator/legal adviser assess applicable Board and
individual notification duties/timelines. Record mitigation and recovery,
including backup-restoration suppression of previously erased accounts.
Do not publish a fabricated "72h always" promise or send alerts without
verified recipients and a responsible operator.

## Release blockers (do not publish as fully compliant)

1. Actual legal operating identity, monitored privacy/grievance email,
   correspondence address, responsible operator and response coverage.
2. Approved independent guardian-age/authority procedure, including what proof
   is accepted, minimal evidence retention, revocation and review.
3. AI/email/hosting/database processor terms, geography, training controls,
   subprocessor and backup/deletion limits; platform-injected analytics check.
4. Separately reviewed legacy uploads/caches purge and minimised audit/
   consent/request/security/financial retention schedule.
5. Proven inactivity warning delivery/retries plus safe approval of live
   inactive-account deletion. It is currently dry-run only.
6. Production schema changes and public-page/header verification through the
   normal publish flow. No production migration or publish was performed here.

## Operational checks

- Additive migration: `migrations/privacy-dpdp.sql`. Applied only in development.
  No startup DDL or forced database/schema replacement.
- `npm run build` includes all five crawler-readable privacy pages.
- `npm run typecheck` checks the frontend; the existing server tsconfig has
  unrelated legacy errors and is not represented as fully clean.
- `npx vitest run server/tests/privacy-controls.test.ts server/tests/privacy-public-pages.test.ts`
  covers consent/children/ownership/withdrawal concurrency/rights/erasure,
  non-destructive retention and production route/security behaviours.
  Integration fixtures are isolated fictional accounts, not patient data.
- On future changes, keep new health-processing routes inside the server
  consent gate and client helper, and give every asynchronous task a consent
  reference, an owner and the account privacy lock. Lock connections must not
  exhaust the main application's query pool.

Verification completed: production build and frontend typecheck pass; 73
targeted backend, route, existing SEO/queue-lease and consent-component checks
pass. One desktop/mobile browser pass verified rights intake, export,
withdrawal, erasure, preferences and public pages. It found a consent-event
entry/settlement issue, fixed and confirmed with focused component tests for
agreement, cancellation and a plain event. No second browser pass was run.
Browser WebGL restrictions generated non-blocking existing 3D renderer errors;
the privacy flows remained usable. No live AI call was needed for this privacy
verification. Existing provider model-health warnings were not changed.

The final safety review also identified structured-age and write-route gaps.
The server now requires processing consent for mutations by default, with
explicit account/security/billing/non-patient-administration exceptions;
withdrawal, deletion, reminder opt-out and selecting an existing profile remain
reachable. Direct requests to diet saves, simulation-state saves, report/profile
writes and other health writes reject withdrawn consent. Eligibility examines
nested structured demographics, labeled extracted ages and the owned stored
report/profile ages, not just one OCR expression. Queue processing checks known
ages before provider calls and discards newly identified child results before
profile/result persistence. Tests exercise the actual health router behind the
gate, with AI providers disabled, and enumerate its mutation inventory so new
routes cannot silently bypass consent.
History/profile GET routes also no longer implicitly create health-derived
profiles. Legacy records without profiles remain in the unassigned-reports
view/private export until the owner explicitly organises them.

Separately structured age units and string-valued month fields are covered by
eligibility and real-router provider-call assertions. This closes the remaining
age-unit disclosure gap identified by the final review.

See `privacy-production-verification.md` for the dated, read-only live baseline.
The newer owner-supplied scan and current live checks supersede that older
baseline: the five privacy routes, security headers and privacy API now work;
read-only metadata confirms the additive privacy tables and key columns.
The public data-rights explanations and verified grievance contact remain
missing. A focused browser pass confirmed matching consent-button styling,
working footer controls and no observed analytics requests during rejection.
Authenticated production actions remain untested pending prerequisites and
authorization. This is not legal certification or release approval.
