import { env } from '../config/env.js';

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

export const isEmailOtpEnabled = () => Boolean(env.BREVO_API_KEY && env.BREVO_SENDER_EMAIL);

/**
 * Sends a 6-digit OTP via Brevo's HTTP API for email verification or password reset.
 * Throws if Brevo rejects the request so callers don't silently swallow delivery failures.
 */
export async function sendOtpEmail(to, code, { purpose = 'verify' } = {}) {
  if (!isEmailOtpEnabled()) {
    throw new Error('BREVO_API_KEY and BREVO_SENDER_EMAIL must be configured');
  }

  const isReset = purpose === 'reset';
  const subject = isReset ? `${code} is your Ryvo password reset code` : `${code} is your Ryvo verification code`;
  const heading = isReset ? 'Reset your password' : 'Verify your college email';
  const description = isReset
    ? 'Enter this 6-digit code in Ryvo to set a new password. It expires in 10 minutes.'
    : 'Enter this 6-digit code in Ryvo to finish signing up. It expires in 10 minutes.';

  const res = await fetch(BREVO_URL, {
    method: 'POST',
    headers: {
      'api-key': env.BREVO_API_KEY,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: env.BREVO_SENDER_NAME, email: env.BREVO_SENDER_EMAIL },
      to: [{ email: to }],
      subject,
      htmlContent: `
        <div style="font-family: sans-serif; max-width: 440px; margin: 0 auto; padding: 24px;">
          <h2 style="margin: 0 0 12px;">${heading}</h2>
          <p style="color: #444; line-height: 1.5;">
            ${description}
          </p>
          <div style="font-size: 32px; font-weight: 800; letter-spacing: 6px; padding: 16px 20px; background: #FFF8E1; border-radius: 10px; text-align: center; margin: 20px 0;">
            ${code}
          </div>
          <p style="color: #777; font-size: 13px;">
            If you didn’t request this, you can safely ignore this email.
          </p>
        </div>
      `,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error('Brevo API error:', res.status, detail);
    throw new Error('Could not send verification email');
  }
}
