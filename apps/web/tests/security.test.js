import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const everywhere = Object.fromEntries((vercel.headers.find((h) => h.source === '/(.*)')?.headers || []).map((h) => [h.key, h.value]));
const csp = Object.fromEntries((everywhere['Content-Security-Policy'] || '').split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));

test('every page is sent with a strict content security policy', () => {
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.deepEqual(csp['script-src'], ["'self'"], 'scripts may only come from this site, never inline');
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['frame-ancestors'], ["'none'"]);
  assert.ok(!Object.entries(csp).some(([k, v]) => k !== 'style-src-attr' && v.some((x) => /unsafe|^\*$|^https?:$/.test(x))));
});

test('the policy allows the API and the scanner bridge on the same PC', () => {
  for (const x of ['https://clockam.onrender.com', 'http://127.0.0.1:*', 'http://localhost:*']) assert.ok(csp['connect-src'].includes(x), x);
});

test('the other security headers are present', () => {
  assert.equal(everywhere['X-Content-Type-Options'], 'nosniff');
  assert.equal(everywhere['X-Frame-Options'], 'DENY');
  assert.ok(everywhere['Referrer-Policy'] && everywhere['Permissions-Policy']);
});
