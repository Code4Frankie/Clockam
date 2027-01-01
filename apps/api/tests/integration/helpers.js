// Starts the real API against a throw-away database. Each test file uses a database of its own, so files can run at the same time.
import { randomBytes } from 'node:crypto';

export const hasDatabase = !!process.env.TEST_MONGODB_URI;
export const PLATFORM = 'aaaaaaaaaaaaaaaaaaaaaaaa';
export const PASSWORD = `Pass-${randomBytes(8).toString('hex')}`;

export async function startApi(name) {
  const given = process.env.TEST_MONGODB_URI;
  if (!/\/[\w-]+_test(\?|$)/.test(given)) throw new Error('TEST_MONGODB_URI must name a database ending in _test, because it is emptied');
  const uri = given.replace(/_test(\?|$)/, `_${name}_test$1`);
  Object.assign(process.env, {
    NODE_ENV: 'test', MONGODB_URI: uri, JWT_SECRET: randomBytes(32).toString('base64url'), PLATFORM_ADMIN_USER_IDS: PLATFORM,
    ALLOW_UNVERIFIED_MOBILE_CLOCK: 'false', ZKTECO_PUSH_ENABLED: 'false', MAIL_PROVIDER: 'none', BILLING_ENFORCED: 'false', ANTHROPIC_API_KEY: '',
  });
  const { default: mongoose } = await import('mongoose');
  const { default: bcrypt } = await import('bcryptjs');
  const { default: app } = await import('../../src/app.js');
  const { signToken } = await import('../../src/middleware/auth.js');
  const { User } = await import('../../src/models/User.js');
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const passwordHash = await bcrypt.hash(PASSWORD, 4); // quick on purpose: these tests are not about timing
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  return {
    app,
    base,
    person: (organization, role, name, extra = {}) => User.create({ organization, role, name, staffId: name, email: `${name}@example.test`, passwordHash, ...extra }),
    async call(method, path, { as, body, headers } = {}) {
      n += 1; // a new address each time, so rate limits do not get in the way
      const res = await fetch(base + path, {
        method,
        headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.8.${n >> 8}.${n & 255}`, ...(as && { authorization: `Bearer ${signToken(as)}` }), ...headers },
        body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* CSV or plain text */ }
      return { status: res.status, json, text, headers: res.headers };
    },
    async stop() {
      server.close();
      server.closeAllConnections();
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    },
  };
}

// Every address the running app answers, read from the app itself, so a new route cannot be forgotten.
export function routesOf(app) {
  const out = [];
  for (const layer of app._router.stack) {
    if (layer.route) for (const m of Object.keys(layer.route.methods)) out.push(`${m.toUpperCase()} ${layer.route.path}`);
    if (layer.name !== 'router') continue;
    const prefix = layer.regexp.source.replace(/^\^/, '').replace('\\/?(?=\\/|$)', '').replaceAll('\\/', '/');
    for (const { route } of layer.handle.stack) {
      if (route) for (const m of Object.keys(route.methods)) out.push(`${m.toUpperCase()} ${prefix}${route.path === '/' ? '' : route.path}`);
    }
  }
  return out;
}
