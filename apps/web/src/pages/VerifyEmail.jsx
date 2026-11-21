import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import Logo from '../components/Logo.jsx';

// Opened from the confirmation email. Confirms the address, then points to sign-in with the Workplace ID.
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [state, setState] = useState(token ? 'working' : 'missing');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    api('/auth/verify-email', { method: 'POST', body: { token }, auth: false })
      .then((r) => { setResult(r); setState('done'); })
      .catch((e) => { setError(e.message); setState('failed'); });
  }, [token]);

  return (
    <div className="auth-page">
      <div className="card auth-card">
        <Link to="/" className="back-home">← Back to home</Link>
        <Logo size={150} />
        <h2>Confirm your email</h2>
        {state === 'working' && <p role="status">Confirming…</p>}
        {state === 'missing' && <p className="error">This link is missing its code. Open the link from your email again.</p>}
        {state === 'failed' && <p className="error" role="alert">{error}</p>}
        {state === 'done' && (
          <>
            <p role="status">{result.message}</p>
            {result.workplaceId && <p>Your Workplace ID is <strong>{result.workplaceId}</strong>.</p>}
            <Link className="btn" to="/login">Sign in</Link>
          </>
        )}
        {(state === 'failed' || state === 'missing') && <p className="muted"><Link to="/login">Go to sign in</Link> to ask for a new link.</p>}
      </div>
    </div>
  );
}
