import type pg from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitForDatabase } from '../../server/src/db/pool.ts';

/** A stand-in database that refuses the first few queries. */
function databaseRefusing(times: number) {
  const query = vi.fn(async () => {
    if (query.mock.calls.length <= times) throw new Error('refused');
  });
  return { query, pool: { query } as unknown as pg.Pool };
}

describe('waitForDatabase', () => {
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => vi.restoreAllMocks());

  it('keeps trying until the database answers', async () => {
    const { query, pool } = databaseRefusing(2);
    await waitForDatabase(pool, { tries: 5, pauseMs: 1 });
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('gives up with the real error after the last try', async () => {
    const { query, pool } = databaseRefusing(99);
    await expect(waitForDatabase(pool, { tries: 3, pauseMs: 1 })).rejects.toThrow('refused');
    expect(query).toHaveBeenCalledTimes(3);
  });
});
