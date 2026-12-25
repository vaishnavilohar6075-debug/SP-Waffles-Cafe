import nodemailer from 'nodemailer';

let cachedTransporter = null;

function getMailConfig() {
  const service = String(process.env.SMTP_SERVICE || '').trim();
  const host = String(process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const secureEnv = String(process.env.SMTP_SECURE || '').trim().toLowerCase();
  const secure = secureEnv === 'true' || (secureEnv === '' && port === 465);
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').trim();
  const from =
    String(process.env.MAIL_FROM || '').trim() ||
    (user ? `"SP Waffles & Cafe" <${user}>` : '');

  return { service, host, port, secure, user, pass, from };
}

export function isMailerConfigured() {
  const { user, pass, service, host } = getMailConfig();
  return Boolean(user && pass && (service || host || user.endsWith('@gmail.com')));
}

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const cfg = getMailConfig();
  if (!cfg.user || !cfg.pass) {
    throw new Error('Nodemailer SMTP credentials are missing.');
  }

  const transportOptions = cfg.service
    ? {
        service: cfg.service,
        auth: { user: cfg.user, pass: cfg.pass },
      }
    : {
        host: cfg.host || 'smtp.gmail.com',
        port: cfg.port,
        secure: cfg.secure,
        auth: { user: cfg.user, pass: cfg.pass },
      };

  cachedTransporter = nodemailer.createTransport(transportOptions);
  return cachedTransporter;
}

export async function sendOtpEmail({ to, otp, purpose, ownerName = 'Owner' }) {
  const cfg = getMailConfig();
  if (!isMailerConfigured()) {
    const err = new Error('Email service is not configured on the server.');
    err.code = 'MAILER_NOT_CONFIGURED';
    throw err;
  }

  const isPasswordReset = purpose === 'RESET_PASSWORD';
  const subject = isPasswordReset
    ? 'SP Waffles & Cafe — Password Reset OTP'
    : 'SP Waffles & Cafe — Username Recovery OTP';
  const heading = isPasswordReset ? 'Reset Your Admin Password' : 'Recover Your Admin Username';
  const intro = isPasswordReset
    ? 'We received a request to reset the password for your SP Waffles & Cafe Owner Desk account.'
    : 'We received a request to recover the username for your SP Waffles & Cafe Owner Desk account.';

  const text = [
    `Hello ${ownerName},`,
    '',
    intro,
    '',
    `Your 6-digit OTP code is: ${otp}`,
    '',
    'This OTP is valid for 5 minutes and can only be used once.',
    'If you did not request this, you can safely ignore this email.',
    '',
    '— SP Waffles & Cafe',
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${subject}</title>
</head>
<body style="margin:0;padding:24px;background-color:#14110F;font-family:Arial,Helvetica,sans-serif;color:#F5EFEA;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background-color:#181310;border:1px solid #D95B00;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="padding:24px 28px 12px;border-bottom:1px solid rgba(255,255,255,0.1);">
        <div style="font-family:Georgia,serif;font-size:20px;font-weight:700;color:#E87A24;">
          SP Waffles &amp; Cafe
        </div>
        <div style="font-size:12px;color:#C9B9AC;margin-top:4px;">Owner Desk Security</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 28px;">
        <h1 style="margin:0 0 12px;font-family:Georgia,serif;font-size:20px;color:#FFFFFF;">${heading}</h1>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#D8C7B8;">
          Hello ${ownerName},<br /><br />${intro}
        </p>
        <div style="margin:20px 0;padding:18px;text-align:center;background-color:#14110F;border:1px dashed #D95B00;border-radius:12px;">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#C9B9AC;margin-bottom:6px;">
            One-Time Verification Code
          </div>
          <div style="font-family:'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#E87A24;">
            ${otp}
          </div>
        </div>
        <p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#C9B9AC;">
          This code expires in <strong style="color:#F5EFEA;">5 minutes</strong> and can be used only once. Never share this OTP with anyone.
        </p>
        <p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#9E8F82;">
          If you did not request this, please ignore this email — your account remains secure.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 28px;background-color:#14110F;border-top:1px solid rgba(255,255,255,0.08);font-size:11px;color:#9E8F82;text-align:center;">
        &copy; 2026 SP Waffles &amp; Cafe • Automated Security Message
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  const transporter = getTransporter();
  await transporter.sendMail({
    from: cfg.from,
    to,
    subject,
    text,
    html,
  });
}

export function resetMailerCache() {
  cachedTransporter = null;
}
