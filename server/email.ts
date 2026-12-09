import { PRINT_COLOR, PRINT_FONT } from "../src/lib/pdfBrand.js";

/**
 * Every HTML email in this file (diet chart, follow-up reminder, weekly
 * check-in) shares this one palette/type system with the printable diet
 * chart and PDF exports — see src/lib/pdfBrand.ts for the rationale. A
 * double quote inside a font stack would close an inline `style="…"`
 * attribute early, so EMAIL_FONT re-quotes PRINT_FONT's stacks with single
 * quotes; it is still derived from PRINT_FONT, not a separate hardcoded one.
 */
const EMAIL_FONT = {
  display: PRINT_FONT.display.replace(/"/g, "'"),
  body: PRINT_FONT.body.replace(/"/g, "'"),
  mono: PRINT_FONT.mono.replace(/"/g, "'"),
} as const;

export async function sendDietChartEmail(
  to: string,
  patientName: string,
  htmlContent: string
): Promise<{ success: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY not configured");
    return { success: false, error: "Email service not configured" };
  }
  try {
    const { Resend } = await import("resend");
    const resend = new Resend(apiKey);
    const fromEmail = process.env.RESEND_FROM_EMAIL || "Kritrima Buddhimattā <onboarding@resend.dev>";
    const { data, error } = await resend.emails.send({
      from: fromEmail,
      to,
      subject: `🥗 Your Recovery Diet Plan — ${patientName || 'Patient'}`,
      html: htmlContent,
    });
    if (error) {
      console.error("Resend diet chart email error:", error);
      return { success: false, error: error.message };
    }
    console.log("Diet chart email sent:", data?.id);
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send email";
    return { success: false, error: message };
  }
}

export async function sendFollowUpReminderEmail(
  to: string,
  patientName: string,
  followUpItems: string[],
  doctorName: string,
  reportDate: string
): Promise<{ success: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY not configured");
    return { success: false, error: "Email service not configured" };
  }
  try {
    const { Resend } = await import("resend");
    const resend = new Resend(apiKey);
    const fromEmail = process.env.RESEND_FROM_EMAIL || "Kritrima Buddhimattā <onboarding@resend.dev>";
    const itemsHtml = followUpItems.map(item =>
      `<li style="padding:6px 0;color:${PRINT_COLOR.ink};font-size:14px;border-bottom:1px solid ${PRINT_COLOR.border};">🔬 ${item}</li>`
    ).join('');
    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>Follow-up Reminder — Kritrima Buddhimattā</title></head>
<body style="margin:0;padding:0;background:${PRINT_COLOR.bg};font-family:${EMAIL_FONT.body};">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:${PRINT_COLOR.bg};padding:40px 0;">
    <tr><td align="center">
      <table width="520" cellpadding="0" cellspacing="0" style="background:${PRINT_COLOR.surface};border-radius:16px;overflow:hidden;border:1px solid ${PRINT_COLOR.border};">
        <tr><td style="background:${PRINT_COLOR.navy};padding:32px 40px;text-align:center;border-bottom:4px solid ${PRINT_COLOR.primary};">
          <h1 style="margin:0;font-size:22px;font-weight:700;color:${PRINT_COLOR.surface};font-family:${EMAIL_FONT.display};">Kritrima Buddhimattā</h1>
          <p style="margin:6px 0 0;font-size:12px;color:${PRINT_COLOR.slate};">AI-Powered Medical Report Analysis</p>
        </td></tr>
        <tr><td style="padding:36px 40px;">
          <div style="background:${PRINT_COLOR.bg};border:1px solid ${PRINT_COLOR.monitor};border-radius:12px;padding:16px 20px;margin-bottom:28px;">
            <p style="margin:0;font-size:14px;font-weight:700;color:${PRINT_COLOR.monitorDeep};font-family:${EMAIL_FONT.display};">⏰ Follow-up Testing Reminder</p>
            <p style="margin:4px 0 0;font-size:12px;color:${PRINT_COLOR.monitorDeep};">Based on your report dated ${reportDate}</p>
          </div>
          <h2 style="margin:0 0 8px;font-size:20px;font-weight:700;color:${PRINT_COLOR.ink};font-family:${EMAIL_FONT.display};">Hello, ${patientName}!</h2>
          <p style="margin:0 0 24px;font-size:14px;color:${PRINT_COLOR.muted};line-height:1.7;">
            ${doctorName ? `Dr. ${doctorName} has recommended` : 'Your medical report analysis recommends'} the following follow-up tests to monitor your health progress:
          </p>
          <div style="background:${PRINT_COLOR.bg};border-radius:12px;padding:20px;border:1px solid ${PRINT_COLOR.border};margin-bottom:24px;">
            <p style="margin:0 0 12px;font-size:12px;font-weight:700;color:${PRINT_COLOR.muted};text-transform:uppercase;letter-spacing:0.05em;">Recommended Tests</p>
            <ul style="margin:0;padding:0;list-style:none;">${itemsHtml}</ul>
          </div>
          <p style="margin:0 0 28px;font-size:13px;color:${PRINT_COLOR.normalDeep};line-height:1.6;background:${PRINT_COLOR.bg};border-radius:10px;padding:14px 16px;border-left:3px solid ${PRINT_COLOR.normal};">
            💡 <strong>Pro tip:</strong> Uploading your new report to Kritrima Buddhimattā will show you exactly how much you've improved with beautiful trend charts.
          </p>
          <hr style="border:none;border-top:1px solid ${PRINT_COLOR.border};margin:0 0 24px;"/>
          <p style="margin:0;font-size:12px;color:${PRINT_COLOR.slate};line-height:1.6;">
            This reminder was sent from your Kritrima Buddhimattā health report analysis. Always consult your doctor before any medical decisions.
          </p>
        </td></tr>
        <tr><td style="padding:16px 40px;background:${PRINT_COLOR.bg};text-align:center;border-top:1px solid ${PRINT_COLOR.border};">
          <p style="margin:0;font-size:11px;color:${PRINT_COLOR.slate};">Made with ❤️ in India · Kritrima Buddhimattā</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
    const { data, error } = await resend.emails.send({
      from: fromEmail,
      to,
      subject: `⏰ Follow-up Reminder: Your Health Tests`,
      html,
    });
    if (error) {
      console.error("Resend follow-up error:", error);
      return { success: false, error: error.message };
    }
    console.log("Follow-up reminder sent:", data?.id);
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send email";
    return { success: false, error: message };
  }
}

export async function sendWeeklyCheckinEmail(
  to: string,
  patientName: string,
  opts: {
    completedCount: number;
    totalMilestones: number;
    nextMilestone: { label: string; sublabel: string; icon: string } | null;
    startDate: string;
    daysSinceStart: number;
    completedMilestones: Array<{ label: string; icon: string; completedAt: string | null; note: string }>;
  }
): Promise<{ success: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY not configured");
    return { success: false, error: "Email service not configured" };
  }

  const { completedCount, totalMilestones, nextMilestone, startDate, daysSinceStart, completedMilestones } = opts;
  const pct = Math.round((completedCount / totalMilestones) * 100);
  const progressBar = `
    <div style="background:${PRINT_COLOR.border};border-radius:999px;height:10px;overflow:hidden;margin:10px 0 4px;">
      <div style="background:${PRINT_COLOR.primary};height:10px;width:${pct}%;border-radius:999px;"></div>
    </div>
    <p style="margin:0;font-size:12px;color:${PRINT_COLOR.muted};text-align:right;">${completedCount} / ${totalMilestones} milestones · ${pct}% complete</p>
  `;

  const completedRows = completedMilestones.length > 0
    ? completedMilestones.map(m => `
        <li style="padding:8px 0;border-bottom:1px solid ${PRINT_COLOR.border};display:flex;align-items:flex-start;gap:10px;">
          <span style="font-size:18px;flex-shrink:0;">${m.icon}</span>
          <div>
            <p style="margin:0;font-size:13px;font-weight:700;color:${PRINT_COLOR.normalDeep};">✓ ${m.label}</p>
            ${m.completedAt ? `<p style="margin:2px 0 0;font-size:11px;color:${PRINT_COLOR.slate};">Completed ${m.completedAt}</p>` : ''}
            ${m.note ? `<p style="margin:4px 0 0;font-size:12px;color:${PRINT_COLOR.muted};font-style:italic;">"${m.note}"</p>` : ''}
          </div>
        </li>`).join('')
    : `<li style="padding:8px 0;font-size:13px;color:${PRINT_COLOR.slate};">No milestones completed yet — that's okay, take it one step at a time!</li>`;

  const nextBlock = nextMilestone
    ? `<div style="background:${PRINT_COLOR.mist};border:1px solid ${PRINT_COLOR.border};border-radius:12px;padding:16px 20px;margin:20px 0;">
        <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:${PRINT_COLOR.primaryDeep};text-transform:uppercase;letter-spacing:0.05em;">👉 Next up</p>
        <p style="margin:0;font-size:15px;font-weight:700;color:${PRINT_COLOR.primaryDeep};">${nextMilestone.icon} ${nextMilestone.label}</p>
        <p style="margin:4px 0 0;font-size:13px;color:${PRINT_COLOR.primary};">${nextMilestone.sublabel}</p>
      </div>`
    : `<div style="background:${PRINT_COLOR.bg};border:1px solid ${PRINT_COLOR.normal};border-radius:12px;padding:16px 20px;margin:20px 0;">
        <p style="margin:0;font-size:15px;font-weight:700;color:${PRINT_COLOR.normalDeep};">🏆 All milestones complete — amazing work!</p>
      </div>`;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>Weekly Diet Check-in — Kritrima Buddhimattā</title></head>
<body style="margin:0;padding:0;background:${PRINT_COLOR.bg};font-family:${EMAIL_FONT.body};">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:${PRINT_COLOR.bg};padding:40px 0;">
    <tr><td align="center">
      <table width="520" cellpadding="0" cellspacing="0" style="background:${PRINT_COLOR.surface};border-radius:16px;overflow:hidden;border:1px solid ${PRINT_COLOR.border};">
        <tr><td style="background:${PRINT_COLOR.navy};padding:32px 40px;text-align:center;border-bottom:4px solid ${PRINT_COLOR.primary};">
          <h1 style="margin:0;font-size:22px;font-weight:700;color:${PRINT_COLOR.surface};font-family:${EMAIL_FONT.display};">Kritrima Buddhimattā</h1>
          <p style="margin:6px 0 0;font-size:12px;color:${PRINT_COLOR.slate};">AI-Powered Medical Report Analysis</p>
        </td></tr>
        <tr><td style="padding:36px 40px;">
          <div style="background:${PRINT_COLOR.bg};border:1px solid ${PRINT_COLOR.monitor};border-radius:12px;padding:16px 20px;margin-bottom:28px;">
            <p style="margin:0;font-size:14px;font-weight:700;color:${PRINT_COLOR.monitorDeep};font-family:${EMAIL_FONT.display};">📅 Weekly Diet Milestone Check-in</p>
            <p style="margin:4px 0 0;font-size:12px;color:${PRINT_COLOR.monitorDeep};">Day ${daysSinceStart} of your recovery · started ${startDate}</p>
          </div>

          <h2 style="margin:0 0 6px;font-size:20px;font-weight:700;color:${PRINT_COLOR.ink};font-family:${EMAIL_FONT.display};">Hey, ${patientName}! 👋</h2>
          <p style="margin:0 0 20px;font-size:14px;color:${PRINT_COLOR.muted};line-height:1.7;">
            It's time for your weekly diet milestone check-in. Here's how you're tracking — keep up the great work and remember to log how you feel!
          </p>

          <div style="background:${PRINT_COLOR.bg};border-radius:12px;padding:20px;border:1px solid ${PRINT_COLOR.border};margin-bottom:4px;">
            <p style="margin:0 0 10px;font-size:12px;font-weight:700;color:${PRINT_COLOR.muted};text-transform:uppercase;letter-spacing:0.05em;">Your Progress</p>
            ${progressBar}
          </div>

          ${nextBlock}

          <div style="background:${PRINT_COLOR.bg};border-radius:12px;padding:20px;border:1px solid ${PRINT_COLOR.border};margin-bottom:24px;">
            <p style="margin:0 0 12px;font-size:12px;font-weight:700;color:${PRINT_COLOR.muted};text-transform:uppercase;letter-spacing:0.05em;">Completed Milestones</p>
            <ul style="margin:0;padding:0;list-style:none;">${completedRows}</ul>
          </div>

          <div style="background:${PRINT_COLOR.bg};border-radius:10px;padding:14px 16px;margin-bottom:24px;border-left:3px solid ${PRINT_COLOR.normal};">
            <p style="margin:0;font-size:13px;color:${PRINT_COLOR.normalDeep};line-height:1.6;">
              💡 <strong>Tip:</strong> Open the app, tick off your latest milestone and jot a quick note about how you feel. Every check-in you log gives you a clearer picture of your recovery.
            </p>
          </div>

          <hr style="border:none;border-top:1px solid ${PRINT_COLOR.border};margin:0 0 24px;"/>
          <p style="margin:0;font-size:12px;color:${PRINT_COLOR.slate};line-height:1.6;">
            You're receiving this because you enabled weekly diet reminders on Kritrima Buddhimattā. Always consult your doctor before making medical decisions.
          </p>
        </td></tr>
        <tr><td style="padding:16px 40px;background:${PRINT_COLOR.bg};text-align:center;border-top:1px solid ${PRINT_COLOR.border};">
          <p style="margin:0;font-size:11px;color:${PRINT_COLOR.slate};">Made with ❤️ in India · Kritrima Buddhimattā</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  try {
    const { Resend } = await import("resend");
    const resend = new Resend(apiKey);
    const fromEmail = process.env.RESEND_FROM_EMAIL || "Kritrima Buddhimattā <onboarding@resend.dev>";
    const { data, error } = await resend.emails.send({
      from: fromEmail,
      to,
      subject: `🥗 Weekly Diet Check-in — Day ${daysSinceStart} of your recovery`,
      html,
    });
    if (error) {
      console.error("Resend weekly check-in error:", error);
      return { success: false, error: error.message };
    }
    console.log("Weekly check-in email sent:", data?.id);
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send email";
    return { success: false, error: message };
  }
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<{ success: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY is not configured — cannot send password reset email");
    return { success: false, error: "Email service not configured" };
  }

  try {
    const { Resend } = await import("resend");
    const resend = new Resend(apiKey);

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Reset your password — Kritrima Buddhimattā</title>
</head>
<body style="margin:0;padding:0;background:${PRINT_COLOR.bg};font-family:${EMAIL_FONT.body};">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:${PRINT_COLOR.bg};padding:40px 0;">
    <tr>
      <td align="center">
        <table width="480" cellpadding="0" cellspacing="0" style="background:${PRINT_COLOR.surface};border:1px solid ${PRINT_COLOR.border};border-radius:16px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background:${PRINT_COLOR.navy};padding:32px 40px;text-align:center;border-bottom:4px solid ${PRINT_COLOR.primary};">
              <h1 style="margin:0;font-size:22px;font-weight:700;color:${PRINT_COLOR.surface};font-family:${EMAIL_FONT.display};">Kritrima Buddhimattā</h1>
              <p style="margin:6px 0 0;font-size:12px;color:${PRINT_COLOR.slate};letter-spacing:0.05em;">AI-Powered Medical Report Analysis</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:40px;">
              <h2 style="margin:0 0 12px;font-size:20px;font-weight:700;color:${PRINT_COLOR.ink};font-family:${EMAIL_FONT.display};">Reset your password</h2>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:${PRINT_COLOR.muted};">
                We received a request to reset the password for your Kritrima Buddhimattā account.
                Click the button below to choose a new password. This link expires in <strong style="color:${PRINT_COLOR.ink};">1 hour</strong>.
              </p>
              <div style="text-align:center;margin:32px 0;">
                <a href="${resetUrl}" style="display:inline-block;padding:14px 32px;background:${PRINT_COLOR.primary};color:${PRINT_COLOR.surface};text-decoration:none;border-radius:50px;font-size:15px;font-weight:700;letter-spacing:0.02em;">Reset Password</a>
              </div>
              <p style="margin:24px 0 0;font-size:13px;color:${PRINT_COLOR.slate};line-height:1.6;">
                If the button doesn't work, copy and paste this link into your browser:
              </p>
              <p style="margin:8px 0 0;font-size:12px;color:${PRINT_COLOR.slate};word-break:break-all;">${resetUrl}</p>
              <hr style="margin:32px 0;border:none;border-top:1px solid ${PRINT_COLOR.border};" />
              <p style="margin:0;font-size:12px;color:${PRINT_COLOR.slate};line-height:1.6;">
                If you didn't request a password reset, you can safely ignore this email. Your password will not be changed.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:20px 40px;text-align:center;background:${PRINT_COLOR.bg};border-top:1px solid ${PRINT_COLOR.border};">
              <p style="margin:0;font-size:11px;color:${PRINT_COLOR.slate};">Made with ❤️ in India &nbsp;·&nbsp; Kritrima Buddhimattā</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    const fromEmail = process.env.RESEND_FROM_EMAIL || "Kritrima Buddhimattā <onboarding@resend.dev>";
    const { data, error } = await resend.emails.send({
      from: fromEmail,
      to,
      subject: "Reset your Kritrima Buddhimattā password",
      html,
    });

    if (error) {
      console.error("Resend error:", error);
      return { success: false, error: error.message };
    }

    console.log("Password reset email sent:", data?.id);
    return { success: true };
  } catch (err: unknown) {
    console.error("Email send error:", err);
    const message = err instanceof Error ? err.message : "Failed to send email";
    return { success: false, error: message };
  }
}
