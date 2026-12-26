// Brings the database up to date: runs each file in server/migrations once, in name order.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createPool, waitForDatabase } from './pool.ts';

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../../migrations');
/** Any fixed number works, as long as every copy of this script uses the same one. */
const MIGRATION_LOCK = 20261226;

// Postgres does the timing here (lock_timeout below), because a big change may need a while.
const pool = createPool({ queryTimeoutMs: 0 });
await waitForDatabase(pool);
const client = await pool.connect();

try {
  // One transaction for everything: if any file fails, the database stays as it was.
  await client.query('BEGIN');
  // Waiting forever would keep the site down with no message. After a minute, fail instead,
  // so the reason is in the log and the host starts the app again.
  await client.query("SET LOCAL lock_timeout = '60s'");
  // During a deploy two copies can start together. The second one waits here.
  // Postgres frees this kind of lock by itself when the transaction ends.
  await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name   text PRIMARY KEY,
      run_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
  const alreadyRun = new Set(rows.map((row) => row.name));
  const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort();
  const newFiles = files.filter((file) => !alreadyRun.has(file));

  for (const file of newFiles) {
    try {
      await client.query(await readFile(path.join(MIGRATIONS_DIR, file), 'utf8'));
    } catch (error) {
      throw new Error(`${file} failed, so none of the new files were kept`, { cause: error });
    }
    await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
  }
  await client.query('COMMIT');
  console.log(`Database is up to date. New files run: ${newFiles.join(', ') || 'none'}`);
} finally {
  // After an error, closing the connection undoes the unfinished transaction.
  client.release(true);
  await pool.end();
}
