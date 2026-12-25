import { createApp } from './app.ts';
import { createPool } from './db/pool.ts';

const port = Number(process.env.PORT ?? 3000);
const pool = createPool();
const server = createApp(pool).listen(port, (error) => {
  if (error) throw error;
  console.log(`Krikbuzz Live is listening on port ${port}`);
});

// The host sends SIGTERM before it replaces this copy with a new one.
process.on('SIGTERM', () => {
  server.close(() => void pool.end());
});
