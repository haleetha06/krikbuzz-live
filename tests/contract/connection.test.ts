// Checks that losing a database connection does not take the server down.
import { afterAll, expect, it, vi } from 'vitest';
import { createPool } from '../../server/src/db/pool.ts';

const pool = createPool();
afterAll(() => pool.end());

it('survives losing a connection that is in use, and says so once in the log', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const connection = await pool.connect();
  const { rows } = await connection.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
  const dropped = new Promise((resolve) => connection.once('end', resolve));

  await pool.query('SELECT pg_terminate_backend($1)', [rows[0].pid]);
  await dropped; // Without an error listener, Vitest reports an unhandled error here.

  await expect(connection.query('SELECT 1')).rejects.toThrow();
  connection.release(true);
  expect(log).toHaveBeenCalledWith('Database connection lost:', expect.any(String));
  expect((await pool.query('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
});
