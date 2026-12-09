import { Resend } from "resend";

export type SenderReadiness = { ready: true; from: string } | { ready: false; code: string };

async function bounded<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([request, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("email_provider_timeout")), 10_000);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}

/** Never use the shared onboarding sender as proof of delivery. This check
 * is read-only: it does not add a domain, change DNS or send a test email. */
export async function retentionSenderReadiness(): Promise<SenderReadiness> {
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!from || /[\r\n]/.test(from)) return { ready: false, code: "sender_not_configured" };
  const address = from.match(/^(?:[^<>]+<)?([^<>\s]+@([a-zA-Z0-9.-]+))(?:>)?$/);
  if (!address || /(^|\.)resend\.dev$/i.test(address[2])) return { ready: false, code: "shared_or_invalid_sender" };
  if (!process.env.RESEND_API_KEY) return { ready: false, code: "email_service_not_configured" };
  try {
    const client = new Resend(process.env.RESEND_API_KEY);
    // A missing domain, a paginated list without this domain, or insufficient
    // API permissions is a block, never evidence of verification.
    const listed = await bounded(client.domains.list({ limit: 100 }));
    if (listed.error) return { ready: false, code: "domain_check_unavailable" };
    const domain = listed.data?.data.find(d => d.name.toLowerCase() === address[2].toLowerCase());
    if (!domain) return { ready: false, code: "sender_domain_not_found" };
    const checked = await bounded(client.domains.get(domain.id));
    if (checked.error || checked.data?.status !== "verified" || checked.data.capabilities.sending !== "enabled") {
      return { ready: false, code: "sender_domain_not_verified" };
    }
    if (checked.data.open_tracking !== false || checked.data.click_tracking !== false) {
      return { ready: false, code: "disable_email_tracking_before_sending" };
    }
    return { ready: true, from };
  } catch { return { ready: false, code: "domain_check_unavailable" }; }
}

/** Transport acceptance is NOT delivery. No patient/report details in the
 * subject or body; the user signs in through their usual bookmarked app. */
export async function sendRetentionWarning(to: string, from: string, notBefore: string, attemptKey: string): Promise<string> {
  const result = await bounded(new Resend(process.env.RESEND_API_KEY).emails.send({
    from, to,
    subject: "Account inactivity and saved-data retention notice",
    text: [
      "Your account has not been active for at least 12 months.",
      "The planned retention policy allows removal of inactive accounts and their saved reports after advance warning.",
      `No removal can take place before ${new Date(notBefore).toISOString().slice(0, 10)}, or before 30 full days after confirmed delivery of this notice, whichever is later.`,
      "Automatic inactivity deletion is currently disabled. This notice does not enable it; a separate operational review is required.",
      "Sign in through your usual app website to cancel this inactivity warning and keep your account active.",
      "You can export or delete your data, or submit a question, through Privacy / Data Rights in the app.",
      "This is an essential account notice, not an optional weekly health reminder.",
    ].join("\n\n"),
  }, { idempotencyKey: attemptKey }));
  if (result.error || !result.data?.id) throw new Error("warning_send_not_accepted");
  return result.data.id;
}

export async function retentionDeliveryEvent(messageId: string): Promise<string> {
  const result = await bounded(new Resend(process.env.RESEND_API_KEY).emails.get(messageId));
  if (result.error || !result.data) throw new Error("delivery_status_unavailable");
  return result.data.last_event;
}
