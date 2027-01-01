/* global document, window -- used inside the page */
// Opens the built site in a real browser, with the live security headers, against the real API and a throw-away database.
// Needs: npm run build -w apps/web with VITE_API_URL=https://clockam.onrender.com/api, TEST_MONGODB_URI, and Chromium (npx playwright install chromium).
// Nothing reaches the live API: calls to it are answered by the copy started here.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PASSWORD, PLATFORM, startApi } from '../../../api/tests/integration/helpers.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const dist = path.join(root, 'dist');
const LIVE_API = 'https://clockam.onrender.com';
const headers = JSON.parse(readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers.find((h) => h.source === '/(.*)').headers;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

// Serves the build the way Vercel does: a real file if there is one, otherwise app.html.
const web = createServer((req, res) => {
  const wanted = path.join(dist, path.normalize(new URL(req.url, 'http://x').pathname));
  const file = [wanted, path.join(wanted, 'index.html'), `${wanted}.html`].find((f) => f.startsWith(dist) && existsSync(f) && statSync(f).isFile()) ?? path.join(dist, 'app.html');
  for (const { key, value } of headers) res.setHeader(key, value);
  res.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream');
  res.end(readFileSync(file));
});
await new Promise((r) => web.listen(0, 'localhost', r));
const site = `http://localhost:${web.address().port}`;
Object.assign(process.env, { CORS_ORIGINS: site, WEBAUTHN_ORIGIN: site, WEBAUTHN_RP_ID: 'localhost' });
const api = await startApi('browser');
const { Organization } = await import('../../../api/src/models/Organization.js');
const { Course } = await import('../../../api/src/models/Course.js');
const org = await Organization.create({ name: 'Browser School', slug: 'browser-school', type: 'school' });
const owner = await api.person(org._id, 'owner', 'OWN-1', { _id: PLATFORM });
const course = await Course.create({ organization: org._id, createdBy: owner._id, code: 'CSC101', title: 'Computing' });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`${page.url()}: ${e.message}`));
page.on('console', (m) => { if (/content security policy|permissions policy/i.test(m.text())) problems.push(`${page.url()}: ${m.text()}`); });
await page.route((url) => url.origin !== site, async (route) => {
  const url = new URL(route.request().url());
  if (url.origin === LIVE_API) return route.fulfill({ response: await route.fetch({ url: api.base + url.pathname + url.search }) });
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
  problems.push(`unexpected call to ${url.origin}`);
  return route.abort();
});
after(async () => { await browser.close(); web.close(); web.closeAllConnections(); await api.stop(); });

const visit = async (p) => {
  await page.goto(site + p, { waitUntil: 'networkidle' });
  assert.ok((await page.locator('body').innerText()).trim().length > 20, `${p} is blank`);
};
const clean = () => { assert.deepEqual(problems, []); };

test('public pages open with the security policy on', async () => {
  for (const p of ['/', '/features', '/how-it-works', '/where-it-fits', '/faq', '/privacy', '/terms', '/register', '/login', '/forgot-password', '/forgot-workplace', '/reset-password', '/accept-invite', '/verify-email', '/enrol', '/kiosk/browser-school', `/attend/${'b'.repeat(24)}`]) await visit(p);
  clean();
});

test('the policy really is on: an injected script does not run', async () => {
  await visit('/login');
  const ran = await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.injected = true'; document.body.append(s); return !!window.injected; });
  assert.equal(ran, false);
  assert.equal(problems.length, 1);
  problems.length = 0;
});

test('sign in, open every page, add a fingerprint and clock in at the kiosk', async () => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await visit('/login');
  await page.getByLabel('Workplace ID').fill('browser-school');
  await page.getByLabel('Email').fill(owner.email);
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/dashboard');
  for (const p of ['/dashboard', '/employees', '/devices', '/reports', '/classes', '/courses', `/courses/${course._id}`, '/students', '/review', '/edit-attendance', '/corrections', '/settings', '/billing', '/admin/workplaces', `/admin/workplaces/${org._id}`, '/admin/billing', '/admin/seo', '/me']) {
    await visit(p);
    assert.equal(new URL(page.url()).pathname, p);
  }
  await page.getByRole('button', { name: 'Enrol fingerprint' }).click();
  await page.getByText('Fingerprint enrolled.').waitFor({ timeout: 10_000 });
  await visit('/kiosk/browser-school');
  await page.getByLabel('Staff ID').fill('OWN-1');
  await page.getByRole('button', { name: 'Clock in / out' }).click();
  await page.getByRole('heading', { name: /^Clocked in/ }).waitFor({ timeout: 15_000 });
  clean();
});
