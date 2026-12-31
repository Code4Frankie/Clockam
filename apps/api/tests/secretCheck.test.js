import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { weakSecret } from '../src/utils/secretCheck.js';

const example = /^JWT_SECRET=(.+)$/m.exec(readFileSync(new URL('../.env.example', import.meta.url), 'utf8'))[1];
const start = (NODE_ENV, JWT_SECRET) =>
  spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(new URL('../src/config/env.js', import.meta.url).href)})`], {
    cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8',
    env: { ...process.env, NODE_ENV, JWT_SECRET, MONGODB_URI: 'mongodb://127.0.0.1/none' },
  });

test('example and simple secrets are spotted, random ones are fine', () => {
  assert.ok(weakSecret(example));
  assert.ok(weakSecret('aaaaaaaaaaaaaaaaaaaaaaaa'));
  for (let i = 0; i < 200; i++) assert.equal(weakSecret(randomBytes(32).toString('base64')), null);
});

test('production refuses the example secret, and the message does not print it', () => {
  const r = start('production', example);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /JWT_SECRET is still an example value/);
  assert.ok(!r.stderr.includes(example));
  assert.equal(start('production', randomBytes(32).toString('base64')).status, 0);
  assert.equal(start('development', example).status, 0);
});
