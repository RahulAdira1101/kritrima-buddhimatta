# Retention review — 17 October 2026

## Scope and non-destructive preview

This is a **development-workspace** inventory, not a production inventory or
permission to delete data. No historical uploads, caches, saved reports or
accounts were deleted. No real warning emails were sent.

Run the metadata-only preview with:

    node --import tsx/esm scripts/privacy-retention-preview.ts

The command has no apply mode. The operator privacy page exposes the same
aggregate information, independently protected by the existing admin gate.
No filenames, email addresses, report text or patient identifiers are included.

| Development category | Count / size | Review result |
|---|---:|---|
| Untracked historical upload files | 15 / 2,874,067 bytes | Ownership unconfirmed; do not interpret “untracked” as permission to erase |
| Old unowned analysis cache rows | 41 | All older than 24 hours; separate historical approval required |
| Old unowned translation cache rows | 5 | All older than 24 hours; separate historical approval required |
| Old unowned translation task rows | 5 | All older than 24 hours; separate historical approval required |
| Expired new owned temporary rows/uploads | 0 | Existing narrowly scoped hourly cleanup unchanged |
| Accounts inactive for 12 months | 0 | No warning recipients or deletion candidates |

Untracked file modification dates range from 1 August through 1 September
2026. Unowned cached data ranges from 2 August through 30 September 2026.
The historical preview checks saved-report references in both current and
legacy URL formats, without reading file contents or following symlinks.

Historical cleanup is **not implemented as an enabled bulk action**. Before
any historical deletion, separately approve its exact current environment,
categories and fresh inventory; exclude saved reports and accounts. Deletion
would remove the relevant cached results and may require regeneration if
someone subsequently needs them. Do not assume a backup or instant recovery.
Production needs its own read-only preview and approval.

## Warning workflow and safeguards

- The inactivity threshold is 12 calendar months, evaluated by PostgreSQL.
- A sender must be explicitly configured on a verified, sending-enabled
  custom Resend domain. Shared `onboarding@resend.dev`, missing domain-read
  permissions, verification failures and tracking-enabled configuration block
  sending. This check does not alter DNS or provider settings.
- Explicit operator enablement and a confirmed operator contact are required
  in addition to sender verification. These checks cannot enable deletion.
- Warnings contain no patient/report details, tracking links or HTML. They
  tell the recipient how to sign in, preserve an active account, or request
  export/erasure. They are essential account notices, not optional weekly
  health reminders.
- Send acceptance is not delivery proof. Only an observed `delivered` status
  starts the clock. Review cannot become eligible before 30 complete days
  after that observation, and cannot precede the earliest date stated in
  the notice (initially 32 days after the attempt).
- Delayed, queued, unavailable or unknown delivery does not authorize deletion.
  Bounce, complaint, suppression and failed delivery invalidate proof and
  require operator attention; they do not trigger repeated bounce emails.
- Transport failures retry with exponential backoff, at most five attempts.
  Attempts are recorded before transport, with per-attempt idempotency keys.
  A process crash is not recorded as delivered. Transport timeouts may have
  an uncertain outcome; a retry may repeat a notice, but it can never count
  an unconfirmed message as delivered.
- Meaningful authenticated activity and sign-in reset both warning proof and
  retry state. Background polling is not account use. Native database epoch
  precision protects resets that occur while mail is in flight.
- The job is bounded, account-locked, and prioritises new/due warnings and
  receipt checks without letting already-delivered accounts starve the queue.
  Provider failures are recorded without storing patient details or raw errors.
- The one new delivery-metadata column is additive in the development schema.
  There is no startup/build DDL and no production schema mutation script.
  Production schema changes use the normal Publish diff/confirmation process.

## Current operational blocks

### Owner decision — 17 October 2026

The owner explicitly chose to retain **all historical data for further
review**, including the 51 expired unowned cache/task rows and 15 untracked
files. No historical deletion is authorised. A future purge needs fresh,
separate informed approval; the approved temporary-data retention period does
not override this decision.

The owner has a domain, but it is not yet verified for sending. This does not
establish sender readiness or delivery. Keep warning sends and automatic
account deletion disabled while verification and authorised live delivery
checks remain outstanding.

`RESEND_FROM_EMAIL` is not configured. Live sender/domain verification and
delivery to an authorised synthetic recipient therefore have **not** been
proved. The operator contact is also unconfirmed. Do not use mocked tests,
an API key, or an accepted-send response as delivery evidence.

`savedReportDeletionEnabled` and the approved policy's automatic inactivity
deletion switch remain **false**. The warning job and its admin endpoint have
no account-erasure action. Review-candidate counts are not authorisation to
delete. Provider retention, backups, actual notice delivery and operational
approval must be reviewed before any future automatic deletion feature.

## Verification

Synthetic tests cover sender rejection/domain checks, delivery versus send
acceptance, bounded retry, delayed/unknown/failed/bounced receipt states,
the full 30-day and promised-date boundaries, activity reset during transport,
read-only preview controls and legacy saved-report URL protection. These
tests use fake provider responses and do not demonstrate live email delivery.

The 31 new focused cases and 22 existing privacy-control integration cases
pass (53 total). The frontend typecheck and full production build pass.
The full server typecheck still reports unrelated existing errors, but none
in the new retention modules.

A real PostgreSQL transaction with a uniquely identified synthetic account
confirmed that account activity clears delivery metadata and that a callback
with the old native-precision activity token cannot restore it. That
transaction was rolled back. Integration tests create and clean up only their
own synthetic fixtures; no existing patient account or historical data was
purged. No provider delivery event in these tests is live-delivery evidence.
