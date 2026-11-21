import { env } from '../config/env.js';
import { EmailToken } from '../models/EmailToken.js';
import { newResetToken } from '../utils/passwordReset.js';
import { expiryFor, tooSoon, verifyEmail, inviteEmail } from '../utils/emailVerify.js';
import { sendMail } from '../utils/mailer.js';

// Replaces any earlier link for this person, emails a new one, and returns false if it was skipped (sent a moment ago).
export async function sendLink({ user, org, purpose, invitedBy }) {
  const last = await EmailToken.findOne({ user: user._id, purpose }).sort({ createdAt: -1 });
  if (tooSoon(last?.createdAt)) return false;
  await EmailToken.deleteMany({ user: user._id, purpose });
  const { token, hash } = newResetToken();
  await EmailToken.create({ user: user._id, purpose, tokenHash: hash, expiresAt: expiryFor(purpose) });
  const base = { name: user.name, orgName: org.name, workplaceId: org.slug };
  const mail = purpose === 'invite'
    ? inviteEmail({ ...base, link: `${env.webAppUrl}/accept-invite?token=${token}`, invitedBy: invitedBy || 'Your workplace admin' })
    : verifyEmail({ ...base, link: `${env.webAppUrl}/verify-email?token=${token}` });
  try {
    await sendMail(env.mail, { to: user.email, ...mail });
  } catch (e) {
    await EmailToken.deleteMany({ user: user._id, purpose });
    throw e;
  }
  return true;
}
