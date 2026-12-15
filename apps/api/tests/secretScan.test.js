import test from 'node:test';
import assert from 'node:assert/strict';
import { findSecrets } from '../../../scripts/secret-scan.mjs';

test('catches real-looking keys and connection strings', () => {
  assert.equal(findSecrets('PAYSTACK_SECRET_KEY=sk_live_abcdefghijklmnop1234').length, 1);
  assert.equal(findSecrets('const k = "re_abcdefghijklmnopqrstuv";').length, 1);
  assert.equal(findSecrets('MONGODB_URI=mongodb+srv://frank:Hunter2pass@cluster0.abc.mongodb.net/clockam').length, 1);
  assert.equal(findSecrets('-----BEGIN PRIVATE KEY-----').length, 1);
});

test('ignores placeholders and ordinary text', () => {
  assert.equal(findSecrets('MONGODB_URI=mongodb+srv://<user>:<password>@cluster0.example.net/clockam').length, 0);
  assert.equal(findSecrets('PAYSTACK_SECRET_KEY=sk_live_xxx').length, 0);
  assert.equal(findSecrets('JWT_SECRET=change-me').length, 0);
  assert.equal(findSecrets('Keep the Paystack key on Render only.').length, 0);
});
