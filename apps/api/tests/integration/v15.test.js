// Calls the real API against a real MongoDB. Set TEST_MONGODB_URI to a throw-away database whose name ends in _test, for example
//   TEST_MONGODB_URI=mongodb://127.0.0.1:27017/clockam_test npm run test:api
// The database is emptied first. Without the setting these tests are skipped (CI always sets it).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';

const uri = process.env.TEST_MONGODB_URI;
const PLATFORM = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const PASSWORD = 'Correct-horse-9';

if (!uri) {
  test('API tests against a database', { skip: 'TEST_MONGODB_URI is not set' }, () => {});
} else {
  if (!/\/[\w-]+_test(\?|$)/.test(uri)) throw new Error('TEST_MONGODB_URI must name a database ending in _test, because it is emptied');
  Object.assign(process.env, { NODE_ENV: 'test', MONGODB_URI: uri, JWT_SECRET: 'q8Zr3vXw1Lk7Tn5Bs9Yd2Hf6Gm4Pc0Ja', PLATFORM_ADMIN_USER_IDS: PLATFORM, ALLOW_UNVERIFIED_MOBILE_CLOCK: 'false' });

  const { default: mongoose } = await import('mongoose');
  const { default: bcrypt } = await import('bcryptjs');
  const { default: app } = await import('../../src/app.js');
  const { env } = await import('../../src/config/env.js');
  const { User } = await import('../../src/models/User.js');
  const { Organization } = await import('../../src/models/Organization.js');
  const { Attendance } = await import('../../src/models/Attendance.js');
  const { SecurityEvent } = await import('../../src/models/SecurityEvent.js');
  const { signToken } = await import('../../src/middleware/auth.js');
  const { proofMessage } = await import('../../src/utils/phoneProof.js');

  let server, base, org, suspended, u;
  let n = 0;
  const newIp = () => `10.9.${(++n >> 8) & 255}.${n & 255}`;
  const call = async (method, path, { as, body, ip = newIp() } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(as && { authorization: `Bearer ${signToken(as)}` }) },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = null; }
    return { status: res.status, json, text };
  };
  const login = (orgSlug, email, password = 'wrong-password', ip) => call('POST', '/api/auth/login', { body: { orgSlug, email, password }, ip });
  const passkey = [{ credentialId: 'cred-1', publicKey: 'AAAA', transports: ['internal'] }];
  let passwordHash;
  const person = (organization, role, name, extra = {}) =>
    User.create({ organization, role, name, staffId: name, email: `${name}@example.test`, passwordHash, ...extra });
  const events = async (type) => {
    for (let i = 0; i < 40; i++) { // events are written in the background
      const rows = await SecurityEvent.find({ type }).lean();
      if (rows.length) return rows;
      await new Promise((r) => setTimeout(r, 25));
    }
    return [];
  };

  before(async () => {
    await mongoose.connect(uri);
    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Attendance.init()]);
    passwordHash = await bcrypt.hash(PASSWORD, 12);
    org = await Organization.create({ name: 'Acme', slug: 'acme', type: 'school' });
    suspended = await Organization.create({ name: 'Gone', slug: 'gone', suspended: { at: new Date() } });
    u = {
      owner: await person(org._id, 'owner', 'owner1', { webauthnCredentials: passkey }),
      admin: await person(org._id, 'admin', 'admin1', { webauthnCredentials: passkey }),
      admin2: await person(org._id, 'admin', 'admin2', { webauthnCredentials: passkey }),
      staff: await person(org._id, 'employee', 'staff1', { webauthnCredentials: passkey }),
      plain: await person(org._id, 'employee', 'staff2'),
      gone: await person(suspended._id, 'employee', 'staff3'),
    };
    server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    server?.close();
    server?.closeAllConnections();
    await mongoose.disconnect();
  });

  test('1. a class of 400 on one Wi-Fi address can mark attendance', async () => {
    const ip = '41.0.0.1';
    const statuses = new Set();
    const students = Array.from({ length: 400 }, (_, i) => i);
    for (let i = 0; i < students.length; i += 50) {
      await Promise.all(students.slice(i, i + 50).map(async (s) => {
        const body = { sessionId: 'b'.repeat(24), matric: `STU/${1000 + s}`, code: '123456' };
        for (const r of [await call('GET', `/api/school/public/session/${body.sessionId}`, { ip }), await call('POST', '/api/school/attend/options', { ip, body }), await call('POST', '/api/school/attend/verify', { ip, body: { ...body, response: {} } })]) statuses.add(r.status);
      }));
    }
    assert.deepEqual([...statuses], [404]); // the class does not exist, and nobody was told "too many requests"
  });

  test('1b. one student repeating is still slowed down, and other API calls still have a limit per person', async () => {
    const body = { sessionId: 'c'.repeat(24), matric: 'STU/1', code: '123456' };
    const got = [];
    for (let i = 0; i < 21; i++) got.push((await call('POST', '/api/school/attend/options', { ip: '41.0.0.2', body })).status);
    assert.equal(got[19], 404);
    assert.equal(got[20], 429);
    const [a, b] = await Promise.all([u.staff, u.plain].map((as) => fetch(`${base}/api/auth/me`, { headers: { 'x-forwarded-for': '41.0.0.3', authorization: `Bearer ${signToken(as)}` } })));
    assert.deepEqual([a, b].map((r) => r.headers.get('ratelimit-limit')), ['600', '600']);
    assert.deepEqual([a, b].map((r) => r.headers.get('ratelimit-remaining')), ['599', '599'], 'two people on one address must not share an allowance');
  });

  test('2. an admin cannot erase the fingerprints of the owner or another admin', async () => {
    for (const target of [u.owner, u.admin2]) {
      assert.equal((await call('DELETE', `/api/employees/${target._id}/fingerprints`, { as: u.admin })).status, 403);
      assert.equal((await User.findById(target._id)).webauthnCredentials.length, 1);
    }
    for (const [as, target] of [[u.owner, u.owner], [u.owner, u.admin2], [u.admin, u.staff]]) {
      assert.equal((await call('DELETE', `/api/employees/${target._id}/fingerprints`, { as })).status, 200);
      assert.equal((await User.findById(target._id)).webauthnCredentials.length, 0);
    }
  });

  test('3. important changes are in the security log, without personal details', async () => {
    const as = u.owner;
    const id = u.plain._id;
    await call('PATCH', `/api/employees/${id}`, { as, body: { role: 'manager', phone: '08031234567' } });
    await call('PATCH', `/api/employees/${id}`, { as, body: { role: 'employee', active: false } });
    await call('PATCH', `/api/employees/${id}`, { as, body: { active: true } });
    const device = (await call('POST', '/api/devices', { as, body: { name: 'Front desk' } })).json;
    await call('PATCH', `/api/devices/${device.id}`, { as, body: { active: false } });
    await call('POST', `/api/devices/${device.id}/link-employee`, { as, body: { userId: String(id), scannerUserId: '12' } });
    await call('PATCH', '/api/organization/settings', { as, body: { allowedNetworks: ['41.58.10.7'], geofence: { enabled: false } } });
    await call('GET', '/api/reports/export.csv?from=2026-01-01&to=2026-12-31', { as });
    await call('POST', '/api/school/students/import', { as, body: { students: [{ name: 'Ada Obi', matric: 'STU/77' }] } });
    const want = ['role_changed', 'employee_updated', 'employee_disabled', 'employee_enabled', 'device_added', 'device_disabled', 'scanner_linked', 'settings_changed', 'data_exported', 'students_imported', 'fingerprints_cleared'];
    for (const type of want) {
      const rows = await events(type);
      assert.ok(rows.length, `${type} was not logged`);
      for (const r of rows) {
        assert.ok(r.actor, `${type} has no actor`);
        assert.doesNotMatch(r.detail, /staff2|0803|41\.58|Front desk|Ada|STU|@/, `${type} holds a personal or private value`);
      }
    }
    assert.equal(String((await events('role_changed'))[0].target), String(id));
  });

  test('5. ten wrong passwords pause an account, even from different addresses and all at once', async () => {
    const target = await person(org._id, 'employee', 'locked1');
    const tries = await Promise.all(Array.from({ length: 12 }, () => login('acme', target.email)));
    assert.ok(tries.every((r) => r.status === 401));
    const right = await login('acme', target.email, PASSWORD);
    assert.equal(right.status, 401, 'the right password must not work while paused');
    assert.deepEqual(right.json, tries[0].json, 'the answer must not say the account is paused');
    assert.equal((await events('login_paused')).length, 1);
    assert.equal((await login('acme', u.staff.email, PASSWORD)).status, 200, 'other accounts are not affected');

    await User.updateOne({ _id: target._id }, { loginWindowEnds: new Date(Date.now() - 1000) });
    assert.equal((await login('acme', target.email, PASSWORD)).status, 200, 'the pause ends by itself');

    await Promise.all(Array.from({ length: 10 }, () => login('acme', target.email)));
    await call('POST', `/api/employees/${target._id}/reset-password`, { as: u.owner, body: { password: 'Brand-new-pass-1' } });
    assert.equal((await login('acme', target.email, 'Brand-new-pass-1')).status, 200, 'a new password from an admin ends the pause');
  });

  test('6. mobile clock-in needs a signature from the phone that was set up', async () => {
    await Organization.updateOne({ _id: org._id }, { allowedNetworks: [] }); // an earlier test turned the network rule on
    const as = await person(org._id, 'employee', 'phone1');
    const pair = () => {
      const { publicKey, privateKey } = generateKeyPairSync('ed25519');
      return { hex: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex'), privateKey };
    };
    const phone = pair();
    const other = pair();
    const setup = (publicKey, password = PASSWORD) => call('POST', '/api/attendance/phone/setup', { as, body: { password, publicKey } });
    const challenge = async (action = 'clock') => (await call('POST', '/api/attendance/phone/challenge', { as, body: { action } })).json;
    const proofFor = (key, action, c, location) => ({ challenge: c, signature: sign(null, Buffer.from(proofMessage({ action, challenge: c, location })), key.privateKey).toString('hex') });
    const clock = (body, path = 'clock') => call('POST', `/api/attendance/${path}`, { as, body });
    const recorded = () => Attendance.countDocuments({ user: as._id });

    assert.equal((await clock({})).status, 403, 'a sign-in token alone is refused');
    assert.deepEqual(await challenge(), { ready: false });
    assert.equal((await setup(phone.hex, 'wrong-password')).status, 403);
    assert.equal((await setup(phone.hex)).status, 201);
    assert.equal((await setup(other.hex)).status, 409, 'a second phone needs an admin');

    assert.equal((await clock({ proof: proofFor(other, 'clock', (await challenge()).challenge) })).status, 403, 'another phone is refused');
    const forBreak = (await challenge('break')).challenge;
    assert.equal((await clock({ proof: proofFor(phone, 'clock', forBreak) })).status, 400, 'a break challenge cannot clock');
    const moved = (await challenge()).challenge;
    assert.equal((await clock({ location: { lat: 1, lng: 1 }, proof: proofFor(phone, 'clock', moved, { lat: 2, lng: 2 }) })).status, 403, 'the location is part of the signature');
    const late = (await challenge()).challenge;
    await User.updateOne({ _id: as._id }, { 'phoneApp.challengeExpires': new Date(Date.now() - 1000) });
    assert.equal((await clock({ proof: proofFor(phone, 'clock', late) })).status, 400, 'an old challenge is refused');
    assert.equal(await recorded(), 0);

    const proof = proofFor(phone, 'clock', (await challenge()).challenge);
    const ok = await clock({ proof });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.record.method, 'device-biometric');
    assert.equal((await clock({ proof })).status, 400, 'the same signature cannot be used twice');
    await Attendance.updateOne({ user: as._id }, { clockIn: new Date(Date.now() - 10 * 60 * 1000) }); // a break straight after clocking in is refused
    assert.equal((await clock({ proof: proofFor(phone, 'break', (await challenge('break')).challenge) }, 'break')).status, 200);

    await call('DELETE', `/api/employees/${as._id}/fingerprints`, { as: u.owner });
    assert.deepEqual(await challenge(), { ready: false }, 'Reset prints also removes the phone');
    assert.doesNotMatch((await call('GET', '/api/employees', { as: u.owner })).text, new RegExp(phone.hex));
  });

  test('6b. the change-over setting lets phones that are not set up clock in, marked for review', async () => {
    const as = await person(org._id, 'employee', 'phone2');
    env.allowUnverifiedMobileClock = true;
    try {
      const r = await call('POST', '/api/attendance/clock', { as });
      assert.equal(r.status, 200);
      assert.deepEqual([...r.json.record.flags], ['unverified-phone']);
      assert.equal((await call('GET', '/health')).json.unverifiedMobileClock, true);
      await User.updateOne({ _id: as._id }, { phoneApp: { publicKey: '0'.repeat(64), addedAt: new Date() } });
      assert.equal((await call('POST', '/api/attendance/break', { as })).status, 403, 'once set up, the phone must always sign');
    } finally {
      env.allowUnverifiedMobileClock = false;
    }
  });

  test('7. public pages give the same answer for real and made-up people', async () => {
    const options = (staffId, orgSlug = 'acme') => call('POST', '/api/biometric/webauthn/login/options', { body: { orgSlug, staffId } });
    await User.updateOne({ _id: u.staff._id }, { webauthnCredentials: passkey });
    const real = await options('staff1');
    const fake = [await options('nobody'), await options('staff2'), await options('staff1', 'no-such-place')];
    for (const f of fake) {
      assert.equal(f.status, real.status);
      assert.deepEqual(Object.keys(f.json).sort(), Object.keys(real.json).sort());
      assert.equal(f.json.allowCredentials.length, 1);
      assert.deepEqual(Object.keys(f.json.allowCredentials[0]).sort(), Object.keys(real.json.allowCredentials[0]).sort());
    }
    assert.deepEqual((await options('nobody')).json.allowCredentials, fake[0].json.allowCredentials, 'a made-up answer must not change between tries');
    const verify = (staffId, id) => call('POST', '/api/biometric/webauthn/login/verify', { body: { orgSlug: 'acme', staffId, response: { id } } });
    const answers = [await verify('staff1', 'cred-1'), await verify('staff1', 'x'), await verify('nobody', 'x'), await verify('staff2', 'x')];
    for (const a of answers) assert.deepEqual([a.status, a.json], [answers[0].status, answers[0].json]);

    const wrong = [await login('acme', 'staff1@example.test'), await login('acme', 'nobody@example.test'), await login('gone', 'staff3@example.test'), await login('gone', 'nobody@example.test'), await login('nowhere', 'nobody@example.test')];
    for (const w of wrong) assert.deepEqual([w.status, w.json], [401, wrong[0].json]);
    assert.equal((await login('gone', 'staff3@example.test', PASSWORD)).status, 403, 'the right password still explains the suspension');
  });

  test('7a. the email forms still send mail, and answer the same for a made-up address', async (t) => {
    const before = env.mail;
    env.mail = { provider: 'console', nodeEnv: 'test' };
    const sent = [];
    t.mock.method(console, 'log', (line) => sent.push(line));
    try {
      await person(org._id, 'employee', 'invited1', { emailUnverified: true });
      for (const [path, email] of [['forgot-password', 'staff1'], ['forgot-workplace', 'staff1'], ['resend-verification', 'invited1']]) {
        const ask = (name) => call('POST', `/api/auth/${path}`, { body: { ...(path !== 'forgot-workplace' && { orgSlug: 'acme' }), email: `${name}@example.test` } });
        sent.length = 0;
        const fake = await ask('nobody');
        const real = await ask(email);
        assert.equal(real.status, 200);
        assert.deepEqual([fake.status, fake.json], [real.status, real.json]);
        for (let i = 0; i < 40 && !sent.length; i++) await new Promise((r) => setTimeout(r, 25));
        assert.equal(sent.length, 1, `${path} must send exactly one email`);
        assert.ok(sent[0].includes(`${email}@example.test`));
      }
    } finally {
      env.mail = before;
    }
  });

  test('7b. a wrong password takes about as long for an unknown email', async () => {
    const median = async (email) => {
      const t = [];
      for (let i = 0; i < 5; i++) { const s = performance.now(); await login('acme', email); t.push(performance.now() - s); }
      return t.sort((a, b) => a - b)[2];
    };
    const known = await median('staff1@example.test');
    const unknown = await median('nobody@example.test');
    assert.ok(unknown > known * 0.5 && unknown < known * 2, `known ${known.toFixed(0)} ms, unknown ${unknown.toFixed(0)} ms`);
  });
}
