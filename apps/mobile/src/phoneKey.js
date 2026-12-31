import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { publicKeyFor, toHex } from './proof.js';

// The key is kept in the phone's secure storage and can only be read after a fingerprint or face check.
// It has its own store name because keys that need a check cannot share one with keys that do not.
const nameFor = (userId) => `clockam.phonekey.${userId}`;
const locked = (prompt) => ({ keychainService: 'clockam-phone-key', requireAuthentication: true, authenticationPrompt: prompt, keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });

export function assertCanCheck() {
  if (!SecureStore.canUseBiometricAuthentication()) throw new Error('Set up a fingerprint or face unlock in your phone settings, then try again.');
}

// Makes a new key, saves it on the phone, and returns only the public half.
export async function createPhoneKey(userId) {
  assertCanCheck();
  const seedHex = toHex(await Crypto.getRandomBytesAsync(32));
  await SecureStore.setItemAsync(nameFor(userId), seedHex, locked('Confirm it is you to set up this phone'));
  return publicKeyFor(seedHex);
}

// Shows the fingerprint or face prompt. Adding a finger or face to the phone makes the phone throw the old key away.
export async function readPhoneKey(userId, prompt) {
  assertCanCheck();
  const seedHex = await SecureStore.getItemAsync(nameFor(userId), locked(prompt));
  if (!seedHex) throw new Error('This phone is not the one set up for you, or its fingerprints or face changed. Ask your admin to press Reset prints, then set up this phone again.');
  return seedHex;
}
