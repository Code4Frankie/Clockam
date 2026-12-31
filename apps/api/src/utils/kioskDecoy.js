import crypto from 'node:crypto';

// For an unknown staff ID the kiosk gets a made-up passkey reference instead of "not found", so nobody can use the
// public kiosk page to find out who works somewhere. It stays the same for the same ID, as a real one would.
export function decoyCredentials(orgSlug, staffId, secret) {
  const h = crypto.createHmac('sha512', secret).update(JSON.stringify(['kiosk-decoy', orgSlug.toLowerCase(), staffId])).digest();
  const length = [16, 20, 32, 32][h[63] % 4];
  return [{ id: h.subarray(0, length).toString('base64url'), transports: h[62] % 2 ? ['internal'] : ['hybrid', 'internal'] }];
}
