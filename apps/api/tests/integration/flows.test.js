// The everyday jobs, from start to finish, through the real API. Needs TEST_MONGODB_URI (see README).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { hasDatabase, PASSWORD, startApi } from './helpers.js';

if (!hasDatabase) {
  test('everyday jobs', { skip: 'TEST_MONGODB_URI is not set' }, () => {});
} else {
  const api = await startApi('flows');
  const { captureLogs } = await import('../../src/utils/logger.js');
  const { User } = await import('../../src/models/User.js');
  const { Attendance } = await import('../../src/models/Attendance.js');
  const { call, person } = api;
  const lines = [];
  const stopCapture = captureLogs((l) => lines.push(l));
  after(async () => { stopCapture(); await api.stop(); });
  const bearer = (token) => ({ headers: { authorization: `Bearer ${token}` } });
  let owner, token, staff;

  test('register a workplace, add someone, and sign in as them', async () => {
    const reg = await call('POST', '/api/auth/register-org', { body: { organizationName: 'Bright Foods', name: 'Ngozi Bello', email: 'ngozi@bright.test', password: PASSWORD } });
    assert.equal(reg.status, 201);
    assert.doesNotMatch(reg.text, /passwordHash/);
    token = reg.json.token;
    owner = await User.findById(reg.json.user.id);
    const add = await call('POST', '/api/employees', { ...bearer(token), body: { name: 'Tunde Ade', email: 'tunde@bright.test', staffId: 'BF-7', phone: '08031234567', password: PASSWORD } });
    assert.equal(add.status, 201);
    assert.equal((await call('POST', '/api/employees', { ...bearer(token), body: { name: 'Tunde Two', email: 'tunde@bright.test', staffId: 'BF-8', password: PASSWORD } })).status, 409);
    const login = await call('POST', '/api/auth/login', { body: { orgSlug: 'bright-foods', email: 'tunde@bright.test', password: PASSWORD } });
    assert.equal(login.status, 200);
    staff = await User.findById(login.json.user.id);
    assert.equal((await call('GET', '/api/auth/me', bearer(login.json.token))).json.user.staffId, 'BF-7');
  });

  test('a new password signs the person out everywhere, and a disabled account stops working', async () => {
    const old = (await call('POST', '/api/auth/login', { body: { orgSlug: 'bright-foods', email: 'tunde@bright.test', password: PASSWORD } })).json.token;
    await User.updateOne({ _id: staff._id }, { passwordChangedAt: new Date(Date.now() + 2000) });
    assert.equal((await call('GET', '/api/auth/me', bearer(old))).status, 401);
    await User.updateOne({ _id: staff._id }, { $unset: { passwordChangedAt: 1 } });
    await call('PATCH', `/api/employees/${staff._id}`, { as: owner, body: { active: false } });
    assert.equal((await call('GET', '/api/auth/me', { as: staff })).status, 401);
    await call('PATCH', `/api/employees/${staff._id}`, { as: owner, body: { active: true } });
    assert.equal((await call('GET', '/api/auth/me', bearer(`${old.slice(0, -4)}AAAA`))).status, 401, 'a changed token is refused');
  });

  test('a scanner clocks someone in, and the day can be corrected and exported', async () => {
    const { id, apiKey } = (await call('POST', '/api/devices', { as: owner, body: { name: 'Front desk' } })).json;
    const device = { 'x-device-id': id, 'x-device-key': apiKey };
    await call('POST', `/api/devices/${id}/link-employee`, { as: owner, body: { userId: String(staff._id), scannerUserId: '12' } });
    const scan = (headers, scannerUserId = '12') => call('POST', '/api/biometric/scanner/clock', { headers, body: { scannerUserId } });
    assert.equal((await scan({ ...device, 'x-device-key': 'wrong' })).status, 401);
    assert.equal((await scan(device, '99')).status, 404);
    const first = await scan(device);
    assert.deepEqual([first.status, first.json.action], [200, 'clock-in']);
    assert.equal((await scan(device)).status, 429, 'a double tap is ignored');
    await call('PATCH', `/api/devices/${id}`, { as: owner, body: { active: false } });
    assert.equal((await scan(device)).status, 401, 'a scanner that is switched off is refused');

    const edit = await call('POST', '/api/attendance/edit', { as: owner, body: { userId: String(staff._id), date: '2026-12-01', clockIn: '08:00', clockOut: '17:00', reason: 'Scanner was off' } });
    assert.equal(edit.status, 200);
    assert.equal(edit.json.minutesWorked, 540);
    assert.equal(edit.json.edits[0].reason, 'Scanner was off');
    assert.equal((await call('POST', '/api/attendance/edit', { as: owner, body: { userId: String(staff._id), date: '2026-12-01', clockIn: '08:00' } })).status, 400, 'a reason is needed');
    const csv = await call('GET', '/api/reports/export.csv?from=2026-12-01&to=2026-12-01', { as: owner });
    assert.match(csv.headers.get('content-type'), /text\/csv/);
    assert.match(csv.text, /"Tunde Ade","BF-7","","1","0","9","0"/);
    assert.equal(await Attendance.countDocuments({ user: staff._id }), 2);
  });

  test('bad input is refused with a plain message, and unknown fields cannot change protected ones', async () => {
    const as = owner;
    for (const [m, p, body] of [
      ['POST', '/api/employees', { name: 'X' }], ['POST', '/api/auth/login', { orgSlug: { $ne: null }, email: 'a@b.co', password: 'x' }],
      ['GET', '/api/reports/summary?from[$gt]=&to=2026-12-01'], ['GET', '/api/attendance?userId=nope'], ['PATCH', '/api/organization/settings', { slug: 'taken-over' }],
    ]) {
      const r = await call(m, p, { as, body });
      assert.equal(r.status, 400, `${m} ${p}`);
      assert.equal(typeof r.json.message, 'string');
    }
    assert.equal((await call('PATCH', '/api/employees/not-an-id', { as, body: { name: 'Somebody' } })).status, 404);
    await call('PATCH', `/api/employees/${staff._id}`, { as, body: { role: 'employee', organization: 'c'.repeat(24), passwordHash: 'x', phone: '08030000000' } });
    const now = await User.findById(staff._id).select('+passwordHash');
    assert.equal(String(now.organization), String(owner.organization));
    assert.notEqual(now.passwordHash, 'x');
    assert.equal((await call('POST', '/api/employees', { as, body: { name: 'Sly', email: 's@s.co', staffId: 'S1', role: 'owner', password: PASSWORD } })).status, 400);
  });

  test('help messages reach people, and faults say little but carry a reference', async (t) => {
    const help = await call('POST', '/api/auth/forgot-password', { body: { orgSlug: 'bright-foods', email: 'tunde@bright.test' } });
    assert.equal(help.status, 503);
    assert.match(help.json.message, /not set up yet/);
    t.mock.method(User, 'find', () => { throw new Error('cannot read "Tunde Ade" tunde@bright.test'); });
    lines.length = 0;
    const r = await call('GET', '/api/employees', { as: owner });
    assert.deepEqual([r.status, r.json.message], [500, 'Something went wrong']);
    assert.equal(r.json.requestId, r.headers.get('x-request-id'));
    const mine = lines.map((l) => JSON.parse(l)).filter((l) => l.requestId === r.json.requestId);
    assert.deepEqual(mine.map((l) => l.msg).sort(), ['request', 'request failed']);
    assert.ok(mine.find((l) => l.error).error.at.length, 'the log says where it went wrong');
    assert.doesNotMatch(lines.join('\n'), /Tunde/);
  });

  test('nothing personal is written to the server log', async () => {
    lines.length = 0;
    await call('POST', '/api/auth/login', { body: { orgSlug: 'bright-foods', email: 'tunde@bright.test', password: 'wrong' } });
    await call('GET', `/api/attendance?userId=${staff._id}`, { as: owner });
    await call('GET', `/api/tunde@bright.test?name=Tunde`, { as: owner });
    await call('PATCH', '/api/employees/Tunde-Ade', { as: owner, body: { name: 'Tunde Ade' } });
    await call('POST', '/api/employees', { as: owner, body: { name: 'Tunde Ade', email: 'tunde@bright.test', staffId: 'BF-7', phone: '08031234567', password: PASSWORD } });
    await call('POST', '/api/biometric/webauthn/login/options', { body: { orgSlug: 'bright-foods', staffId: 'BF-7' } });
    assert.ok(lines.length >= 6);
    for (const l of lines) assert.doesNotThrow(() => JSON.parse(l));
    assert.doesNotMatch(lines.join('\n'), new RegExp(`tunde|ade\\b|bright|BF-7|0803|wrong|${staff._id}|${PASSWORD}`, 'i'));
    assert.ok(lines.some((l) => JSON.parse(l).route === '/api/employees/:id'));
  });

  test('a student list is imported once and codes are one-time', async () => {
    await call('PATCH', '/api/organization/settings', { as: owner, body: { type: 'school' } });
    const body = { students: [{ name: 'Ada Obi', matric: 'csc/1' }, { name: 'Ada Again', matric: 'CSC/1' }, { name: 'Bola', matric: 'CSC/2' }] };
    const r = await call('POST', '/api/school/students/import', { as: owner, body });
    assert.deepEqual([r.status, r.json.added, r.json.skipped.length], [201, 2, 1]);
    const { code } = r.json.codes[0];
    const enrol = (c) => call('POST', '/api/school/enrol/options', { body: { orgSlug: 'bright-foods', matric: 'CSC/1', code: c } });
    assert.equal((await enrol(code)).status, 200);
    const wrong = await enrol('WRONGCOD');
    const unknown = await call('POST', '/api/school/enrol/options', { body: { orgSlug: 'bright-foods', matric: 'CSC/999', code } });
    assert.deepEqual([wrong.status, wrong.json], [unknown.status, unknown.json]);
    for (let i = 0; i < 5; i++) await enrol('WRONGCOD');
    assert.equal((await enrol(code)).status, 400, 'the code locks after too many wrong tries');
    const student = await person(owner.organization, 'student', 'CSC-77');
    assert.equal((await call('POST', '/api/auth/login', { body: { orgSlug: 'bright-foods', email: student.email, password: PASSWORD } })).status, 401, 'students do not sign in with a password');
  });
}
