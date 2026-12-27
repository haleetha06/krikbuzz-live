import { Gemini } from './ai/gemini.ts';
import { ensureAdmin } from './auth/admin.ts';
import { Mailer } from './auth/mailer.ts';
import { createPool, waitForDatabase } from './db/pool.ts';
import { UserStore } from './db/users.ts';
import { startServer } from './server.ts';

const pool = createPool();
await waitForDatabase(pool);
await ensureAdmin(new UserStore(pool), process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);

const geminiKey = process.env.GEMINI_API_KEY;
if (!geminiKey) console.log('No GEMINI_API_KEY, so the app uses its own lines, word lists and keywords');

const { EMAIL_SCRIPT_URL: emailUrl, EMAIL_SCRIPT_SECRET: emailSecret } = process.env;
const mailer = emailUrl && emailSecret ? new Mailer(emailUrl, emailSecret) : undefined;
if (!mailer) console.log('No email script is set up, so the app does not offer "Forgot password?"');

const server = await startServer({
  pool,
  port: Number(process.env.PORT ?? 3000),
  // The brief allows 3 seconds between balls. This leaves room for small delays.
  ballIntervalMs: Number(process.env.BALL_INTERVAL_MS ?? 2_500),
  jwtSecret: process.env.JWT_SECRET ?? '',
  gemini: geminiKey ? new Gemini(geminiKey) : undefined,
  mailer,
  // Render sets this to the app's own address.
  appUrl: process.env.RENDER_EXTERNAL_URL,
});
console.log(`Krikbuzz Live is listening on port ${server.port}`);

// The host sends SIGTERM before it replaces this copy with a new one.
process.once('SIGTERM', async () => {
  await server.stop();
  await pool.end();
});
