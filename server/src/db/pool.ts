import pg from 'pg';

/** Opens a small pool of database connections. Nothing connects until the first query. */
export function createPool(): pg.Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. See .env.example.');
  }

  const ca = process.env.DATABASE_CA_CERT;
  const pool = new pg.Pool({
    connectionString,
    ssl: ca ? { ca } : undefined,
    max: 5,
    connectionTimeoutMillis: 5_000,
  });

  // Without this, a dropped idle connection would crash the whole server.
  pool.on('error', (error) => console.error('Database connection lost:', error.message));
  return pool;
}
