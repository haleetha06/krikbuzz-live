// Plays one ball every few seconds, forever.
import { setTimeout as wait } from 'node:timers/promises';
import type pg from 'pg';
import type { BallStore } from '../db/balls.ts';
import type { MatchHub } from '../realtime/hub.ts';

/** How often to ask for the lock. Short, so a deploy leaves no long gap between balls. */
const LOCK_RETRY_MS = 200;
const ERROR_RETRY_MS = 1_000;

interface LoopOptions {
  pool: pg.Pool;
  store: BallStore;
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
  while (!stopping.aborted) {
    try {
      await playWhileLocked(options, stopping);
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
  const { pool, store, hub, ballIntervalMs } = options;
  const lock = await pool.connect();
  let lockLost = false;
  lock.on('error', () => {
    lockLost = true;
  });

  try {
    const { rows } = await lock.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
      [`match loop: ${hub.matchId}`],
    );
    // Even without the lock, pass on what the other copy has saved to our own fans.
    await hub.catchUpWithDatabase();
    if (!rows[0].locked) return;

    let nextBallAt = Date.now();
    while (!stopping.aborted && !lockLost) {
      hub.publish(await store.playNext(hub.matchId, lock));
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

/** Waits, but returns early when the server is stopping. */
async function pause(ms: number, stopping: AbortSignal): Promise<void> {
  await wait(ms, undefined, { signal: stopping }).catch(() => undefined);
}
