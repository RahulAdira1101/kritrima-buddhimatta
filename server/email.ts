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
      `<li style="padding:6px 0;color:#334155;font-size:14px;border-bottom:1px solid rgba(0,0,0,0.05);">🔬 ${item}</li>`
    ).join('');
    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>Follow-up Reminder — Kritrima Buddhimattā</title></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 0;">
    <tr><td align="center">
      <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <tr><td style="background:linear-gradient(135deg,#06b6d4,#6366f1);padding:32px 40px;text-align:center;">
          <h1 style="margin:0;font-size:22px;font-weight:700;color:#ffffff;">Kritrima Buddhimattā</h1>
          <p style="margin:6px 0 0;font-size:12px;color:rgba(255,255,255,0.8);">AI-Powered Medical Report Analysis</p>
        </td></tr>
        <tr><td style="padding:36px 40px;">
          <div style="background:#fef9c3;border:1px solid #fde68a;border-radius:12px;padding:16px 20px;margin-bottom:28px;display:flex;align-items:center;gap:12px;">
            <span style="font-size:24px;">⏰</span>
            <div>
              <p style="margin:0;font-size:14px;font-weight:700;color:#92400e;">Follow-up Testing Reminder</p>
              <p style="margin:4px 0 0;font-size:12px;color:#a16207;">Based on your report dated ${reportDate}</p>
            </div>
          </div>
          <h2 style="margin:0 0 8px;font-size:20px;font-weight:700;color:#0f172a;">Hello, ${patientName}!</h2>
          <p style="margin:0 0 24px;font-size:14px;color:#475569;line-height:1.7;">
            ${doctorName ? `Dr. ${doctorName} has recommended` : 'Your medical report analysis recommends'} the following follow-up tests to monitor your health progress:
          </p>
          <div style="background:#f8fafc;border-radius:12px;padding:20px;border:1px solid #e2e8f0;margin-bottom:24px;">
            <p style="margin:0 0 12px;font-size:12px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.05em;">Recommended Tests</p>
            <ul style="margin:0;padding:0;list-style:none;">${itemsHtml}</ul>
          </div>
          <p style="margin:0 0 28px;font-size:13px;color:#64748b;line-height:1.6;background:#f0fdf4;border-radius:10px;padding:14px 16px;border-left:3px solid #22c55e;">
            💡 <strong>Pro tip:</strong> Uploading your new report to Kritrima Buddhimattā will show you exactly how much you've improved with beautiful trend charts.
          </p>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:0 0 24px;"/>
          <p style="margin:0;font-size:12px;color:#94a3b8;line-height:1.6;">
            This reminder was sent from your Kritrima Buddhimattā health report analysis. Always consult your doctor before any medical decisions.
          </p>
        </td></tr>
        <tr><td style="padding:16px 40px;background:#f8fafc;text-align:center;border-top:1px solid #e2e8f0;">
          <p style="margin:0;font-size:11px;color:#94a3b8;">Made with ❤️ in India · Kritrima Buddhimattā</p>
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
<body style="margin:0;padding:0;background:#020817;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#020817;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="480" cellpadding="0" cellspacing="0" style="background:rgba(10,22,40,0.98);border:1px solid rgba(255,255,255,0.1);border-radius:16px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,rgba(6,182,212,0.15),rgba(99,102,241,0.15));padding:32px 40px;text-align:center;border-bottom:1px solid rgba(255,255,255,0.08);">
              <h1 style="margin:0;font-size:22px;font-weight:600;color:#ffffff;">Kritrima <span style="background:linear-gradient(90deg,#67e8f9,#60a5fa);-webkit-background-clip:text;-webkit-text-fill-color:transparent;">Buddhimattā</span></h1>
              <p style="margin:6px 0 0;font-size:12px;color:#64748b;letter-spacing:0.05em;">AI-Powered Medical Report Analysis</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:40px;">
              <h2 style="margin:0 0 12px;font-size:20px;font-weight:600;color:#f1f5f9;">Reset your password</h2>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#94a3b8;">
                We received a request to reset the password for your Kritrima Buddhimattā account.
                Click the button below to choose a new password. This link expires in <strong style="color:#e2e8f0;">1 hour</strong>.
              </p>
              <div style="text-align:center;margin:32px 0;">
                <a href="${resetUrl}" style="display:inline-block;padding:14px 32px;background:linear-gradient(135deg,#06b6d4,#6366f1);color:#ffffff;text-decoration:none;border-radius:50px;font-size:15px;font-weight:600;letter-spacing:0.02em;">Reset Password</a>
              </div>
              <p style="margin:24px 0 0;font-size:13px;color:#64748b;line-height:1.6;">
                If the button doesn't work, copy and paste this link into your browser:
              </p>
              <p style="margin:8px 0 0;font-size:12px;color:#475569;word-break:break-all;">${resetUrl}</p>
              <hr style="margin:32px 0;border:none;border-top:1px solid rgba(255,255,255,0.08);" />
              <p style="margin:0;font-size:12px;color:#475569;line-height:1.6;">
                If you didn't request a password reset, you can safely ignore this email. Your password will not be changed.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:20px 40px;text-align:center;border-top:1px solid rgba(255,255,255,0.06);">
              <p style="margin:0;font-size:11px;color:#334155;">Made with ❤️ in India &nbsp;·&nbsp; Kritrima Buddhimattā</p>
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
