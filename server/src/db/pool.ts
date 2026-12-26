import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

type Environment = Record<string, string | undefined>;

/**
 * Reads the database settings. A database on another machine must have a certificate, which
 * makes the connection encrypted and proves we are talking to the real database.
 */
export function readDatabaseConfig(env: Environment): pg.PoolConfig {
  const connectionString = env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. See .env.example.');
  }

  const address = new URL(connectionString);
  if (LOCAL_HOSTS.includes(address.hostname)) return { connectionString };

  const ca = env.DATABASE_CA_CERT;
  if (!ca) {
    throw new Error('DATABASE_CA_CERT is needed for a database on another machine. See README.md.');
  }
  // Settings such as ?sslmode=disable in the address would override the certificate check.
  address.search = '';
  return { connectionString: address.href, ssl: { ca } };
}

/**
 * Opens a small pool of database connections. Nothing connects until the first query.
 * By default it gives up on a query after 10 seconds, in case the connection has gone silent,
 * so the match can carry on with a new one.
 */
export function createPool({ queryTimeoutMs = 10_000 } = {}): pg.Pool {
  const pool = new pg.Pool({
    ...readDatabaseConfig(process.env),
    max: 5,
    connectionTimeoutMillis: 5_000,
    query_timeout: queryTimeoutMs,
  });

  // Without these, a dropped connection would crash the whole server. The first one hears about
  // every connection. The pool repeats it for the ones not in use, so the second stays quiet.
  pool.on('connect', (client) => {
    client.on('error', (error) => console.error('Database connection lost:', error.message));
  });
  pool.on('error', () => undefined);
  return pool;
}

/**
 * Waits until the database answers. When the app wakes from sleep, the database may refuse the
 * first tries, and stopping there would leave the site down. It gives up after about a minute.
 */
export async function waitForDatabase(
  pool: Pick<pg.Pool, 'query'>,
  { tries = 20, pauseMs = 3_000 } = {},
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (error) {
      if (attempt >= tries) throw error;
      console.error(`Database not ready, try ${attempt} of ${tries}:`, error);
      await wait(pauseMs);
    }
  }
}
