import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Logo from '../components/Logo.jsx';
import { ORG_TYPES } from '../orgTypes.js';
import PasswordInput from '../components/PasswordInput.jsx';

export default function RegisterOrg() {
  const [form, setForm] = useState({ organizationName: '', name: '', email: '', password: '', timezone: 'Africa/Lagos', type: '' });
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      const r = await api('/auth/register-org', { method: 'POST', body: form, auth: false });
      if (r.verifyEmail) return setSent(r);
      signIn(r);
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    }
  }

  if (sent) {
    return (
      <div className="auth-page">
        <div className="card auth-card">
          <Logo size={150} />
          <h2>Check your email</h2>
          <p role="status">We sent a confirmation link to <strong>{sent.email}</strong>. Open it to finish creating your workplace. It expires in 24 hours.</p>
          <p>Your Workplace ID is <strong>{sent.workplaceId}</strong>. You will type it when you sign in.</p>
          <p className="muted">No email? Check spam, then <Link to="/login">sign in</Link> to ask for a new link.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={submit}>
        <Link to="/" className="back-home">← Back to home</Link>
        <Logo size={150} />
        <h2>Create your account</h2>
        <label>Choose type of workplace
          <select value={form.type} onChange={set('type')} required>
            <option value="" disabled>Choose…</option>
            {ORG_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}: {t.hint}</option>)}
          </select>
        </label>
        <label>Name of your workplace<input value={form.organizationName} onChange={set('organizationName')} required /></label>
        <label>Your name<input value={form.name} onChange={set('name')} required /></label>
        <label>Email<input type="email" value={form.email} onChange={set('email')} required /></label>
        <label>Password (8+ characters)<PasswordInput minLength={8} value={form.password} onChange={set('password')} required /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn">Create workplace</button>
        <p className="muted">Already registered? <Link to="/login">Sign in</Link></p>
      </form>
    </div>
  );
}
