import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Device } from '../models/Device.js';
import { User } from '../models/User.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { billingGate } from '../middleware/billing.js';
import { validate } from '../middleware/validate.js';
import { recordEvent } from '../services/securityLog.service.js';
import { asyncHandler, HttpError } from '../utils/http.js';

const router = Router();
router.use(requireAuth, requireRole('owner', 'admin'), billingGate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await Device.find({ organization: req.user.organization }).sort({ createdAt: -1 }));
  })
);

// Registers a kiosk/scanner. The API key is shown ONCE; only its hash is stored.
router.post(
  '/',
  validate(
    z
      .object({ name: z.string().min(2), type: z.enum(['scanner', 'kiosk', 'zkteco']).default('scanner'), serialNumber: z.string().trim().regex(/^[A-Za-z0-9]{4,32}$/, 'Serial number: 4-32 letters and numbers').optional() })
      .refine((v) => v.type !== 'zkteco' || v.serialNumber, { message: 'Enter the unit serial number', path: ['serialNumber'] })
  ),
  asyncHandler(async (req, res) => {
    const apiKey = crypto.randomBytes(24).toString('base64url');
    const device = await Device.create({
      organization: req.user.organization,
      name: req.body.name,
      type: req.body.type,
      serialNumber: req.body.type === 'zkteco' ? req.body.serialNumber : undefined,
      apiKeyHash: await bcrypt.hash(apiKey, 10),
    });
    recordEvent(req, { type: 'device_added', org: req.user.organization, actor: req.user._id, detail: `${device.type} ${device._id}` });
    // ZKTeco units never use an API key (they are matched by serial number), so none is shown for them.
    res.status(201).json({ id: device._id, name: device.name, type: device.type, ...(device.type === 'zkteco' ? {} : { apiKey }) });
  })
);

router.patch(
  '/:id',
  validate(z.object({ active: z.boolean() })),
  asyncHandler(async (req, res) => {
    const device = await Device.findOneAndUpdate(
      { _id: req.params.id, organization: req.user.organization },
      { active: req.body.active },
      { returnDocument: 'after' }
    );
    if (!device) throw new HttpError(404, 'Device not found');
    recordEvent(req, { type: device.active ? 'device_enabled' : 'device_disabled', org: req.user.organization, actor: req.user._id, detail: `${device.type} ${device._id}` });
    res.json(device);
  })
);

// Links an employee to the ID that a hardware scanner assigned when they enrolled on it.
router.post(
  '/:id/link-employee',
  validate(z.object({ userId: z.string(), scannerUserId: z.string().min(1) })),
  asyncHandler(async (req, res) => {
    const device = await Device.findOne({ _id: req.params.id, organization: req.user.organization });
    if (!device) throw new HttpError(404, 'Device not found');
    const user = await User.findOne({ _id: req.body.userId, organization: req.user.organization });
    if (!user) throw new HttpError(404, 'Employee not found');

    user.scannerLinks = user.scannerLinks.filter((l) => String(l.device) !== String(device._id));
    user.scannerLinks.push({ device: device._id, scannerUserId: req.body.scannerUserId });
    await user.save();
    recordEvent(req, { type: 'scanner_linked', org: req.user.organization, actor: req.user._id, target: user._id, detail: `${device.type} ${device._id}` });
    res.json({ message: 'Employee linked to scanner ID' });
  })
);

export default router;
