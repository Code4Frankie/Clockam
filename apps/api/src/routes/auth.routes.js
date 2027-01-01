import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Organization } from '../models/Organization.js';
import { User } from '../models/User.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { env } from '../config/env.js';
import { PasswordReset } from '../models/PasswordReset.js';
import { hashToken, newResetToken, resetEmail, workplaceIdEmail, resetExpiry, RESET_MINUTES } from '../utils/passwordReset.js';
import { mailConfigured, sendMail } from '../utils/mailer.js';
import { isPlatformAdmin } from '../middleware/platformAdmin.js';
import { recordEvent } from '../services/securityLog.service.js';
import { EmailToken } from '../models/EmailToken.js';
import { checkPassword, clearAttempts } from '../services/loginGuard.service.js';
import { LOGIN_FAILED } from '../utils/loginLimits.js';
import { sendLink } from '../services/emailToken.service.js';
import { orgIsSuspended, SUSPENDED_MESSAGE } from '../utils/suspension.js';
import { log } from '../utils/logger.js';

const router = Router();

const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

const inBackground = (label, fn) => { fn().catch((e) => log.error(`${label} failed`, { err: e })); };

const publicUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  staffId: u.staffId,
  role: u.role,
  organization: u.organization,
  hasFingerprint: (u.webauthnCredentials?.length || 0) > 0,
  isPlatformAdmin: isPlatformAdmin(u),
});

const registerOrgSchema = z.object({
  organizationName: z.string().min(2),
  timezone: z.string().default('Africa/Lagos'),
  type: z.enum(['workplace', 'school', 'government']).default('workplace'),
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
});

// Password guessing is slowed per address. Only failed sign-ins count, so a busy office signing in together is not blocked.
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false });
const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

// Creates a new workplace and its owner account.
router.post(
  '/register-org',
  registerLimiter,
  validate(registerOrgSchema),
  asyncHandler(async (req, res) => {
    const { organizationName, timezone, type, name, email, password } = req.body;
    let slug = slugify(organizationName);
    if (await Organization.exists({ slug })) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;

    // With email set up, the owner must confirm the address before the workplace can be used. Without it, sign-up works as before.
    const mustVerify = mailConfigured(env.mail);
    const org = await Organization.create({ name: organizationName, slug, timezone, type });
    const user = await User.create({
      organization: org._id,
      name,
      email,
      staffId: 'OWNER-001',
      role: 'owner',
      emailUnverified: mustVerify,
      passwordHash: await bcrypt.hash(password, 12),
    });
    recordEvent(req, { type: 'org_registered', org: org._id, actor: user._id, detail: `${org.slug} (${type || 'workplace'})` });
    if (mustVerify) {
      try {
        await sendLink({ user, org, purpose: 'verify' });
      } catch (e) {
        log.error('verification email failed', { err: e });
        await User.deleteOne({ _id: user._id });
        await Organization.deleteOne({ _id: org._id });
        throw new HttpError(502, 'We could not send the confirmation email. Check the address and try again.');
      }
      return res.status(201).json({ verifyEmail: true, email: user.email, workplaceId: org.slug });
    }
    res.status(201).json({ token: signToken(user), user: publicUser(user), organization: org });
  })
);

const loginSchema = z.object({
  orgSlug: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(1),
});

router.post(
  '/login',
  loginLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { orgSlug, email, password } = req.body;
    const org = await Organization.findOne({ slug: orgSlug.toLowerCase() });
    const found = org && (await User.findOne({ organization: org._id, email }).select('+passwordHash'));
    const user = found && found.active && found.role !== 'student' ? found : null;
    const { ok, justPaused } = await checkPassword(user, password);
    if (justPaused) recordEvent(req, { type: 'login_paused', org: org._id, actor: user._id, ok: false });
    if (!ok) {
      recordEvent(req, { type: 'login_failed', org: org?._id, actor: found?._id, ok: false, detail: `${orgSlug.toLowerCase()} / ${email}` });
      throw new HttpError(401, LOGIN_FAILED);
    }
    // Checked after the password, so a stranger cannot use this message to find out which emails are real.
    if (orgIsSuspended(org) && !isPlatformAdmin(user)) {
      recordEvent(req, { type: 'login_blocked', org: org._id, actor: user._id, ok: false, detail: 'workplace suspended' });
      throw new HttpError(403, SUSPENDED_MESSAGE);
    }
    // Checked after the password, so this message is only ever shown to someone who knows it.
    if (user.emailUnverified) recordEvent(req, { type: 'login_blocked', org: org._id, actor: user._id, ok: false, detail: 'email not confirmed' });
    if (user.emailUnverified) throw new HttpError(403, 'Your email is not confirmed yet. Open the link we emailed you, or ask for a new one.', { code: 'EMAIL_UNVERIFIED' });
    recordEvent(req, { type: 'login_ok', org: org._id, actor: user._id, detail: user.role });
    res.json({ token: signToken(user), user: publicUser(user), organization: org });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const organization = await Organization.findById(req.user.organization);
    res.json({ user: publicUser(req.user), organization });
  })
);

const resetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });

// Step 1: ask for a reset link. The answer never says whether the workplace or email exists.
router.post(
  '/forgot-password',
  resetLimiter,
  validate(z.object({ orgSlug: z.string().min(1), email: z.string().email() })),
  asyncHandler(async (req, res) => {
    if (!mailConfigured(env.mail)) {
      throw new HttpError(503, 'Password reset by email is not set up yet. Ask your workplace admin to set a new password for you.');
    }
    // Sent in the background, so the time this takes does not show whether the account exists.
    inBackground('Password reset request', async () => {
      const org = await Organization.findOne({ slug: req.body.orgSlug.toLowerCase() });
      const user = org && (await User.findOne({ organization: org._id, email: req.body.email.toLowerCase(), active: true }));
      if (user) {
        await PasswordReset.deleteMany({ user: user._id });
        const { token, hash } = newResetToken();
        await PasswordReset.create({ user: user._id, tokenHash: hash, expiresAt: resetExpiry() });
        const link = `${env.webAppUrl}/reset-password?token=${token}`;
        try {
          await sendMail(env.mail, { to: user.email, ...resetEmail({ name: user.name, link, minutes: RESET_MINUTES }) });
        } catch (e) {
          log.error('password reset email failed', { err: e });
        }
      }
    });
    res.json({ message: 'If that workplace and email exist, we have sent a reset link. It expires in 30 minutes.' });
  })
);

// Forgot the Workplace ID: we email it to the address. The answer is the same whether or not the address is known.
router.post(
  '/forgot-workplace',
  resetLimiter,
  validate(z.object({ email: z.string().email() })),
  asyncHandler(async (req, res) => {
    if (!mailConfigured(env.mail)) {
      throw new HttpError(503, 'Email is not set up yet. Ask your workplace owner or admin: the Workplace ID is at the bottom of their menu.');
    }
    // Sent in the background, so the time this takes does not show whether the account exists.
    inBackground('Workplace ID request', async () => {
      const users = await User.find({ email: req.body.email.toLowerCase(), active: true, role: { $ne: 'student' } }).populate('organization', 'name slug').limit(10);
      const workplaces = users.map((u) => u.organization).filter(Boolean).map((o) => ({ name: o.name, slug: o.slug }));
      if (workplaces.length) {
        try {
          await sendMail(env.mail, { to: req.body.email.toLowerCase(), ...workplaceIdEmail({ name: users[0].name, workplaces }) });
        } catch (e) {
          log.error('workplace ID email failed', { err: e });
        }
      }
    });
    res.json({ message: 'If that email is registered, we have sent the Workplace ID to it.' });
  })
);

// Confirms an email address from the link. The same answer is given for a wrong, used or expired link.
router.post(
  '/verify-email',
  resetLimiter,
  validate(z.object({ token: z.string().min(20).max(200) })),
  asyncHandler(async (req, res) => {
    const row = await EmailToken.findOne({ tokenHash: hashToken(req.body.token), purpose: 'verify', expiresAt: { $gt: new Date() } });
    const user = row && (await User.findById(row.user));
    if (!user) throw new HttpError(400, 'This link is not valid or has expired. Ask for a new one.');
    user.emailUnverified = false;
    await user.save();
    await EmailToken.deleteMany({ user: user._id });
    recordEvent(req, { type: 'email_verified', org: user.organization, actor: user._id });
    const org = await Organization.findById(user.organization);
    res.json({ message: 'Email confirmed. You can sign in now.', workplaceId: org?.slug });
  })
);

// Sends a fresh confirm link. The answer never says whether the workplace or email exists.
router.post(
  '/resend-verification',
  resetLimiter,
  validate(z.object({ orgSlug: z.string().min(1), email: z.string().email() })),
  asyncHandler(async (req, res) => {
    if (!mailConfigured(env.mail)) throw new HttpError(503, 'Email is not set up yet.');
    // Sent in the background, so the time this takes does not show whether the account exists.
    inBackground('Resend request', async () => {
      const org = await Organization.findOne({ slug: req.body.orgSlug.toLowerCase() });
      const user = org && (await User.findOne({ organization: org._id, email: req.body.email.toLowerCase(), active: true, emailUnverified: true }));
      if (user) {
        try {
          // A person who was invited gets the invite again; an owner gets the confirm link.
          const invited = user.role !== 'owner';
          await sendLink({ user, org, purpose: invited ? 'invite' : 'verify' });
        } catch (e) {
          log.error('verification email failed', { err: e });
        }
      }
    });
    res.json({ message: 'If that email is waiting to be confirmed, we have sent a new link.' });
  })
);

// Staff added by an admin choose their own password from the emailed invite. Opening it also confirms their email.
router.post(
  '/accept-invite',
  resetLimiter,
  validate(z.object({ token: z.string().min(20).max(200), password: z.string().min(8).max(200) })),
  asyncHandler(async (req, res) => {
    const row = await EmailToken.findOne({ tokenHash: hashToken(req.body.token), purpose: 'invite', expiresAt: { $gt: new Date() } });
    const user = row && (await User.findById(row.user).select('+passwordHash'));
    if (!user || !user.active) throw new HttpError(400, 'This invitation is not valid or has expired. Ask your admin to send it again.');
    user.passwordHash = await bcrypt.hash(req.body.password, 12);
    user.passwordChangedAt = new Date();
    user.emailUnverified = false;
    await user.save();
    await EmailToken.deleteMany({ user: user._id });
    await clearAttempts(user._id);
    recordEvent(req, { type: 'invite_accepted', org: user.organization, actor: user._id });
    const org = await Organization.findById(user.organization);
    res.json({ message: 'Your password is set. You can sign in now.', workplaceId: org?.slug });
  })
);

// Step 2: choose a new password with the emailed token. Signs out every other session.
router.post(
  '/reset-password',
  resetLimiter,
  validate(z.object({ token: z.string().min(20).max(200), password: z.string().min(8).max(200) })),
  asyncHandler(async (req, res) => {
    const reset = await PasswordReset.findOne({ tokenHash: hashToken(req.body.token), expiresAt: { $gt: new Date() } });
    const user = reset && (await User.findById(reset.user).select('+passwordHash'));
    if (!user || !user.active) throw new HttpError(400, 'This reset link is not valid or has expired. Ask for a new one.');
    user.passwordHash = await bcrypt.hash(req.body.password, 12);
    user.passwordChangedAt = new Date();
    user.emailUnverified = false; // the reset link went to this inbox
    await user.save();
    await clearAttempts(user._id);
    recordEvent(req, { type: 'password_reset', org: user.organization, actor: user._id });
    await PasswordReset.deleteMany({ user: user._id });
    res.json({ message: 'Password changed. You can sign in now.' });
  })
);

export default router;
