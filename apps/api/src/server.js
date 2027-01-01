import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { sweepAll } from './services/autoclockout.service.js';
import { log } from './utils/logger.js';

try {
  await connectDB();
  app.listen(env.PORT, () => log.info('ClockAm API running', { port: env.PORT }));
  if (env.allowUnverifiedMobileClock) log.warn('ALLOW_UNVERIFIED_MOBILE_CLOCK is on. Phones that are not set up can clock in without a checked fingerprint.');
  setInterval(() => sweepAll().catch((e) => log.error('auto clock-out sweep failed', { err: e })), 10 * 60 * 1000).unref();
} catch (err) {
  log.error('failed to start', { err });
  process.exit(1);
}
