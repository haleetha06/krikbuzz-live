// Brings the database up to date: runs each file in server/migrations once, in name order.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createPool } from './pool.ts';

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../../migrations');
/** Any fixed number works, as long as every copy of this script uses the same one. */
const MIGRATION_LOCK = 20261226;

// No time limit, because this may have to wait for another copy to finish its migrations.
const pool = createPool({ queryTimeoutMs: 0 });
const client = await pool.connect();

try {
  // During a deploy two copies can start together. The second one waits here.
  await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name   text PRIMARY KEY,
      run_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
  const alreadyRun = new Set(rows.map((row) => row.name));
  const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort();

  for (const file of files) {
    if (alreadyRun.has(file)) continue;
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');

    // All or nothing: a file that fails halfway leaves no trace.
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    console.log(`Ran ${file}`);
  }
  console.log('Database is up to date');
} finally {
  // Closing the connection also releases the lock.
  client.release(true);
  await pool.end();
}
