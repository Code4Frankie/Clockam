// Signs a clock-in with this phone's own key. Kept free of React Native so it can be tested with node:test.
import nacl from 'tweetnacl';

export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export const fromHex = (hex) => Uint8Array.from(hex.match(/../g) || [], (h) => parseInt(h, 16));

// The exact text the phone signs. Keep it the same as apps/api/src/utils/phoneProof.js.
export const proofMessage = ({ action, challenge, location }) =>
  JSON.stringify(['clockam-phone-v1', action, challenge, location ? [location.lat, location.lng] : null]);

export const publicKeyFor = (seedHex) => toHex(nacl.sign.keyPair.fromSeed(fromHex(seedHex)).publicKey);

export function signProof({ seedHex, action, challenge, location }) {
  const { secretKey } = nacl.sign.keyPair.fromSeed(fromHex(seedHex));
  // Every character in the message is plain ASCII, so one character is one byte.
  const bytes = Uint8Array.from(proofMessage({ action, challenge, location }), (ch) => ch.charCodeAt(0));
  return toHex(nacl.sign.detached(bytes, secretKey));
}
