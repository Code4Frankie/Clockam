import { AsyncLocalStorage } from 'node:async_hooks';

// One JSON object per line, so Render's log search can filter by field. Personal details are removed before anything is written.
const context = new AsyncLocalStorage();
export const withRequestId = (requestId, fn) => context.run({ requestId }, fn);
export const currentRequestId = () => context.getStore()?.requestId;

// Error messages from the database can repeat what someone typed, so quoted text, emails, long numbers and tokens are taken out.
export const redact = (text) =>
  String(text ?? '')
    .replace(/[^\s"'<>:,;(){}[\]]+@[^\s"'<>:,;(){}[\]]+/g, '[email]')
    .replace(/"[^"]*"|`[^`]*`|(?<!\w)'[^']*'(?!\w)/g, '[text]')
    .replace(/\beyJ[\w-]+(?:\.[\w-]+)*/g, '[token]')
    .replace(/\b(?:bearer\s+)?[A-Za-z0-9_-]{24,}(?:\.[A-Za-z0-9_-]+)*/gi, '[id]')
    .replace(/\+?\d[\d ()-]{5,}\d/g, '[number]')
    .slice(0, 500);

// Where it went wrong, without the first lines of the stack, which repeat the message.
const frames = (stack) => String(stack ?? '').split('\n').map((l) => l.trim()).filter((l) => /^at .+:\d+:\d+\)?$/.test(l)).slice(0, 8);

export function describeError(err) {
  if (!(err instanceof Error)) return { message: redact(err) };
  return {
    name: err.name,
    ...(err.code !== undefined && { code: redact(err.code) }),
    message: redact(err.message),
    at: frames(err.stack),
  };
}

let write = (line) => process.stdout.write(`${line}\n`);
// Tests read the log through this. Returns a function that puts things back.
export function captureLogs(fn) {
  const before = write;
  write = fn;
  return () => { write = before; };
}

function emit(level, msg, { err, ...fields } = {}) {
  const requestId = currentRequestId();
  write(JSON.stringify({ time: new Date().toISOString(), level, msg, ...(requestId && { requestId }), ...fields, ...(err !== undefined && { error: describeError(err) }) }));
}

// Extra fields must be counts, codes or fixed words. Never pass a name, email, phone number, ID or anything someone typed.
export const log = {
  info: (msg, fields) => emit('info', msg, fields),
  warn: (msg, fields) => emit('warn', msg, fields),
  error: (msg, fields) => emit('error', msg, fields),
};
