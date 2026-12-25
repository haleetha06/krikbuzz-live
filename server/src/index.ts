import { createPool } from './db/pool.ts';
import { startServer } from './server.ts';

const pool = createPool();
const server = await startServer({
  pool,
  port: Number(process.env.PORT ?? 3000),
  // The brief allows 3 seconds between balls. This leaves room for small delays.
  ballIntervalMs: Number(process.env.BALL_INTERVAL_MS ?? 2_500),
});
console.log(`Krikbuzz Live is listening on port ${server.port}`);

// The host sends SIGTERM before it replaces this copy with a new one.
process.once('SIGTERM', async () => {
  await server.stop();
  await pool.end();
});
