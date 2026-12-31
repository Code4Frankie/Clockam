import test from 'node:test';
import assert from 'node:assert/strict';
import { proofMessage, signatureOk } from '../src/utils/phoneProof.js';

// The same values are checked in apps/mobile/tests/proof.test.js, so the phone and the server cannot drift apart.
const publicKey = 'ea4a6c63e29c520abef5507b132ec5f9954776aebebe7b92421eea691446d22c';
const signature = '756e0b80604dc307ef7a0401f334ab9994840be02e22fd58dda4108b3f1afcc18a0b2c0bf0308d892da7417b0913a4d21f8452dea69a7104a6379fadc94b240d';
const base = { action: 'clock', challenge: 'test-challenge-0123456789', location: { lat: 6.5244, lng: 3.3792 } };

test('a signature made by the mobile app is accepted', () => {
  assert.equal(signatureOk({ publicKey, signature, message: proofMessage(base) }), true);
});

test('changing the action, challenge or location breaks the signature', () => {
  for (const change of [{ action: 'break' }, { challenge: 'other-challenge-0123456789' }, { location: { lat: 6.6, lng: 3.3792 } }, { location: undefined }]) {
    assert.equal(signatureOk({ publicKey, signature, message: proofMessage({ ...base, ...change }) }), false);
  }
  assert.equal(signatureOk({ publicKey: 'zz', signature, message: 'x' }), false);
});
