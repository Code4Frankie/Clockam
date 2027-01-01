import { randomUUID } from 'node:crypto';
import { log, withRequestId } from '../utils/logger.js';

const parts = (path) => path.split('/').filter(Boolean);

// The route as it is written in the code, such as /api/employees/:id. The real address can hold IDs or search words, so it is never logged.
export function routeName(req) {
  if (typeof req.route?.path !== 'string') return '(no route)';
  const own = parts(req.route.path);
  const all = parts(req.originalUrl.split('?')[0]);
  return `/${[...all.slice(0, all.length - own.length), ...own].join('/')}`;
}

// Gives every request an ID that is in each log line it causes and in the X-Request-Id reply header.
export function requestLog(req, res, next) {
  const requestId = randomUUID();
  const start = process.hrtime.bigint();
  res.setHeader('X-Request-Id', requestId);
  res.on('finish', () => {
    if (req.originalUrl === '/health' && res.statusCode < 400) return; // the host checks this every few seconds
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    log[level]('request', { method: req.method, route: routeName(req), status: res.statusCode, ms: Math.round(Number(process.hrtime.bigint() - start) / 1e6) });
  });
  withRequestId(requestId, next);
}
