import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { User } from '../models/User.js';
import { LOGIN_WINDOW_MINUTES, MAX_LOGIN_ATTEMPTS } from '../utils/loginLimits.js';

// Compared when there is no real password to check, so an unknown email takes as long to refuse as a known one.
const DUMMY_HASH = bcrypt.hash(crypto.randomBytes(24).toString('hex'), 12);

// Counts the try before checking the password, in one database step, so many tries sent at once cannot slip past the limit.
async function countAttempt(userId) {
  const now = new Date();
  const open = { $gt: ['$loginWindowEnds', now] };
  const user = await User.findOneAndUpdate(
    { _id: userId },
    [{
      $set: {
        loginAttempts: { $cond: [open, { $add: [{ $ifNull: ['$loginAttempts', 0] }, 1] }, 1] },
        loginWindowEnds: { $cond: [open, '$loginWindowEnds', new Date(now.getTime() + LOGIN_WINDOW_MINUTES * 60 * 1000)] },
      },
    }],
    { returnDocument: 'after', updatePipeline: true, timestamps: false }
  ).select('+loginAttempts');
  return user?.loginAttempts ?? MAX_LOGIN_ATTEMPTS + 1;
}

export const clearedAttempts = { $unset: { loginAttempts: 1, loginWindowEnds: 1 } };
export const clearAttempts = (userId) => User.updateOne({ _id: userId }, clearedAttempts, { timestamps: false });

// Returns { ok, justPaused }. `user` must carry passwordHash, or be null for an account that may not sign in.
export async function checkPassword(user, password) {
  if (!user) {
    await bcrypt.compare(password, await DUMMY_HASH);
    return { ok: false, justPaused: false };
  }
  const attempts = await countAttempt(user._id);
  const right = await bcrypt.compare(password, user.passwordHash);
  if (right && attempts <= MAX_LOGIN_ATTEMPTS) {
    await clearAttempts(user._id);
    return { ok: true, justPaused: false };
  }
  return { ok: false, justPaused: attempts === MAX_LOGIN_ATTEMPTS };
}
