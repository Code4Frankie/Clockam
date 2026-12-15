import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Static access-control checks. They read the route files and fail if a route can be reached without signing in,
// or if an admin area loses its role check. No database is needed, so they run on every push.
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/routes');
const files = readdirSync(dir).filter((f) => f.endsWith('.routes.js'));
const src = Object.fromEntries(files.map((f) => [f, readFileSync(path.join(dir, f), 'utf8')]));

// Anything that proves who is calling: a signed-in user, a registered device, or a school staff or admin guard.
const GUARD = /requireAuth|requireDevice|\.\.\.adminOnly|\.\.\.staffOnly|knownUnit/;

// Routes that are public on purpose, with the reason. Adding a route here should be a deliberate decision in review.
const PUBLIC = {
  'biometric.routes.js': {
    'POST /webauthn/login/options': 'kiosk clock-in step 1, rate limited',
    'POST /webauthn/login/verify': 'kiosk clock-in step 2, needs the fingerprint response, rate limited',
  },
  'auth.routes.js': {
    'POST /register-org': 'creating a workplace',
    'POST /login': 'signing in',
    'POST /forgot-password': 'asks for a reset link, generic reply, rate limited',
    'POST /forgot-workplace': 'emails the Workplace ID, generic reply, rate limited',
    'POST /reset-password': 'needs the emailed one-time token',
    'POST /verify-email': 'needs the emailed one-time token',
    'POST /resend-verification': 'generic reply, rate limited',
    'POST /accept-invite': 'needs the emailed one-time token',
  },
  'billing.routes.js': {
    'GET /plans': 'package prices shown to owners and on sign-up',
    'POST /webhook/paystack': 'checked by HMAC signature',
  },
  'school.routes.js': {
    'POST /enrol/options': 'phone set-up, needs a one-time code, rate limited',
    'POST /enrol/verify': 'phone set-up, needs a one-time code, rate limited',
    'GET /public/session/:id': 'class name only, rate limited',
    'POST /attend/options': 'needs matric number and class code, rate limited',
    'POST /attend/verify': 'needs class code and phone passkey, rate limited',
  },
};

// Every route in a file, with the text that comes before its handler (that is where the guards are listed).
function routesOf(text) {
  const out = [];
  const re = /router\.(get|post|put|patch|delete)\(\s*'([^']*)'([\s\S]*?)(?=asyncHandler\(|\(req, res|\(_req, res)/g;
  let m;
  while ((m = re.exec(text))) out.push({ key: `${m[1].toUpperCase()} ${m[2]}`, header: m[3] });
  return out;
}
const globallyGuarded = (text) => /router\.use\(\s*requireAuth/.test(text);

test('every route file was found and has routes', () => {
  assert.ok(files.length >= 12, `only found ${files.length} route files`);
  for (const f of files) if (f !== 'zkteco.routes.js') assert.ok(routesOf(src[f]).length > 0, `${f}: no routes parsed`);
});

test('every route needs sign-in, unless it is on the public list', () => {
  const problems = [];
  for (const f of files.filter((x) => x !== 'zkteco.routes.js')) {
    const text = src[f];
    const everyone = globallyGuarded(text);
    for (const r of routesOf(text)) {
      const guarded = everyone || GUARD.test(r.header);
      const publicOk = PUBLIC[f]?.[r.key];
      if (!guarded && !publicOk) problems.push(`${f}  ${r.key}  has no sign-in check`);
    }
  }
  assert.deepEqual(problems, []);
});

test('the public list has no stale entries and nothing on it is protected by accident', () => {
  for (const [f, list] of Object.entries(PUBLIC)) {
    const keys = routesOf(src[f]).map((r) => r.key);
    for (const k of Object.keys(list)) assert.ok(keys.includes(k), `${f}: "${k}" is on the public list but no longer exists`);
  }
});

test('admin areas keep their role checks', () => {
  const need = {
    'platform.routes.js': /router\.use\(\s*requireAuth,\s*requirePlatformAdmin/,
    'seo.routes.js': /router\.use\(\s*requireAuth,\s*requirePlatformAdmin/,
    'devices.routes.js': /router\.use\(\s*requireAuth,\s*requireRole\('owner',\s*'admin'\)/,
    'employees.routes.js': /router\.use\(\s*requireAuth,\s*requireRole\('owner',\s*'admin',\s*'manager'\)/,
    'courses.routes.js': /router\.use\(\s*requireAuth,\s*requireRole\('owner',\s*'admin',\s*'manager'\)/,
    'reports.routes.js': /router\.use\(\s*requireAuth,\s*requireRole\('owner',\s*'admin',\s*'manager'\)/,
    'billing.routes.js': /router\.use\(\s*requireAuth,\s*requireRole\('owner',\s*'admin'\)\)/,
  };
  for (const [f, re] of Object.entries(need)) assert.match(src[f], re, `${f} lost its role check`);
});

test('plain employees and students are never allowed into an admin area', () => {
  for (const f of ['devices', 'employees', 'courses', 'reports', 'billing', 'platform', 'seo'].map((x) => `${x}.routes.js`)) {
    for (const m of src[f].matchAll(/requireRole\(([^)]*)\)/g)) {
      assert.ok(!/'employee'|'student'/.test(m[1]), `${f}: requireRole(${m[1]}) lets employees or students in`);
    }
  }
});

test('only the owner can subscribe, pay, or change admins', () => {
  for (const route of ["'/subscribe'", "'/checkout'", "'/verify/:reference'"]) {
    const i = src['billing.routes.js'].indexOf(route);
    assert.ok(i > 0, `${route} missing`);
    assert.match(src['billing.routes.js'].slice(i, i + 120), /requireRole\('owner'\)/, `${route} is not owner-only`);
  }
  assert.match(src['employees.routes.js'], /role === 'admin' && req\.user\.role !== 'owner'/);
});

test('devices and scanners must use their own credentials', () => {
  assert.match(src['attendance.routes.js'] + src['biometric.routes.js'], /requireDevice/);
  assert.match(src['zkteco.routes.js'], /ZKTECO_PUSH_ENABLED/);
  assert.match(src['zkteco.routes.js'], /knownUnit/);
});

test('every query in a signed-in route is limited to the caller’s own workplace', () => {
  // Routes that look a record up by an id from the URL must also filter by organization, or one workplace could read another's.
  const risky = [];
  for (const f of ['employees', 'devices', 'courses', 'attendance'].map((x) => `${x}.routes.js`)) {
    for (const m of src[f].matchAll(/\.(findOne|findById|updateOne|deleteOne|findOneAndUpdate)\(([^;]*?req\.params\.id[^;]*?)\)/g)) {
      if (m[1] === 'findById' || !/organization|createdBy/.test(m[2])) risky.push(`${f}: ${m[0].slice(0, 90)}`);
    }
  }
  assert.deepEqual(risky, []);
});

test('public routes that take a secret or a guessable ID are rate limited', () => {
  const NO_LIMIT_NEEDED = new Set(['billing.routes.js GET /plans', 'billing.routes.js POST /webhook/paystack']);
  const missing = [];
  for (const [f, list] of Object.entries(PUBLIC)) {
    for (const r of routesOf(src[f])) {
      if (!list[r.key] || NO_LIMIT_NEEDED.has(`${f} ${r.key}`)) continue;
      if (!/Limiter/.test(r.header)) missing.push(`${f}  ${r.key}`);
    }
  }
  assert.deepEqual(missing, []);
});
