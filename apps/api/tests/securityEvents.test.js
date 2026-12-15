import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEvent, cleanDetail, summarise, EVENT_TYPES, LABELS } from '../src/utils/securityEvents.js';

test('every event type has a readable label', () => {
  for (const t of EVENT_TYPES) assert.ok(LABELS[t], `${t} has no label`);
});

test('unknown types are dropped and text is cleaned and shortened', () => {
  assert.equal(buildEvent({ type: 'made_up' }), null);
  assert.equal(cleanDetail('a\nb\u0000c\t d'), 'a b c d');
  assert.equal(cleanDetail('x'.repeat(500)).length, 200);
  const e = buildEvent({ type: 'login_failed', detail: 'acme / a@b.c', ok: false, ip: '1.2.3.4' });
  assert.deepEqual([e.type, e.ok, e.ip, e.detail], ['login_failed', false, '1.2.3.4', 'acme / a@b.c']);
});

test('no event ever carries a password or token field', () => {
  const e = buildEvent({ type: 'login_ok', detail: 'owner', password: 'hunter2', token: 'abc' });
  assert.deepEqual(Object.keys(e).sort(), ['actor', 'detail', 'ip', 'ok', 'organization', 'type'].sort());
});

test('summary counts the last 24 hours and flags addresses with many failures', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const ago = (h) => new Date(now.getTime() - h * 3600e3);
  const events = [
    ...Array.from({ length: 6 }, () => ({ type: 'login_failed', ip: '9.9.9.9', createdAt: ago(1) })),
    { type: 'login_failed', ip: '1.1.1.1', createdAt: ago(2) },
    { type: 'login_failed', ip: '9.9.9.9', createdAt: ago(30) }, // too old
    { type: 'access_denied', ip: '2.2.2.2', createdAt: ago(3) },
    { type: 'login_blocked', ip: '3.3.3.3', createdAt: ago(4) },
  ];
  const s = summarise(events, now);
  assert.deepEqual([s.failedLogins, s.accessDenied, s.blocked], [7, 1, 1]);
  assert.deepEqual(s.suspicious, [{ ip: '9.9.9.9', count: 6 }]);
});
