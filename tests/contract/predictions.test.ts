// Checks predictions and the leaderboard from the outside, against a real, migrated database.
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AuthResponse, LeaderboardEntry, Prediction } from '../../shared/api.ts';
import type { BallMessage } from '../../shared/messages.ts';
import { BUCKETS, endsInnings, endsOver, nextOver, pointsFor } from '../../shared/predictions.ts';
import { CommentaryBook } from '../../server/src/ai/commentary.ts';
import { SummaryBook } from '../../server/src/ai/summary.ts';
import { ensureAdmin } from '../../server/src/auth/admin.ts';
import { BallStore } from '../../server/src/db/balls.ts';
import { createPool } from '../../server/src/db/pool.ts';
import { scorePredictions } from '../../server/src/db/predictions.ts';
import { loadScripts } from '../../server/src/db/scripts.ts';
import { UserStore } from '../../server/src/db/users.ts';
import { startServer, type RunningServer } from '../../server/src/server.ts';
import { Fan } from './fan.ts';

const PASSWORD = 'cover-drive-4';
const pool = createPool();
const adminEmail = `${randomUUID()}@example.com`;
let server: RunningServer;
let admin: string;
let newest: BallMessage;

async function call(method: 'GET' | 'POST', path: string, token?: string, body?: unknown) {
  const response = await fetch(`http://localhost:${server.port}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function newFan() {
  const email = `${randomUUID()}@example.com`;
  const { body } = await call('POST', '/auth/signup', undefined, { email, password: PASSWORD, name: 'Asha' });
  const { token, user } = body as AuthResponse;
  return {
    id: user.id,
    predict: (prediction: unknown) => call('POST', '/matches/demo/predictions', token, prediction),
    predictions: async () =>
      (await call('GET', '/matches/demo/predictions', token)).body.predictions as Prediction[],
  };
}

const getLeaderboard = async () =>
  (await call('GET', '/matches/demo/leaderboard')).body.leaderboard as LeaderboardEntry[];

/** Plays balls until one matches, and returns every ball played. */
async function playUntil(isLast: (ball: BallMessage) => boolean): Promise<BallMessage[]> {
  const played: BallMessage[] = [];
  do {
    const { body } = await call('POST', '/matches/demo/simulate', admin, { balls: 1 });
    newest = body.balls[0];
    played.push(newest);
  } while (!isLast(newest));
  return played;
}

/** Stops just after an over that has another over after it, and returns that next one. */
async function finishOver() {
  await playUntil((ball) => endsOver(ball) && nextOver(ball) !== null);
  return nextOver(newest)!;
}

beforeAll(async () => {
  await ensureAdmin(new UserStore(pool), adminEmail, PASSWORD);
  // An hour between balls, so the match only moves when a test plays a ball.
  server = await startServer({
    pool,
    port: 0,
    ballIntervalMs: 3_600_000,
    jwtSecret: 'only-for-tests-not-a-real-secret-0000',
  });
  admin = (await call('POST', '/auth/login', undefined, { email: adminEmail, password: PASSWORD })).body.token;
});

afterAll(async () => {
  await server.stop();
  await pool.query('DELETE FROM users WHERE email = $1', [adminEmail]);
  await pool.end();
});

describe('POST /api/matches/:id/predictions', () => {
  it('needs a login, a real match and sensible values', async () => {
    const good = { innings: 2, over: 20, bucket: '6-10' };
    expect((await call('POST', '/matches/demo/predictions', undefined, good)).status).toBe(401);
    expect((await call('GET', '/matches/demo/predictions')).status).toBe(401);
    expect((await call('POST', '/matches/nope/predictions', admin, good)).status).toBe(404);

    const fan = await newFan();
    for (const wrong of [{ innings: 3 }, { over: 0 }, { over: 21 }, { over: 1.5 }, { bucket: '7' }]) {
      const { status, body } = await fan.predict({ ...good, ...wrong });
      expect(status).toBe(400);
      expect(Object.keys(body.fields)).toEqual(Object.keys(wrong));
    }
    expect((await fan.predict({})).status).toBe(400);
  });

  it('saves one prediction per fan per over, even when two are sent together', async () => {
    const next = await finishOver();
    const fan = await newFan();
    const results = await Promise.all(
      (['0-5', '11+'] as const).map((bucket) => fan.predict({ ...next, bucket })),
    );
    expect(results.map(({ status }) => status).toSorted()).toEqual([201, 409]);
    const saved = results.find(({ status }) => status === 201)!.body.prediction;
    expect(saved).toEqual({
      matchId: 'demo', run: newest.run, ...next, bucket: saved.bucket,
      status: 'pending', overRuns: null, points: null,
    });
    expect((await fan.predict({ ...next, bucket: '6-10' })).status).toBe(409);
    expect(await fan.predictions()).toEqual([saved]);
  });

  it('closes an over when its first ball is played', async () => {
    const next = await finishOver();
    const [early, late] = [await newFan(), await newFan()];
    expect((await early.predict({ ...next, bucket: '6-10' })).status).toBe(201);
    await playUntil(() => true);
    expect((await late.predict({ ...next, bucket: '6-10' })).status).toBe(409);
    expect(await late.predictions()).toEqual([]);
  });

  it('refuses a prediction that arrives while the first ball is being saved', async () => {
    const next = await finishOver();
    const fan = await newFan();
    const scripts = await loadScripts(pool);
    const balls = new BallStore(pool, scripts, new CommentaryBook(scripts), new SummaryBook(scripts));
    const connection = await pool.connect();
    try {
      await connection.query('BEGIN');
      await balls.lockMatch('demo', connection);
      let answered = false;
      const late = fan.predict({ ...next, bucket: '6-10' }).finally(() => (answered = true));
      await wait(200);
      expect(answered).toBe(false); // It is waiting for the lock.
      await balls.playNext('demo', connection);
      expect((await late).status).toBe(409);
    } finally {
      connection.release(true);
    }
  });
});

describe('scoring an over', () => {
  it('gives every fan the right points and sends the new leaderboard to everyone', async () => {
    const next = await finishOver();
    const fans = await Promise.all(BUCKETS.map(newFan));
    await Promise.all(fans.map((fan, i) => fan.predict({ ...next, bucket: BUCKETS[i] })));
    const watcher = new Fan(server.port, `matchId=demo&since=${newest.seq}`);
    await vi.waitUntil(() => watcher.history);

    const over = await playUntil(endsOver);
    const overRuns = over.reduce((sum, ball) => sum + ball.runs + ball.extras, 0);
    await vi.waitUntil(() => watcher.leaderboards.length > 0);
    watcher.leave();
    expect(watcher.leaderboards[0]).toMatchObject({ matchId: 'demo', ballSeq: newest.seq });
    expect(watcher.leaderboards[0]).not.toHaveProperty('seq');

    const leaderboard = await getLeaderboard();
    expect(watcher.leaderboards[0].leaderboard).toEqual(leaderboard.slice(0, 50));
    for (const [i, fan] of fans.entries()) {
      const points = pointsFor(BUCKETS[i], overRuns);
      expect(await fan.predictions()).toMatchObject([{ status: 'scored', overRuns, points }]);
      const row = leaderboard.find((entry) => entry.userId === fan.id);
      expect(row).toEqual({ rank: expect.any(Number), userId: fan.id, name: 'Asha', points });
    }
  });

  it('never gives points twice for the same over', async () => {
    const next = await finishOver();
    const fan = await newFan();
    await fan.predict({ ...next, bucket: '6-10' });
    await playUntil(endsOver);
    const before = await fan.predictions();

    const connection = await pool.connect();
    const sixes = [{ ...newest, runs: 36, extras: 0 }];
    await scorePredictions(connection, newest, sixes);
    connection.release();
    expect(await fan.predictions()).toEqual(before);
  });

  it('gives nothing for an over that is never bowled', async () => {
    let status: string | undefined;
    // Innings often end early. Play whole matches until one does.
    while (status !== 'void') {
      await playUntil((ball) => ball.innings === 1);
      const fan = await newFan();
      const saved = await fan.predict({ innings: 2, over: 20, bucket: '0-5' });
      expect(saved.status).toBe(201);
      await playUntil((ball) => ball.innings === 2 && endsInnings(ball));
      const [prediction] = await fan.predictions();
      expect(prediction.status).toBe(newest.over === 20 ? 'scored' : 'void');
      status = prediction.status;
    }
  }, 60_000);
});

describe('the leaderboard', () => {
  it('can be read by a guest, or with an old token', async () => {
    expect((await call('GET', '/matches/demo/leaderboard')).status).toBe(200);
    expect((await call('GET', '/matches/demo/leaderboard', 'not-a-real-token')).status).toBe(200);
  });

  it('answers 404 for an unknown match', async () => {
    expect((await call('GET', '/matches/nope/leaderboard')).status).toBe(404);
  });

  it('adds up points, and puts the fan who got there first on top of a tie', async () => {
    const connection = await pool.connect();
    try {
      await connection.query('BEGIN');
      await connection.query(`INSERT INTO matches (id, name) VALUES ('ties', 'Ties')`);
      const points: Record<string, number[]> = {
        // The points each fan won in overs 1, 2 and 3.
        Late: [0, 3, 10], Early: [10, 3, 0], Twin: [10, 3, 0], None: [0, 0, 0], Best: [10, 10, 0],
      };
      for (const [name, won] of Object.entries(points)) {
        const { rows } = await connection.query(
          `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, '') RETURNING id`,
          [`${randomUUID()}@example.com`, name],
        );
        for (const [i, value] of won.entries()) {
          await connection.query(
            `INSERT INTO predictions
               (match_id, run, innings, over_no, user_id, bucket, status, over_runs, points, scored_seq)
             VALUES ('ties', 1, 1, $1, $2, '0-5', 'scored', 4, $3, $4)`,
            [i + 1, rows[0].id, value, (i + 1) * 6],
          );
        }
      }
      const { rows } = await connection.query(
        `SELECT rank, name, points FROM leaderboard WHERE match_id = 'ties' ORDER BY rank, name`,
      );
      expect(rows).toEqual([
        { rank: 1, name: 'Best', points: 20 },
        { rank: 2, name: 'Early', points: 13 },
        { rank: 2, name: 'Twin', points: 13 },
        { rank: 4, name: 'Late', points: 13 },
        { rank: 5, name: 'None', points: 0 },
      ]);
    } finally {
      connection.release(true); // Closing it undoes everything above.
    }
  });
});
