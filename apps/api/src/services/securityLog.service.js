import { SecurityEvent } from '../models/SecurityEvent.js';
import { buildEvent } from '../utils/securityEvents.js';

// Writes one event. It never throws and never makes the caller wait, so a logging problem cannot break sign-in or billing.
export function recordEvent(req, fields) {
  try {
    const doc = buildEvent({ ip: req?.ip, ...fields });
    if (doc) SecurityEvent.create(doc).catch((e) => console.error('Security log write failed:', e.message));
  } catch (e) {
    console.error('Security log failed:', e.message);
  }
}
