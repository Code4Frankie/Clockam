import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';

const LABELS = {
  login_ok: 'Signed in', login_failed: 'Failed sign-in', login_blocked: 'Sign-in blocked', org_registered: 'Workplace created',
  email_verified: 'Email confirmed', invite_sent: 'Invitation sent', invite_accepted: 'Invitation accepted', password_reset: 'Password reset by email',
  password_set_by_admin: 'Password set by an admin', employee_added: 'Person added', access_denied: 'Access denied',
  workplace_suspended: 'Workplace suspended', workplace_reinstated: 'Workplace reinstated', trial_extended: 'Trial extended',
  package_assigned: 'Package assigned', billing_waived: 'Billing waiver changed', package_subscribed: 'Package chosen', payment_received: 'Payment received', billing_switched: 'Payments switched on or off',
  login_paused: 'Account paused after wrong passwords',
  role_changed: 'Role changed',
  employee_updated: "Person's details changed",
  employee_disabled: 'Account disabled',
  employee_enabled: 'Account enabled',
  fingerprint_added: 'Fingerprint added',
  fingerprints_cleared: 'Fingerprints reset',
  phone_app_added: 'Phone set up in the app',
  device_added: 'Scanner added',
  device_disabled: 'Scanner switched off',
  device_enabled: 'Scanner switched on',
  scanner_linked: 'Person linked to a scanner',
  settings_changed: 'Workplace settings changed',
  students_imported: 'Students imported',
  student_code_issued: 'Student set-up code issued',
  data_exported: 'Data exported',
};
const when = (d) => new Date(d).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });

// Read-only list of recent security events, for Frankiecode staff.
export default function AdminSecurity() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [type, setType] = useState('');
  const [problems, setProblems] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const q = new URLSearchParams();
    if (type) q.set('type', type);
    if (problems) q.set('problems', '1');
    api(`/platform/security-events?${q}`).then(setData).catch((e) => setError(e.message));
  }, [type, problems]);
  useEffect(() => { load(); }, [load]);

  if (!user.isPlatformAdmin) return <Navigate to="/dashboard" replace />;
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="center">Loading…</p>;
  const s = data.summary;

  return (
    <>
      <h1>Security log</h1>
      <p className="muted">Sign-ins, failed attempts, blocked access and admin actions. Entries show time, action, people and internet address. They never hold passwords or attendance records, and are deleted after 180 days.</p>

      <div className="card">
        <h2>Last 24 hours</h2>
        <p>Failed sign-ins: <strong>{s.failedLogins}</strong> · Access denied: <strong>{s.accessDenied}</strong> · Sign-ins blocked: <strong>{s.blocked}</strong></p>
        {s.suspicious.length > 0 && (
          <p className="warn">Many failed sign-ins from: {s.suspicious.map((x) => `${x.ip} (${x.count})`).join(', ')}</p>
        )}
      </div>

      <div className="card row">
        <label>Show
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Everything</option>
            {Object.entries(LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={problems} onChange={(e) => setProblems(e.target.checked)} /> Only failed or denied</label>
        <button className="btn small ghost" onClick={load}>Refresh</button>
      </div>

      <div className="card">
        {data.events.length === 0 ? <p className="muted">Nothing recorded yet.</p> : (
          <table>
            <thead><tr><th>When</th><th>What</th><th>Workplace</th><th>Who</th><th>Details</th><th>Address</th></tr></thead>
            <tbody>
              {data.events.map((e) => (
                <tr key={e.id}>
                  <td>{when(e.createdAt)}</td>
                  <td><span className={`pill ${e.ok ? '' : 'high'}`}>{LABELS[e.type] || e.type}</span></td>
                  <td>{e.workplace ? <>{e.workplace.name}<br /><small className="muted">{e.workplace.workplaceId}</small></> : '—'}</td>
                  <td>{e.actor ? <>{e.actor.name}<br /><small className="muted">{e.actor.role}</small></> : '—'}{e.target && <><br /><small className="muted">for {e.target.name}</small></>}</td>
                  <td>{e.detail || '—'}</td>
                  <td>{e.ip || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
