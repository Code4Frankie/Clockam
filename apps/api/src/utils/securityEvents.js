// Pure helpers for the security log. Kept free of the database so they can be tested on their own.
export const EVENT_TYPES = [
  'login_ok', 'login_failed', 'login_blocked', 'org_registered',
  'email_verified', 'invite_sent', 'invite_accepted', 'password_reset', 'password_set_by_admin',
  'employee_added', 'access_denied',
  'workplace_suspended', 'workplace_reinstated', 'trial_extended', 'package_assigned', 'billing_waived', 'package_subscribed', 'payment_received', 'billing_switched',
  'login_paused', 'role_changed', 'employee_updated', 'employee_disabled', 'employee_enabled',
  'fingerprint_added', 'fingerprints_cleared', 'phone_app_added', 'device_added', 'device_disabled',
  'device_enabled', 'scanner_linked', 'settings_changed', 'students_imported', 'student_code_issued',
  'data_exported',
];

export const LABELS = {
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

const MAX_DETAIL = 200;
export const EVENT_DAYS = 180;

// Strips control characters and trims length so nothing a stranger types can break the log or its page.
// eslint-disable-next-line no-control-regex -- removing control characters is the point
export const cleanDetail = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_DETAIL);

// Returns the document to store, or null if the type is unknown.
export function buildEvent({ type, org, actor, target, detail, ok = true, ip }) {
  if (!EVENT_TYPES.includes(type)) return null;
  return {
    type,
    organization: org || undefined,
    actor: actor || undefined,
    ...(target && { target }),
    detail: cleanDetail(detail),
    ok: !!ok,
    ip: cleanDetail(ip).slice(0, 64),
  };
}

// Counts for the top of the page: the last 24 hours, and addresses with many failed sign-ins.
export function summarise(events, now = new Date()) {
  const since = now.getTime() - 24 * 3600 * 1000;
  const recent = events.filter((e) => new Date(e.createdAt).getTime() >= since);
  const failures = recent.filter((e) => e.type === 'login_failed');
  const perIp = new Map();
  for (const e of failures) if (e.ip) perIp.set(e.ip, (perIp.get(e.ip) || 0) + 1);
  return {
    failedLogins: failures.length,
    accessDenied: recent.filter((e) => e.type === 'access_denied').length,
    blocked: recent.filter((e) => e.type === 'login_blocked').length,
    suspicious: [...perIp.entries()].filter(([, n]) => n >= 5).map(([ip, count]) => ({ ip, count })).sort((a, b) => b.count - a.count),
  };
}
