import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { HttpError } from '../utils/http.js';
import { CHALLENGE_SECONDS, proofMessage, signatureOk } from '../utils/phoneProof.js';

export const UNVERIFIED_FLAG = 'unverified-phone';

// Saves the phone's public key. Only one phone per person: a second one needs an admin to reset fingerprints first.
export async function setUpPhone(userId, publicKey) {
  const done = await User.findOneAndUpdate(
    { _id: userId, 'phoneApp.addedAt': { $exists: false } },
    { $set: { phoneApp: { publicKey, addedAt: new Date() } } },
    { returnDocument: 'after' }
  );
  if (!done) throw new HttpError(409, 'A phone is already set up for you. Ask your admin to press Reset prints, then set up this one.');
}

export async function newChallenge(user, action) {
  if (!user.phoneApp?.addedAt) return { ready: false };
  const challenge = crypto.randomBytes(32).toString('base64url');
  await User.updateOne(
    { _id: user._id, 'phoneApp.addedAt': { $exists: true } },
    { $set: { 'phoneApp.challenge': challenge, 'phoneApp.challengeAction': action, 'phoneApp.challengeExpires': new Date(Date.now() + CHALLENGE_SECONDS * 1000) } }
  );
  return { ready: true, challenge, expiresInSeconds: CHALLENGE_SECONDS };
}

// Checks that the phone's own locked key signed this exact action. Returns flags to keep on the attendance record.
export async function requirePhoneProof({ user, action, proof, location }) {
  if (!proof) {
    // Temporary, for the change-over only: people who have not set up the new app yet may still clock in, marked for review.
    if (env.allowUnverifiedMobileClock && !user.phoneApp?.addedAt) return [UNVERIFIED_FLAG];
    throw new HttpError(403, 'Update the ClockAm app to clock in from your phone. You can also use the kiosk.');
  }
  // The challenge is removed as it is read, so it can only be used once.
  const row = await User.findOneAndUpdate(
    { _id: user._id, 'phoneApp.challenge': proof.challenge, 'phoneApp.challengeAction': action, 'phoneApp.challengeExpires': { $gt: new Date() } },
    { $unset: { 'phoneApp.challenge': 1, 'phoneApp.challengeAction': 1, 'phoneApp.challengeExpires': 1 } },
    { returnDocument: 'after' }
  ).select('+phoneApp.publicKey');
  if (!row) throw new HttpError(400, 'That took too long. Try again.');
  if (!signatureOk({ publicKey: row.phoneApp.publicKey, signature: proof.signature, message: proofMessage({ action, challenge: proof.challenge, location }) })) {
    throw new HttpError(403, 'This is not the phone that was set up for you. Ask your admin to press Reset prints, then set up this one.');
  }
  return [];
}
