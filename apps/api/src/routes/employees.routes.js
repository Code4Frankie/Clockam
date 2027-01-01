import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import crypto from 'node:crypto';
import { User } from '../models/User.js';
import { clearedAttempts } from '../services/loginGuard.service.js';
import { clearFingerprints } from '../services/employees.service.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { billingGate } from '../middleware/billing.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { whyCannotEdit } from '../utils/permissions.js';
import { env } from '../config/env.js';
import { Organization } from '../models/Organization.js';
import { mailConfigured } from '../utils/mailer.js';
import { recordEvent } from '../services/securityLog.service.js';
import { sendLink } from '../services/emailToken.service.js';
import { log } from '../utils/logger.js';

const router = Router();
router.use(requireAuth, requireRole('owner', 'admin', 'manager'), billingGate);

const createSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  staffId: z.string().min(1),
  phone: z.string().optional(),
  department: z.string().optional(),
  role: z.enum(['admin', 'manager', 'employee']).default('employee'),
  password: z.string().min(8).optional(), // leave out to email them an invite so they choose their own
});

const updateSchema = createSchema.partial().omit({ password: true }).extend({
  active: z.boolean().optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const employees = await User.find({ organization: req.user.organization, role: { $ne: 'student' } })
      .select('-webauthnCredentials.publicKey')
      .sort({ name: 1 });
    res.json(employees);
  })
);

router.post(
  '/',
  requireRole('owner', 'admin'),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const { password, role, ...rest } = req.body;
    if (role === 'admin' && req.user.role !== 'owner') throw new HttpError(403, 'Only the owner can create admins');
    const invite = !password;
    if (invite && !mailConfigured(env.mail)) throw new HttpError(400, 'Email is not set up yet, so set a temporary password for this person instead.');
    // An invited person gets an unusable password until they open the link and choose their own.
    const user = await User.create({
      ...rest,
      role,
      organization: req.user.organization,
      emailUnverified: invite,
      passwordHash: await bcrypt.hash(password ?? crypto.randomBytes(32).toString('hex'), 12),
    });
    recordEvent(req, { type: 'employee_added', org: req.user.organization, actor: req.user._id, detail: `${user.staffId} as ${role}${invite ? ', invited' : ''}` });
    let invited = false;
    if (invite) {
      try {
        invited = await sendLink({ user, org: await Organization.findById(req.user.organization), purpose: 'invite', invitedBy: req.user.name });
      } catch (e) {
        log.error('invite email failed', { err: e });
      }
    }
    res.status(201).json({ id: user._id, name: user.name, staffId: user.staffId, invited, inviteFailed: invite && !invited });
  })
);

router.patch(
  '/:id',
  requireRole('owner', 'admin'),
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const target = await User.findOne({ _id: req.params.id, organization: req.user.organization });
    if (!target) throw new HttpError(404, 'Employee not found');
    const reason = whyCannotEdit(req.user.role, target, req.body);
    if (reason) throw new HttpError(403, reason);
    const before = { role: target.role, active: target.active };
    target.set(req.body);
    const changed = target.modifiedPaths().filter((p) => p !== 'role' && p !== 'active');
    await target.save();
    const log = (type, detail) => recordEvent(req, { type, org: req.user.organization, actor: req.user._id, target: target._id, detail });
    if (target.role !== before.role) log('role_changed', `${before.role} to ${target.role}`);
    if (target.active !== before.active) log(target.active ? 'employee_enabled' : 'employee_disabled');
    if (changed.length) log('employee_updated', changed.join(', ')); // names of the fields, never their values
    res.json(target);
  })
);

// Sends the invite again to someone who has not accepted it yet.
router.post(
  '/:id/resend-invite',
  requireRole('owner', 'admin'),
  asyncHandler(async (req, res) => {
    if (!mailConfigured(env.mail)) throw new HttpError(503, 'Email is not set up yet.');
    const target = await User.findOne({ _id: req.params.id, organization: req.user.organization, emailUnverified: true });
    if (!target) throw new HttpError(404, 'This person has already accepted, or was not found');
    const reason = whyCannotEdit(req.user.role, target);
    if (reason) throw new HttpError(403, reason);
    const sent = await sendLink({ user: target, org: await Organization.findById(req.user.organization), purpose: 'invite', invitedBy: req.user.name }).catch(() => null);
    if (sent) recordEvent(req, { type: 'invite_sent', org: req.user.organization, actor: req.user._id, detail: `to ${target.staffId}` });
    if (sent === null) throw new HttpError(502, 'We could not send the email. Check the address and try again.');
    res.json({ message: sent ? `Invitation sent to ${target.email}.` : 'An invitation was sent a moment ago. Wait a minute and try again.' });
  })
);

// Sets a new temporary password (for when someone forgot theirs and email reset is not set up). Signs them out everywhere.
router.post(
  '/:id/reset-password',
  requireRole('owner', 'admin'),
  validate(z.object({ password: z.string().min(8).max(200) }).strict()),
  asyncHandler(async (req, res) => {
    const target = await User.findOne({ _id: req.params.id, organization: req.user.organization });
    if (!target) throw new HttpError(404, 'Employee not found');
    const reason = whyCannotEdit(req.user.role, target);
    if (reason) throw new HttpError(403, reason);
    await User.updateOne({ _id: target._id }, { passwordHash: await bcrypt.hash(req.body.password, 12), passwordChangedAt: new Date(), ...clearedAttempts });
    recordEvent(req, { type: 'password_set_by_admin', org: req.user.organization, actor: req.user._id, detail: `for ${target.staffId}` });
    res.json({ message: `New password set for ${target.name}. Share it with them privately.` });
  })
);

// Removes all enrolled fingerprints (e.g. when a phone is lost or re-enrolment is needed).
router.delete(
  '/:id/fingerprints',
  requireRole('owner', 'admin'),
  asyncHandler(async (req, res) => {
    const target = await User.findOne({ _id: req.params.id, organization: req.user.organization });
    if (!target) throw new HttpError(404, 'Employee not found');
    // People may always reset their own. For anyone else, the owner and admins are protected as in every other change here.
    const reason = String(target._id) === String(req.user._id) ? null : whyCannotEdit(req.user.role, target);
    if (reason) throw new HttpError(403, reason);
    await clearFingerprints({ orgId: req.user.organization, userId: target._id });
    recordEvent(req, { type: 'fingerprints_cleared', org: req.user.organization, actor: req.user._id, target: target._id });
    res.json({ message: 'Fingerprints cleared' });
  })
);

export default router;
