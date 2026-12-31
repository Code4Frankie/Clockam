import crypto from 'node:crypto';

export const CHALLENGE_SECONDS = 120;
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

// The exact text the phone signs. Keep it the same as apps/mobile/src/proof.js.
export const proofMessage = ({ action, challenge, location }) =>
  JSON.stringify(['clockam-phone-v1', action, challenge, location ? [location.lat, location.lng] : null]);

export function signatureOk({ publicKey, signature, message }) {
  try {
    const key = crypto.createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(publicKey, 'hex')]), format: 'der', type: 'spki' });
    return crypto.verify(null, Buffer.from(message), key, Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}
