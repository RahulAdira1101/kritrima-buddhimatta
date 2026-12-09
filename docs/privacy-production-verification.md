# Production privacy verification

Date: 2026-10-17. Status: **updated public deployment verified; remaining gaps
and authorization-gated checks below. This is not release approval or legal
certification.**

## New scan and current live verification

The newer attached checkDPDP report, printed 17 October at 05:29 pm, scored
46/100 (5 pass, 3 warn, 5 fail), versus the earlier 11:11 am report's 29/100
(4 pass, 1 warn, 8 fail). It examined five pages instead of one. These are
heuristic scores, not a legal conclusion.

The following current observations **supersede the older 404 baseline below**:

- The deployment service reports the public Autoscale app at
  https://base-44-kb.replit.app with a successful build.
- All five privacy routes return 200 and contain readable initial HTML.
  `/api/privacy/me` also returns 200. The data-rights route's initial loading
  panel is specifically insufficient; see the confirmed gap below.
- HSTS, CSP, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin` and Permissions-Policy are
  present. API responses checked use `Cache-Control: no-store, private`.
- Unauthenticated reports and a nonexistent test file return 401. No real
  report/file response was inspected.
- The application's `connect.sid` cookie has Secure, HttpOnly and SameSite=Lax.
  Cookie values were never recorded.
- A cross-origin POST to the consent endpoint with an explicitly invalid body
  returns 403. The same invalid request from the correct origin returns 400
  for missing informed consent. No consent receipt was granted.
- Read-only production metadata confirms `privacy_consents`,
  `privacy_requests`, `guardian_verifications`, `private_uploads`, the report
  processing-consent column, user activity/reminder/retention-warning columns,
  and owner/consent columns on analysis/translation caches and tasks. This
  confirms additive objects are present, not every constraint or migration
  history. No patient rows were queried and no schema/data mutation occurred.

One focused production browser pass monitored requests before first navigation,
rejected optional preferences, reopened the footer controls and rejected again:

- Reject All and Accept All have matching computed visual styling and height.
  The scanner's unequal-button failure is not reproduced.
- Remembering remains off after rejection; no health-data consent was given.
- Footer Cookie preferences reopens the dialog, and Privacy notice navigates
  correctly. The scanner's footer warnings are not reproduced.
- No analytics/collector requests were observed in the bounded test. The only
  third-party resource seen was `fonts.googleapis.com/css2`, a stylesheet.
  This does not establish absence of tracking on every route or future state.
- `GAESA` was also observed, separately from the application's session cookie.
  An official Replit documentation lookup identifies it as Google App Engine
  Session Affinity, an infrastructure routing cookie outside application
  configuration. Do not classify it as analytics or a login-session weakness
  from its name/flags. Its distinct role should be described accurately in the
  browser-storage notice.
- A CSP inline-handler refusal was logged on privacy pages, but did not prevent
  the tested navigation or preference controls. CSP was not weakened.

### Scanner findings: confirmed gaps versus limitations

| Finding | Current assessment |
| --- | --- |
| Reject equal to Accept: fail | Apparent heuristic false positive; matching styles verified live |
| Custom consent banner: warn | Banner works; lack of a recognised CMP library fingerprint does not establish noncompliance |
| Footer withdrawal/privacy links: warn | Existing footer markup and runtime controls verified |
| Public data rights: fail | **Confirmed:** initial HTML shows a loading panel and hydrated, signed-out UI shows only sign-in/registration, not public explanations of all six rights |
| Itemised privacy notice: fail | Current notice has data categories, providers and retention, but a clearer data-to-purpose/recipient/retention mapping and verified operator details are still needed |
| Grievance Officer: fail | **Confirmed:** no verified operator/officer contact has been supplied; do not invent names, email, address or guarantees |
| Children's notice: fail | A genuine guardian safeguard is described, but explicitly defining children as under 18 and explaining the current paused workflow would improve clarity |
| Cross-border disclosure: pass | Not proof of no foreign processing: server-side AI providers are invisible to a script-domain scan |
| Form-level consent: pass | The scanner found no forms in initial HTML; hydrated account/medical flows still need their own verification |

No accounts were created, no sign-in/health/guardian consent was submitted, no
files were uploaded, no email/AI call was triggered and no patient data was
accessed in this review. Signed-in export, withdrawal, erasure, owner isolation
and authenticated report/file responses remain untested in production pending
the release prerequisites and authorization for isolated synthetic fixtures.

References:
- `attached_assets/dpdp-scan-base-44-kb.replit.app-2026-10-17_(1)_1792238456216.pdf`
- https://docs.replit.com/help/deployment-and-publishing

## Historical baseline before the updated publication

The deployment service reported a public, successfully built Autoscale
deployment at https://base-44-kb.replit.app. No publish or production migration
was requested or performed. The operator/contact and independently approved
guardian-verification prerequisites are still unresolved. This baseline must
not be used as release approval or legal certification.

## Passive live checks

Only unauthenticated public GET requests were made. No patient records,
credentials, AI calls or synthetic account writes were used in production.

| Request | Observed result |
| --- | --- |
| `/` | 200; older application shell, no readable privacy notice in initial HTML |
| `/privacy` | 404 |
| `/cookie-policy` | 404 |
| `/data-rights` | 404 |
| `/grievance-officer` | 404 |
| `/children-policy` | 404 |
| `/api/privacy/me` | 404, `{"error":"Not found"}` |
| `/api/reports` | 401, authentication required |
| `/api/files/privacy-audit-nonexistent-file` | 401, authentication required |

All sampled responses had HSTS. None had the new application CSP,
X-Content-Type-Options, Referrer-Policy or Permissions-Policy headers.
The sampled API errors had no Cache-Control header; authenticated report/file
response caching was **not** assessed. Public HTML used `private, max-age=0`.

These observations show that the merged privacy implementation is not live.
They do not establish authenticated session-cookie security, successful
same-origin mutation enforcement, account erasure or production consent gating.
An edge/proxy cookie must not be confused with the application's login session.

## Schema and tracking limits

An attempted read-only production metadata query was refused with
“Production database access requires an authenticated user.” No schema/data
mutation was attempted, and schema application is **unverified**. Confirm the
actual production database target before treating a managed-database replica
as evidence about the application's own connection.

The root HTML contained the application's own bundle reference. That is not
proof that browser-runtime or proxy-injected tracking is absent. A real browser
network inspection of the approved published build remains required. The
official Replit documentation search reports that Publishing analytics injects
a tracker when enabled and that disabling analytics and republishing removes
it. Neither setting changes nor publishing was performed.

References:
- https://docs.replit.com/features/publishing/project-analytics
- https://docs.replit.com/features/publishing/after-you-publish

The third-party scanner was not rerun against an unreleased fix. A fresh scan
of the approved published version is supporting evidence, not legal approval.

## Local safety correction during verification

The final implementation review identified separately structured age units
as an outstanding disclosure risk. Local eligibility now combines numeric or
string ages with adjacent age-unit fields, nested age objects and explicit
age-in-months/week/day fields. Conflicting, unsupported and malformed numeric
age representations are ineligible instead of implicitly becoming adult ages.
Week conversion does not use the unsafe approximation of exactly 52 weeks
per year. Real-router tests require child/ambiguous requests to return 403 and
assert that neither AI provider entry point was called.

The correction is local only. It does not remedy the older live deployment.
Frontend typecheck and production build pass. Across the focused eligibility,
real-router privacy, consent component, queue lease, public privacy and routing
suites, all 73 tests pass. The expanded fixture count initially hit the
per-IP privacy rate limiter; fictional test clients now use separate reserved
test IPs, rather than disabling or weakening the production limiter.

## Remaining post-approval work

1. Resolve the operator, guardian, processor and retention release prerequisites
   in `privacy-dpdp-remediation.md`; obtain the owner's publish decision.
2. Use the supported publish flow and inspect schema changes without any
   destructive migration or historical patient-data purge.
3. Public URL/page/header and unauthenticated checks have now been completed
   above. Recheck only after a new change invalidates those observations.
4. With isolated synthetic accounts only, verify secure application sessions,
   same-origin mutations, consent/withdrawal, owner isolation and authenticated
   report/file no-store headers. Do not upload real reports or incur AI charges.
5. The public first-visit/rejection network pass is completed above. Additional
   authenticated processing withdrawal and other route-specific network
   checks remain separate; do not enable tracking simply to perform a test.
6. The owner supplied a new external scanner report, reviewed above. After
   the remaining public-content fixes, a further scan can support the review
   but must not be represented as legal certification.
