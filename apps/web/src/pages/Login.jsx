import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Logo from '../components/Logo.jsx';
import PasswordInput from '../components/PasswordInput.jsx';

export default function Login() {
  const [form, setForm] = useState({ orgSlug: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resent, setResent] = useState('');
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(''); setResent(''); setUnconfirmed(false);
    try {
      signIn(await api('/auth/login', { method: 'POST', body: form, auth: false }));
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
      setUnconfirmed(err.details?.code === 'EMAIL_UNVERIFIED');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setResent('');
    try { setResent((await api('/auth/resend-verification', { method: 'POST', body: { orgSlug: form.orgSlug, email: form.email }, auth: false })).message); }
    catch (err) { setError(err.message); }
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={submit}>
        <Link to="/" className="back-home">← Back to home</Link>
        <Logo size={150} />
        <h2>Sign in</h2>
        <label>Workplace ID<input value={form.orgSlug} onChange={set('orgSlug')} placeholder="e.g. frankiecode" required /><small className="muted">The short name made when your workplace was registered. The owner can see it at the bottom of the menu.</small></label>
        <label>Email<input type="email" value={form.email} onChange={set('email')} required /></label>
        <label>Password<PasswordInput value={form.password} onChange={set('password')} required /></label>
        {error && <p className="error">{error}</p>}
        {unconfirmed && <p><button type="button" className="btn ghost small" onClick={resend}>Send a new link</button></p>}
        {resent && <p role="status">{resent}</p>}
        <button className="btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="muted"><Link to="/forgot-password">Forgot your password?</Link> · <Link to="/forgot-workplace">Forgot your Workplace ID?</Link></p>
        <p className="muted">New workplace? <Link to="/register">Create one</Link></p>
      </form>
    </div>
  );
}
