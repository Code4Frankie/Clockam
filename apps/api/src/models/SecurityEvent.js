import mongoose from 'mongoose';
import { EVENT_DAYS, EVENT_TYPES } from '../utils/securityEvents.js';

// What happened, when, from where, and who did it. Never passwords, tokens, or attendance records. Deleted after 180 days.
const schema = new mongoose.Schema(
  {
    type: { type: String, enum: EVENT_TYPES, required: true, index: true },
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', index: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    target: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // the person the action was done to, if any
    detail: { type: String, default: '' },
    ok: { type: Boolean, default: true },
    ip: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now, index: { expireAfterSeconds: EVENT_DAYS * 24 * 3600 } },
  },
  { versionKey: false }
);

export const SecurityEvent = mongoose.model('SecurityEvent', schema);
