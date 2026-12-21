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

/** Review board: the admin's decision on a board the partner submitted. */
export function boardReviewTemplate({
  name,
  board,
  decision,
  note,
  link,
}: {
  name: string;
  board: string;
  decision: 'approved' | 'changes' | 'cancelled';
  note?: string;
  link: string;
}) {
  const copy = {
    approved: {
      title: 'Your billboard is approved',
      text: 'has been approved and is now listed for brands to book.',
      action: 'View billboards',
    },
    changes: {
      title: 'Your billboard needs changes',
      text: 'needs a few changes before we can list it. Edit the board and save it to send it for review again.',
      action: 'Update billboard',
    },
    cancelled: {
      title: 'Your billboard request was cancelled',
      text: 'was not approved, so it will not be listed.',
      action: 'Go to dashboard',
    },
  }[decision];

  return layout(
    copy.title,
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>Your billboard <strong>${escapeHtml(board)}</strong> ${copy.text}</p>
     ${note ? `<p style="background:#fff5e6;padding:12px;border-radius:6px;white-space:pre-line">${escapeHtml(note)}</p>` : ''}
     ${button(link, copy.action)}`,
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

export function customerDeactivatedTemplate(name: string, reason: string) {
  return layout(
    'Your account is deactivated',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>Your VAAD account has been deactivated, so you cannot log in for now.</p>
     <p style="background:#fff5e6;padding:12px;border-radius:6px;white-space:pre-line">${escapeHtml(reason)}</p>
     <p>Your bookings and payment history are kept. Reply to this email or contact VAAD support if you think this is a mistake.</p>`,
  );
}

export function customerReactivatedTemplate(name: string, link: string) {
  return layout(
    'Your account is active again',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>Your VAAD account has been activated again. You can log in and book billboards.</p>
     ${button(link, 'Log in')}`,
  );
}

export function boardAvailableTemplate(
  name: string,
  board: { name: string; location: string },
  link: string,
) {
  return layout(
    'A board you are watching is available',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>Good news: a billboard on your watch list is now available to book.</p>
     <p style="background:#eef7fb;padding:12px;border-radius:6px"><strong>${escapeHtml(board.name)}</strong><br />${escapeHtml(board.location)}</p>
     <p>Book it before someone else does.</p>
     ${button(link, 'View board')}`,
  );
}

export function watchNudgeTemplate(
  name: string,
  boards: { name: string; location: string; available: boolean }[],
  link: string,
) {
  const rows = boards
    .map(
      (board) =>
        `<li style="margin:6px 0"><strong>${escapeHtml(board.name)}</strong>, ${escapeHtml(board.location)}${board.available ? ' <span style="color:#0a7a3d">(available now)</span>' : ''}</li>`,
    )
    .join('');
  return layout(
    'Still interested in these billboards?',
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     <p>You are watching these billboards on VAAD:</p>
     <ul style="padding-left:18px">${rows}</ul>
     <p>Our team is happy to help you plan your campaign.</p>
     ${button(link, 'View your boards')}`,
  );
}

/**
 * Manage > Nudge Customer. The admin's message is optional (required for a
 * custom nudge) and shown as typed, escaped.
 */
export function customerNudgeTemplate({
  name,
  title,
  intro,
  message,
  items = [],
  link,
  label,
  footnote,
}: {
  name: string;
  title: string;
  intro?: string;
  message?: string | null;
  items?: string[];
  link: string;
  label: string;
  footnote?: string;
}) {
  const note = message?.trim()
    ? `<p style="white-space:pre-line;border-left:3px solid #0073a8;padding-left:12px">${escapeHtml(message.trim())}</p>`
    : '';
  const list = items.length
    ? `<ul style="padding-left:18px">${items.map((item) => `<li style="margin:6px 0">${escapeHtml(item)}</li>`).join('')}</ul>`
    : '';
  return layout(
    title,
    `<p>Hi ${escapeHtml(name || 'there')},</p>
     ${intro ? `<p>${escapeHtml(intro)}</p>` : ''}
     ${list}
     ${note}
     ${button(link, label)}
     ${footnote ? `<p>${escapeHtml(footnote)}</p>` : ''}`,
  );
}
