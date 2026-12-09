export const NOTICE_VERSION = "2026-10-17";
// The owner has not yet approved an independently verifiable guardian
// procedure. An operator checkbox/reference must not bypass that decision.
export const GUARDIAN_VERIFICATION_READY = false;
export const DAY_MS = 86_400_000;
export const RETENTION = {
  temporaryHours: 24,
  inactiveMonths: 12,
  warningDays: 30,
  automaticInactiveDeletionEnabled: false,
  responseTargetDays: 30,
  acknowledgementTargetDays: 7,
  contactConfirmed: false,
} as const;

export function isAdmin(email?: string): boolean {
  return !!email && (process.env.ADMIN_EMAILS ?? "").split(",")
    .map(e => e.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());
}

