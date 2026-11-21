export const VERIFY_HOURS = 24;
export const INVITE_DAYS = 7;
export const RESEND_COOLDOWN_SECONDS = 60;

export const expiryFor = (purpose, now = new Date()) =>
  new Date(now.getTime() + (purpose === 'invite' ? INVITE_DAYS * 24 : VERIFY_HOURS) * 3600 * 1000);

// A new link is not sent if one was sent a moment ago, so the resend button cannot be used to flood an inbox.
export const tooSoon = (lastCreatedAt, now = new Date()) =>
  !!lastCreatedAt && now.getTime() - new Date(lastCreatedAt).getTime() < RESEND_COOLDOWN_SECONDS * 1000;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function verifyEmail({ name, link, orgName, workplaceId }) {
  const text = `Hello ${name},\n\nConfirm your email to finish creating ${orgName} on ClockAm. The link works once and expires in ${VERIFY_HOURS} hours:\n\n${link}\n\nYour Workplace ID is ${workplaceId}. You will type it on the sign-in page with your email and password.\n\nIf you did not create this account, ignore this email and nothing will be set up.\n\nClockAm by Frankiecode Solutions`;
  const html = `<p>Hello ${esc(name)},</p><p>Confirm your email to finish creating <strong>${esc(orgName)}</strong> on ClockAm. The link works once and expires in ${VERIFY_HOURS} hours:</p><p><a href="${esc(link)}">Confirm my email</a></p><p>Your Workplace ID is <strong>${esc(workplaceId)}</strong>. You will type it on the sign-in page with your email and password.</p><p>If you did not create this account, ignore this email and nothing will be set up.</p><p>ClockAm by Frankiecode Solutions</p>`;
  return { subject: `Confirm your email for ${orgName} on ClockAm`, text, html };
}

export function inviteEmail({ name, link, orgName, workplaceId, invitedBy }) {
  const text = `Hello ${name},\n\n${invitedBy} added you to ${orgName} on ClockAm. Use this link to choose your password and confirm your email. It works once and expires in ${INVITE_DAYS} days:\n\n${link}\n\nYour Workplace ID is ${workplaceId}. You will type it on the sign-in page with your email and password.\n\nIf you were not expecting this, ignore this email.\n\nClockAm by Frankiecode Solutions`;
  const html = `<p>Hello ${esc(name)},</p><p>${esc(invitedBy)} added you to <strong>${esc(orgName)}</strong> on ClockAm. Use this link to choose your password and confirm your email. It works once and expires in ${INVITE_DAYS} days:</p><p><a href="${esc(link)}">Set my password</a></p><p>Your Workplace ID is <strong>${esc(workplaceId)}</strong>. You will type it on the sign-in page with your email and password.</p><p>If you were not expecting this, ignore this email.</p><p>ClockAm by Frankiecode Solutions</p>`;
  return { subject: `You have been added to ${orgName} on ClockAm`, text, html };
}
