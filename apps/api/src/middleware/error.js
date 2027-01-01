import { HttpError } from '../utils/http.js';
import { currentRequestId, log } from '../utils/logger.js';

export function notFound(_req, res) {
  res.status(404).json({ message: 'Route not found' });
}

export function errorHandler(err, _req, res, _next) {
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {}).find((k) => k !== 'organization');
    const name = { email: 'email address', staffId: 'staff ID', code: 'code' }[field] || 'value';
    return res.status(409).json({ message: `That ${name} is already used by someone else.` });
  }
  // An ID that is not even the right shape gets the same kind of answer as one that does not exist.
  if (err.name === 'CastError' && err.kind === 'ObjectId') return res.status(404).json({ message: 'Not found' });
  const status = err.status || 500;
  // An HttpError is raised on purpose with a message written for people. Anything else is a fault: log it and say little.
  const unexpected = status >= 500 && !(err instanceof HttpError);
  if (unexpected) log.error('request failed', { err });
  res.status(status).json({
    message: unexpected ? 'Something went wrong' : err.message,
    details: err.details,
    ...(status >= 500 && { requestId: currentRequestId() }), // people can quote this when they report a problem
  });
}
