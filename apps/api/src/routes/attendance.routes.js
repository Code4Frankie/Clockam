import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { User } from '../models/User.js';
import { checkPassword } from '../services/loginGuard.service.js';
import { newChallenge, requirePhoneProof, setUpPhone } from '../services/phoneProof.service.js';
import { recordEvent } from '../services/securityLog.service.js';
import { Attendance } from '../models/Attendance.js';
import { Organization } from '../models/Organization.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { clockUser } from '../services/clock.service.js';
import { getAttendanceRange, getTodayOverview, applyManualCorrection, listMissingClockouts, fixMissingClockout, editAttendance, getDay } from '../services/attendance.service.js';
import { toggleBreak } from '../services/break.service.js';
import { billingGate } from '../middleware/billing.js';
import { autoClockOutSweep } from '../middleware/autoClockOut.js';
import { editDaySchema } from '../utils/attendanceEdit.js';
import { asyncHandler, HttpError } from '../utils/http.js';

const router = Router();
router.use(requireAuth, autoClockOutSweep);

const phoneLimiter = rateLimit({ windowMs: 60 * 1000, limit: 20, keyGenerator: (req) => String(req.user._id), standardHeaders: true, legacyHeaders: false });
const locationSchema = z.object({ lat: z.number(), lng: z.number() }).optional();
const proofSchema = z.object({ challenge: z.string().min(20).max(100), signature: z.string().regex(/^[a-f\d]{128}$/) }).strict().optional();
const phoneClockSchema = z.object({ location: locationSchema, proof: proofSchema });

// Sets up this person's phone in the mobile app. The password is asked again, so a borrowed sign-in is not enough.
router.post(
  '/phone/setup',
  phoneLimiter,
  validate(z.object({ password: z.string().min(1).max(200), publicKey: z.string().regex(/^[a-f\d]{64}$/) }).strict()),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash');
    const { ok, justPaused } = await checkPassword(user, req.body.password);
    if (justPaused) recordEvent(req, { type: 'login_paused', org: user.organization, actor: user._id, ok: false });
    if (!ok) throw new HttpError(403, 'That password is not right, or there were too many tries. Wait 15 minutes if it keeps failing.');
    await setUpPhone(user._id, req.body.publicKey);
    recordEvent(req, { type: 'phone_app_added', org: user.organization, actor: user._id });
    res.status(201).json({ message: 'Phone set up' });
  })
);

// A one-time value for the phone to sign. ready is false until the phone has been set up.
router.post(
  '/phone/challenge',
  phoneLimiter,
  validate(z.object({ action: z.enum(['clock', 'break']) }).strict()),
  asyncHandler(async (req, res) => res.json(await newChallenge(req.user, req.body.action)))
);

// Mobile app clock-in and clock-out. The phone signs the challenge with a key that its fingerprint or face check unlocks.
router.post(
  '/clock',
  validate(phoneClockSchema),
  asyncHandler(async (req, res) => {
    const { location, proof } = req.body;
    const flags = await requirePhoneProof({ user: req.user, action: 'clock', proof, location });
    const org = await Organization.findById(req.user.organization);
    res.json(await clockUser({ user: req.user, org, method: 'device-biometric', location, ip: req.ip, flags }));
  })
);

// Start or end a break from the mobile app, with the same proof.
router.post(
  '/break',
  validate(phoneClockSchema),
  asyncHandler(async (req, res) => {
    const { location, proof } = req.body;
    const flags = await requirePhoneProof({ user: req.user, action: 'break', proof, location });
    const org = await Organization.findById(req.user.organization);
    res.json(await toggleBreak({ user: req.user, org, method: 'device-biometric', location, ip: req.ip, flags }));
  })
);

router.get(
  '/me',
  asyncHandler(async (req, res) => {
    const records = await Attendance.find({ user: req.user._id }).sort({ date: -1 }).limit(60);
    res.json(records);
  })
);

router.get(
  '/',
  requireRole('owner', 'admin', 'manager'), billingGate,
  asyncHandler(async (req, res) => {
    const { from, to, userId } = req.query;
    res.json(await getAttendanceRange({ orgId: req.user.organization, from, to, userId }));
  })
);

// Dashboard numbers for today.
router.get(
  '/today',
  requireRole('owner', 'admin', 'manager'), billingGate,
  asyncHandler(async (req, res) => {
    const org = await Organization.findById(req.user.organization);
    res.json(await getTodayOverview(org));
  })
);

// Manual correction by an admin (e.g. forgot to clock out, scanner offline).
router.post(
  '/manual',
  requireRole('owner', 'admin'), billingGate,
  validate(
    z.object({
      userId: z.string(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      clockIn: z.coerce.date(),
      clockOut: z.coerce.date().optional(),
      status: z.enum(['present', 'late', 'leave', 'absent']).default('present'),
      note: z.string().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const record = await applyManualCorrection({ orgId: req.user.organization, ...req.body, by: req.user.name });
    res.status(201).json(record);
  })
);

// Clock-ins a manager may want to look at (close to the edge of the allowed distance).
router.get(
  '/flagged',
  requireRole('owner', 'admin', 'manager'), billingGate,
  asyncHandler(async (req, res) => {
    const { from, to } = req.query;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(to))) throw new HttpError(400, 'from and to (YYYY-MM-DD) are required');
    const rows = await Attendance.find({ organization: req.user.organization, date: { $gte: from, $lte: to }, 'flags.0': { $exists: true } })
      .populate('user', 'name staffId')
      .sort({ date: -1, clockIn: -1 })
      .limit(200);
    res.json(rows);
  })
);

// One person's day, for the Edit attendance screen.
router.get(
  '/day',
  requireRole('owner', 'admin'), billingGate,
  asyncHandler(async (req, res) => {
    const { userId, date } = req.query;
    if (!/^[a-f\d]{24}$/i.test(String(userId)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new HttpError(400, 'userId and date are required');
    const org = await Organization.findById(req.user.organization);
    res.json(await getDay({ org, userId, date }));
  })
);

// Admin changes or adds a day's clock-in and clock-out. Reason required; history is kept.
router.post(
  '/edit',
  requireRole('owner', 'admin'), billingGate,
  validate(editDaySchema),
  asyncHandler(async (req, res) => {
    const org = await Organization.findById(req.user.organization);
    res.json(await editAttendance({ org, actor: req.user, userId: req.body.userId, date: req.body.date, clockInTime: req.body.clockIn, clockOutTime: req.body.clockOut || undefined, reason: req.body.reason }));
  })
);

// Days where someone clocked in and never clocked out, with a suggested closing-time clock-out.
router.get(
  '/missing-clockouts',
  requireRole('owner', 'admin'), billingGate,
  asyncHandler(async (req, res) => {
    const org = await Organization.findById(req.user.organization);
    res.json({ timezone: org.timezone, rows: await listMissingClockouts(org) });
  })
);

// Sets the clock-out for one of those days. `time` is local workplace time, like 17:00.
router.post(
  '/fix-clockout',
  requireRole('owner', 'admin'), billingGate,
  validate(
    z
      .object({
        userId: z.string().regex(/^[a-f\d]{24}$/i),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time like 17:00'),
      })
      .strict()
  ),
  asyncHandler(async (req, res) => {
    const org = await Organization.findById(req.user.organization);
    res.json(await fixMissingClockout({ org, userId: req.body.userId, date: req.body.date, time: req.body.time, by: req.user.name }));
  })
);

export default router;
