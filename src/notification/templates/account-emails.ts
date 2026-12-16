/**
 * Short account emails (verify, reset, registration result). Names and
 * notes come from users, so they are escaped.
 */
const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function layout(title: string, body: string) {
  return `<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><title>${escapeHtml(title)}</title></head>
  <body style="margin:0;padding:24px;background:#f4f4f4;font-family:Arial,sans-serif;color:#1a1a1a">
    <table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;padding:32px">
      <tr><td>
        <p style="font-size:20px;font-weight:bold;margin:0 0 24px">VAAD</p>
        ${body}
        <p style="font-size:12px;color:#777;margin-top:32px">If you did not ask for this, you can ignore this email.</p>
      </td></tr>
    </table>
  </body>
</html>`;
}

const button = (link: string, label: string) =>
  `<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#0073a8;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(label)}</a></p>
   <p style="font-size:12px;color:#777">Or open this link: ${escapeHtml(link)}</p>`;

export function verifyEmailTemplate(name: string, link: string) {
  return layout(
    'Verify your email',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>Welcome to the VAAD Media Partner Network. Confirm your email to continue your registration.</p>
     ${button(link, 'Verify email')}
     <p>This link works for 24 hours.</p>`,
  );
}

export function resetPasswordTemplate(name: string, link: string) {
  return layout(
    'Reset your password',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>We got a request to reset your VAAD password.</p>
     ${button(link, 'Reset password')}
     <p>This link works for 30 minutes.</p>`,
  );
}

export function registrationApprovedTemplate(name: string, link: string) {
  return layout(
    'Your registration is approved',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>Your VAAD media partner registration has been approved. Your billboards can now be listed for brands to book.</p>
     ${button(link, 'Go to dashboard')}`,
  );
}

export function registrationRejectedTemplate(
  name: string,
  note: string,
  link: string,
) {
  return layout(
    'Your registration needs changes',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>We could not approve your VAAD media partner registration yet:</p>
     <p style="background:#fff5e6;padding:12px;border-radius:6px;white-space:pre-line">${escapeHtml(note)}</p>
     <p>Please update your details and submit again.</p>
     ${button(link, 'Update registration')}`,
  );
}

export function accountSuspendedTemplate(name: string, reason: string) {
  return layout(
    'Your account is suspended',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>Your VAAD media partner account has been suspended, so you cannot log in or manage your billboard listings for now.</p>
     <p style="background:#fff5e6;padding:12px;border-radius:6px;white-space:pre-line">${escapeHtml(reason)}</p>
     <p>Your records, bookings and transaction history are kept. Reply to this email or contact VAAD support if you think this is a mistake.</p>`,
  );
}

export function accountReactivatedTemplate(name: string, link: string) {
  return layout(
    'Your account is active again',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>Your VAAD media partner account has been reactivated. You can log in and manage your billboards again.</p>
     ${button(link, 'Log in')}`,
  );
}

export function customerVerifyEmailTemplate(name: string, link: string) {
  return layout(
    'Verify your email',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>Welcome to VAAD. Confirm your email to start booking billboards.</p>
     ${button(link, 'Verify email')}
     <p>This link works for 24 hours.</p>`,
  );
}
