import { useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator } from 'react-native';
import { api } from '../api.js';
import { friendlyError } from '../logic.js';
import { createPhoneKey } from '../phoneKey.js';
import { c } from '../theme.js';

// Shown the first time someone clocks in from this phone. The password proves the phone is being set up by its owner.
export default function PhoneSetup({ token, userId, onDone, onCancel, onSignOut }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setError('');
    setBusy(true);
    try {
      const publicKey = await createPhoneKey(userId);
      await api('/attendance/phone/setup', { method: 'POST', token, body: { password, publicKey } });
      onDone();
    } catch (e) {
      if (e.status === 401) return onSignOut();
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const off = busy || !password;
  return (
    <View style={{ margin: 24, padding: 16, borderWidth: 1, borderColor: c.line, borderRadius: 14 }}>
      <Text accessibilityRole="header" style={{ fontWeight: '700', fontSize: 18, color: c.ink }}>Set up this phone</Text>
      <Text style={{ color: c.mute, marginTop: 6 }}>You do this once. Type your ClockAm password, then confirm with your fingerprint or face. Your fingerprint and face stay on this phone.</Text>
      <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} accessibilityLabel="ClockAm password" placeholder="ClockAm password" placeholderTextColor={c.mute} style={{ borderWidth: 1, borderColor: c.line, borderRadius: 8, padding: 12, fontSize: 16, marginTop: 14, color: c.ink }} />
      {!!error && <Text accessibilityLiveRegion="polite" style={{ color: c.red, marginTop: 10 }}>{error}</Text>}
      <Pressable onPress={submit} disabled={off} accessibilityRole="button" style={{ backgroundColor: c.red, opacity: off ? 0.6 : 1, borderRadius: 10, padding: 14, alignItems: 'center', marginTop: 14 }}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Set up this phone</Text>}
      </Pressable>
      <Pressable onPress={onCancel} disabled={busy} accessibilityRole="button" style={{ padding: 12, alignItems: 'center' }}>
        <Text style={{ color: c.mute, fontWeight: '600' }}>Not now</Text>
      </Pressable>
    </View>
  );
}
