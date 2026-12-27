// Plays one ball every few seconds, forever.
import { setTimeout as wait } from 'node:timers/promises';
import type pg from 'pg';
import type { MatchHub } from '../realtime/hub.ts';

/** How often to ask for the lock. Short, so a deploy leaves no long gap between balls. */
const LOCK_RETRY_MS = 200;
const ERROR_RETRY_MS = 1_000;
/** Whoever holds the lock and plays no ball for this long is stuck. A healthy one needs 2.5 seconds. */
const STUCK_MS = 6_000;

interface LoopOptions {
  pool: pg.Pool;
  hub: MatchHub;
  ballIntervalMs: number;
}

/** Starts the match. The returned function stops it and resolves once it has stopped. */
export function startMatchLoop(options: LoopOptions): () => Promise<void> {
  const stopping = new AbortController();
  const finished = run(options, stopping.signal);
  return async () => {
    stopping.abort();
    await finished;
  };
}

async function run(options: LoopOptions, stopping: AbortSignal): Promise<void> {
  const { pool, hub } = options;
  let newestSeq = hub.recent.lastSeq;
  let newestAt = Date.now();
  while (!stopping.aborted) {
    try {
      await playWhileLocked(options, stopping);
      if (hub.recent.lastSeq !== newestSeq) {
        newestSeq = hub.recent.lastSeq;
        newestAt = Date.now();
      } else if (Date.now() - newestAt > STUCK_MS) {
        await freeStuckLock(pool, hub.matchId);
        newestAt = Date.now();
      }
      await pause(LOCK_RETRY_MS, stopping);
    } catch (error) {
      if (stopping.aborted) return;
      console.error('Match loop stopped, trying again:', error);
      await pause(ERROR_RETRY_MS, stopping);
    }
  }
}

/**
 * During a deploy two copies of the server overlap. Only the one that holds this
 * database lock plays balls. Postgres frees the lock if that copy crashes.
 */
async function playWhileLocked(options: LoopOptions, stopping: AbortSignal): Promise<void> {
  const { pool, hub, ballIntervalMs } = options;
  const lock = await pool.connect();
  let lockLost = false;
  lock.on('error', () => {
    lockLost = true;
  });

  try {
    const { rows } = await lock.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
      [lockName(hub.matchId)],
    );
    // Even without the lock, pass on what the other copy has saved to our own fans.
    await hub.catchUpWithDatabase();
    if (!rows[0].locked) return;

    let nextBallAt = Date.now();
    while (!stopping.aborted && !lockLost) {
      await hub.playNext(lock);
      // Counting from the planned time, not from now, stops small delays adding up.
      const now = Date.now();
      nextBallAt = Math.max(nextBallAt + ballIntervalMs, now);
      await pause(nextBallAt - now, stopping);
    }
  } finally {
    // Closing the connection frees the lock at once.
    lock.release(true);
  }
}

/**
 * If the network drops without a word, Postgres can keep our old connection, and the lock with
 * it, for many minutes. No copy could play a ball in that time, so end that old connection.
 */
async function freeStuckLock(pool: pg.Pool, matchId: string): Promise<void> {
  const { rowCount } = await pool.query(
    `SELECT pg_terminate_backend(pid) FROM pg_locks
     WHERE locktype = 'advisory' AND granted AND objsubid = 1
       AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
       AND (classid::bigint << 32 | objid::bigint) = hashtext($1)`,
    [lockName(matchId)],
  );
  if (rowCount) console.error('No ball for a while, so a stuck connection was closed');
}

const lockName = (matchId: string) => `match loop: ${matchId}`;

/** Waits, but returns early when the server is stopping. */
async function pause(ms: number, stopping: AbortSignal): Promise<void> {
  await wait(ms, undefined, { signal: stopping }).catch(() => undefined);
}
