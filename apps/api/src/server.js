import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { sweepAll } from './services/autoclockout.service.js';

try {
  await connectDB();
  app.listen(env.PORT, () => console.log(`ClockAm API running on port ${env.PORT}`));
  if (env.allowUnverifiedMobileClock) console.warn('WARNING: ALLOW_UNVERIFIED_MOBILE_CLOCK is on. Phones that are not set up can clock in without a checked fingerprint.');
  setInterval(() => sweepAll().catch((e) => console.error('auto clock-out sweep failed:', e.message)), 10 * 60 * 1000).unref();
} catch (err) {
  console.error('Failed to start server:', err);
  process.exit(1);
}
