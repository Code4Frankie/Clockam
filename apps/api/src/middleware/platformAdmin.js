import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';
import { recordEvent } from '../services/securityLog.service.js';

// Frankiecode staff. Identified by user id (PLATFORM_ADMIN_USER_IDS), not email, because sign-up emails are unverified.
export const isPlatformAdmin = (user) => env.platformAdminIds.includes(String(user._id));

export const requirePlatformAdmin = (req, _res, next) => {
  if (isPlatformAdmin(req.user)) return next();
  recordEvent(req, { type: 'access_denied', org: req.user.organization, actor: req.user._id, ok: false, detail: `${req.user.role} tried ${req.method} ${req.baseUrl}${req.path}` });
  return next(new HttpError(403, 'Not available for your account'));
};
