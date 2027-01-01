import test from 'node:test';
import assert from 'node:assert/strict';
import { captureLogs, describeError, log, redact, withRequestId } from '../src/utils/logger.js';
import { routeName } from '../src/middleware/requestLog.js';

test('personal details and secrets are taken out of messages', () => {
  const cases = [
    'E11000 duplicate key error collection: x.users index: email_1 dup key: { email: "ada@acme.ng" }',
    'Cast to ObjectId failed for value "Ada Obi" (type string) at path "_id"',
    'could not text +234 803 123 4567',
    'could not reach mongodb+srv://' + 'frank:Hunter2pass@cluster0.abc.mongodb.net/clockam',
    'bad token eyJ' + 'hbGciOiJIUzI1NiJ9abc.eyJzdWIiOiIxIn0.c2lnbmF0dXJl',
    "no user called 'Ada Obi'",
  ];
  for (const c of cases) assert.doesNotMatch(redact(c), /ada|obi|acme\.ng|803|4567|Hunter2|eyJ/i, c);
  assert.equal(redact("can't read the file"), "can't read the file");
});

test('an error keeps its type and place, but not its raw message', () => {
  const e = describeError(Object.assign(new TypeError('bad value "Ada"\nsecond line Ada'), { code: 'X1' }));
  assert.deepEqual([e.name, e.code], ['TypeError', 'X1']);
  assert.ok(e.at[0].includes('logger.test.js'));
  assert.doesNotMatch(JSON.stringify(e.at), /Ada/);
});

test('each line is one JSON object and carries the request ID', () => {
  const lines = [];
  const stop = captureLogs((l) => lines.push(l));
  withRequestId('r-1', () => log.warn('something\nodd', { count: 2 }));
  stop();
  assert.equal(lines.length, 1);
  assert.ok(!lines[0].includes('\n'));
  const { time, ...rest } = JSON.parse(lines[0]);
  assert.ok(Date.parse(time));
  assert.deepEqual(rest, { level: 'warn', msg: 'something\nodd', requestId: 'r-1', count: 2 });
});

test('the route name never holds the real ID or search words', () => {
  assert.equal(routeName({ route: { path: '/:id/fingerprints' }, originalUrl: '/api/employees/6b368cf470626275a92784c3/fingerprints?x=ada' }), '/api/employees/:id/fingerprints');
  assert.equal(routeName({ route: { path: '/' }, originalUrl: '/api/employees?q=ada' }), '/api/employees');
  assert.equal(routeName({ originalUrl: '/ada@acme.ng' }), '(no route)');
});
