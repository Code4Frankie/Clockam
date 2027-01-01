// Calls every address of the API as a visitor and as every role, and checks who gets in. Needs TEST_MONGODB_URI (see README).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { hasDatabase, PLATFORM, routesOf, startApi } from './helpers.js';

const ALL = ['employee', 'student', 'manager', 'admin', 'owner', 'platform'];
const MANAGERS = ['manager', 'admin', 'owner', 'platform']; // the platform admin here also owns a workplace
const ADMINS = ['admin', 'owner', 'platform'];
const OWNERS = ['owner', 'platform'];
const PLATFORM_ONLY = ['platform'];
const PUBLIC = 'public';
const DEVICE = 'device'; // a scanner's own key, never a person's sign-in
const OFF = 'off'; // switched off unless ZKTECO_PUSH_ENABLED is true

// Who may use each address. A new route fails this test until it is added here on purpose.
const ACCESS = {
  'GET /health': PUBLIC,
  'POST /api/auth/register-org': PUBLIC, 'POST /api/auth/login': PUBLIC, 'POST /api/auth/forgot-password': PUBLIC, 'POST /api/auth/forgot-workplace': PUBLIC,
  'POST /api/auth/verify-email': PUBLIC, 'POST /api/auth/resend-verification': PUBLIC, 'POST /api/auth/accept-invite': PUBLIC, 'POST /api/auth/reset-password': PUBLIC,
  'GET /api/auth/me': ALL,
  'GET /api/employees': MANAGERS, 'POST /api/employees': ADMINS, 'PATCH /api/employees/:id': ADMINS, 'POST /api/employees/:id/resend-invite': ADMINS,
  'POST /api/employees/:id/reset-password': ADMINS, 'DELETE /api/employees/:id/fingerprints': ADMINS,
  'GET /api/devices': ADMINS, 'POST /api/devices': ADMINS, 'PATCH /api/devices/:id': ADMINS, 'POST /api/devices/:id/link-employee': ADMINS,
  'POST /api/biometric/webauthn/register/options': ALL, 'POST /api/biometric/webauthn/register/verify': ALL,
  'POST /api/biometric/webauthn/login/options': PUBLIC, 'POST /api/biometric/webauthn/login/verify': PUBLIC, 'POST /api/biometric/scanner/clock': DEVICE,
  'POST /api/attendance/phone/setup': ALL, 'POST /api/attendance/phone/challenge': ALL, 'POST /api/attendance/clock': ALL, 'POST /api/attendance/break': ALL, 'GET /api/attendance/me': ALL,
  'GET /api/attendance': MANAGERS, 'GET /api/attendance/today': MANAGERS, 'GET /api/attendance/flagged': MANAGERS,
  'POST /api/attendance/manual': ADMINS, 'GET /api/attendance/day': ADMINS, 'POST /api/attendance/edit': ADMINS, 'GET /api/attendance/missing-clockouts': ADMINS, 'POST /api/attendance/fix-clockout': ADMINS,
  'GET /api/reports/summary': MANAGERS, 'GET /api/reports/export.csv': MANAGERS,
  'GET /api/organization/my-ip': ADMINS, 'PATCH /api/organization/settings': ADMINS,
  'GET /api/school/students': ADMINS, 'POST /api/school/students/import': ADMINS, 'POST /api/school/students/:id/enrol-code': ADMINS, 'PATCH /api/school/students/:id': ADMINS,
  'POST /api/school/enrol/options': PUBLIC, 'POST /api/school/enrol/verify': PUBLIC, 'GET /api/school/public/session/:id': PUBLIC, 'POST /api/school/attend/options': PUBLIC, 'POST /api/school/attend/verify': PUBLIC,
  'POST /api/school/sessions': MANAGERS, 'GET /api/school/sessions': MANAGERS, 'POST /api/school/sessions/:id/end': MANAGERS, 'GET /api/school/sessions/:id/display': MANAGERS,
  'GET /api/school/sessions/:id/attendance': MANAGERS, 'GET /api/school/sessions/:id/selfie/:studentId': MANAGERS, 'GET /api/school/sessions/:id/export.csv': MANAGERS,
  'GET /api/courses': MANAGERS, 'POST /api/courses': MANAGERS, 'GET /api/courses/:id': MANAGERS, 'PUT /api/courses/:id/students': MANAGERS, 'DELETE /api/courses/:id': ADMINS,
  'GET /api/courses/:id/report': MANAGERS, 'GET /api/courses/:id/report.csv': MANAGERS,
  'GET /api/billing/plans': PUBLIC, 'POST /api/billing/webhook/paystack': DEVICE, // Paystack's signature
  'GET /api/billing/admin/plan': PLATFORM_ONLY, 'PUT /api/billing/admin/plan': PLATFORM_ONLY,
  'GET /api/billing/status': ADMINS, 'POST /api/billing/subscribe': OWNERS, 'POST /api/billing/checkout': OWNERS, 'GET /api/billing/verify/:reference': OWNERS,
  'GET /api/platform/workplaces': PLATFORM_ONLY, 'GET /api/platform/workplaces.csv': PLATFORM_ONLY, 'GET /api/platform/workplaces/:id': PLATFORM_ONLY,
  'POST /api/platform/workplaces/:id/extend-trial': PLATFORM_ONLY, 'POST /api/platform/workplaces/:id/package': PLATFORM_ONLY, 'POST /api/platform/workplaces/:id/billing-exempt': PLATFORM_ONLY,
  'POST /api/platform/workplaces/:id/suspend': PLATFORM_ONLY, 'POST /api/platform/workplaces/:id/reinstate': PLATFORM_ONLY, 'GET /api/platform/security-events': PLATFORM_ONLY,
  'POST /api/agent/chat': ALL, 'POST /api/agent/confirm': ALL,
  'GET /api/admin/seo/report': PLATFORM_ONLY, 'GET /api/admin/seo/suggestions': PLATFORM_ONLY, 'POST /api/admin/seo/suggestions/:id': PLATFORM_ONLY,
  'GET /iclock/cdata': OFF, 'POST /iclock/cdata': OFF, 'GET /iclock/getrequest': OFF, 'POST /iclock/devicecmd': OFF,
};
const REFUSED = /^(You do not have permission|Not available for your account)$/;

if (!hasDatabase) {
  test('access to every address', { skip: 'TEST_MONGODB_URI is not set' }, () => {});
} else {
  const api = await startApi('access');
  const { Organization } = await import('../../src/models/Organization.js');
  const { Device } = await import('../../src/models/Device.js');
  const { Course } = await import('../../src/models/Course.js');
  const { ClassSession } = await import('../../src/models/ClassSession.js');
  const { User } = await import('../../src/models/User.js');
  const { Attendance } = await import('../../src/models/Attendance.js');
  const { call, person } = api;
  const who = {};
  const theirs = {};
  let mineCourse, mineSession;

  before(async () => {
    const [mine, other] = await Organization.create([{ name: 'Mine', slug: 'mine', type: 'school' }, { name: 'Other', slug: 'other', type: 'school' }]);
    for (const role of ['employee', 'student', 'manager', 'admin', 'owner']) who[role] = await person(mine._id, role, `mine-${role}`);
    who.platform = await person(other._id, 'owner', 'other-owner', { _id: PLATFORM });
    const lecturer2 = await person(mine._id, 'manager', 'mine-lecturer2');
    theirs.staff = await person(other._id, 'employee', 'other-staff', { webauthnCredentials: [{ credentialId: 'c', publicKey: 'k' }] });
    theirs.student = await person(other._id, 'student', 'OTHER-1');
    theirs.device = await Device.create({ organization: other._id, name: 'theirs', apiKeyHash: 'x' });
    const session = (organization, startedBy, title) => ClassSession.create({ organization, startedBy, title, secret: 'zz', endsAt: new Date(Date.now() + 3600e3) });
    theirs.course = await Course.create({ organization: other._id, createdBy: PLATFORM, code: 'OT1', title: 'Private course' });
    theirs.session = await session(other._id, PLATFORM, 'Private class');
    await Attendance.create({ organization: other._id, user: theirs.staff._id, date: '2026-12-01', clockIn: new Date('2026-12-01T08:00:00Z'), method: 'manual' });
    mineCourse = await Course.create({ organization: mine._id, createdBy: lecturer2._id, code: 'MI1', title: 'Colleague course' });
    mineSession = await session(mine._id, lecturer2._id, 'Colleague class');
  });
  after(() => api.stop());

  test('the list above matches the routes the app really has', () => {
    assert.deepEqual(routesOf(api.app).sort(), Object.keys(ACCESS).sort());
  });

  test('every address lets in only the people it should', async () => {
    const wrong = [];
    await Promise.all(Object.entries(ACCESS).map(async ([route, allowed]) => {
      const [method, path] = route.split(' ');
      const url = path.replace(/:\w+/g, 'b'.repeat(24)); // nothing has this ID
      for (const role of ['visitor', ...ALL]) {
        const { status, json } = await call(method, url, { as: who[role] });
        const refused = status === 401 || (status === 403 && REFUSED.test(json?.message));
        let ok;
        if (allowed === OFF) ok = status === 404;
        else if (allowed === PUBLIC) ok = !refused;
        else if (allowed === DEVICE) ok = status === 401;
        else if (role === 'visitor') ok = status === 401;
        else ok = allowed.includes(role) ? !refused : status === 403 && refused;
        if (!ok || (status >= 500 && status !== 503)) wrong.push(`${route} as ${role}: ${status} ${json?.message ?? ''}`);
      }
    }));
    assert.deepEqual(wrong, []);
  });

  test('another workplace\'s records look exactly like records that do not exist', async () => {
    const as = who.owner;
    const tries = (t) => [
      ['PATCH', `/api/employees/${t.staff}`, { name: 'Changed' }], ['POST', `/api/employees/${t.staff}/reset-password`, { password: 'changed-pass-1' }], ['DELETE', `/api/employees/${t.staff}/fingerprints`],
      ['PATCH', `/api/devices/${t.device}`, { active: false }], ['POST', `/api/devices/${t.device}/link-employee`, { userId: String(who.employee._id), scannerUserId: '1' }],
      ['POST', `/api/school/students/${t.student}/enrol-code`], ['PATCH', `/api/school/students/${t.student}`, { active: false }],
      ['POST', `/api/school/sessions/${t.session}/end`], ['GET', `/api/school/sessions/${t.session}/display`], ['GET', `/api/school/sessions/${t.session}/attendance`],
      ['GET', `/api/school/sessions/${t.session}/export.csv`], ['GET', `/api/school/sessions/${t.session}/selfie/${t.student}`], ['POST', '/api/school/sessions', { title: 'My class', courseId: String(t.course) }],
      ['GET', `/api/courses/${t.course}`], ['PUT', `/api/courses/${t.course}/students`, { text: '' }], ['DELETE', `/api/courses/${t.course}`], ['GET', `/api/courses/${t.course}/report`], ['GET', `/api/courses/${t.course}/report.csv`],
      ['GET', `/api/attendance/day?userId=${t.staff}&date=2026-12-01`], ['POST', '/api/attendance/manual', { userId: String(t.staff), date: '2026-12-01', clockIn: '2026-12-01T09:00:00Z' }],
      ['POST', '/api/attendance/edit', { userId: String(t.staff), date: '2026-12-01', clockIn: '09:00', reason: 'testing' }], ['POST', '/api/attendance/fix-clockout', { userId: String(t.staff), date: '2026-12-01', time: '17:00' }],
    ];
    const real = tries(Object.fromEntries(Object.entries(theirs).map(([k, v]) => [k, v._id])));
    const none = tries(Object.fromEntries(Object.keys(theirs).map((k) => [k, 'b'.repeat(24)])));
    for (let i = 0; i < real.length; i++) {
      const [a, b] = await Promise.all([real[i], none[i]].map(([m, p, body]) => call(m, p, { as, body })));
      assert.deepEqual([a.status, a.text], [404, b.text], `${real[i][0]} ${real[i][1]}`);
      assert.equal(b.status, 404);
    }
    const staff = await User.findById(theirs.staff._id);
    assert.deepEqual([staff.name, staff.webauthnCredentials.length], ['other-staff', 1]);
    assert.equal((await Attendance.findOne({ user: staff._id })).clockIn.toISOString(), '2026-12-01T08:00:00.000Z');
    assert.ok(await Course.findById(theirs.course._id));
  });

  test('lists and exports hold only this workplace\'s people', async () => {
    for (const p of ['/api/employees', '/api/devices', '/api/school/students', '/api/courses', '/api/school/sessions', '/api/attendance?from=2026-01-01&to=2026-12-31', `/api/attendance?userId=${theirs.staff._id}`, '/api/reports/summary?from=2026-01-01&to=2026-12-31', '/api/reports/export.csv?from=2026-01-01&to=2026-12-31']) {
      const r = await call('GET', p, { as: who.owner });
      assert.equal(r.status, 200, p);
      assert.doesNotMatch(r.text, /other-|OTHER-1|theirs|Private/, p);
    }
  });

  test('a lecturer cannot open a colleague\'s course or class', async () => {
    for (const p of [`/api/courses/${mineCourse._id}`, `/api/courses/${mineCourse._id}/report.csv`, `/api/school/sessions/${mineSession._id}/attendance`, `/api/school/sessions/${mineSession._id}/export.csv`]) {
      assert.equal((await call('GET', p, { as: who.manager })).status, 404, p);
      assert.equal((await call('GET', p, { as: who.owner })).status, 200, p);
    }
  });
}
