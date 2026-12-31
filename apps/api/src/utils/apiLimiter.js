import jwt from 'jsonwebtoken';

// These school routes have their own limits. A whole class shares one campus Wi-Fi address, so the general limit must not count them.
const OWN_LIMIT = /^\/school\/(attend|enrol|public)\//;
export const hasOwnLimit = (req) => OWN_LIMIT.test(req.path);

// Signed-in people are counted one by one, so colleagues on the same Wi-Fi do not use up each other's allowance.
// Only a token this server signed counts. Anything else falls back to the address.
export function callerKey(req, secret) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    try {
      return `user:${jwt.verify(header.slice(7), secret).sub}`;
    } catch { /* not a valid sign-in: use the address */ }
  }
  return `ip:${req.ip}`;
}
