import test from 'node:test';
import assert from 'node:assert/strict';
import { expiryFor, tooSoon, verifyEmail, inviteEmail, VERIFY_HOURS, INVITE_DAYS } from '../src/utils/emailVerify.js';

const now = new Date('2026-11-12T10:00:00Z');

test('confirm links last 24 hours and invites 7 days', () => {
  assert.equal(expiryFor('verify', now).getTime() - now.getTime(), VERIFY_HOURS * 3600e3);
  assert.equal(expiryFor('invite', now).getTime() - now.getTime(), INVITE_DAYS * 24 * 3600e3);
});

test('a link sent under a minute ago is not sent again', () => {
  assert.equal(tooSoon(null, now), false);
  assert.equal(tooSoon(new Date(now.getTime() - 30e3), now), true);
  assert.equal(tooSoon(new Date(now.getTime() - 61e3), now), false);
});

test('emails carry the link and Workplace ID, and escape names in the HTML', () => {
  const v = verifyEmail({ name: '<b>Ada</b>', link: 'https://x.test/verify-email?token=abc', orgName: 'Acme & Sons', workplaceId: 'acme' });
  assert.match(v.text, /verify-email\?token=abc/);
  assert.match(v.text, /Workplace ID is acme/);
  assert.ok(!v.html.includes('<b>Ada</b>'));
  assert.match(v.html, /Acme &amp; Sons/);
  const i = inviteEmail({ name: 'Femi', link: 'https://x.test/accept-invite?token=z', orgName: 'Acme', workplaceId: 'acme', invitedBy: 'Ada' });
  assert.match(i.subject, /added to Acme/);
  assert.match(i.text, /Ada added you/);
  assert.match(i.text, /accept-invite\?token=z/);
});
