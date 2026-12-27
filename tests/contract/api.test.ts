// Checks the API and the live feed from the outside, against a real, migrated database.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BallsResponse, MatchesResponse } from '../../shared/api.ts';
import { createPool } from '../../server/src/db/pool.ts';
import { startServer, type RunningServer } from '../../server/src/server.ts';
import { countFrom, Fan } from './fan.ts';

/** Fast enough to build up a long history in a few seconds. */
const BALL_INTERVAL_MS = 2;
const LONG_HISTORY = 1_300;
const JWT_SECRET = 'only-for-tests-not-a-real-secret-0000';

const pool = createPool();
let server: RunningServer;

const get = (path: string) => fetch(`http://localhost:${server.port}${path}`);
const getBalls = async (since: number) =>
  (await (await get(`/api/matches/demo/balls?since=${since}`)).json()) as BallsResponse;
const waitUntil = (check: () => boolean) => vi.waitUntil(check, { timeout: 10_000, interval: 5 });

beforeAll(async () => {
  // Port 0 asks the computer for any free port.
  server = await startServer({ pool, port: 0, ballIntervalMs: BALL_INTERVAL_MS, jwtSecret: JWT_SECRET });
  await vi.waitUntil(
    async () => {
      const { matches } = (await (await get('/api/matches')).json()) as MatchesResponse;
      expect(matches).toHaveLength(1); // Never empty, even with a new database.
      return matches[0]?.lastSeq > LONG_HISTORY;
    },
    { timeout: 50_000, interval: 100 },
  );
}, 60_000);

afterAll(async () => {
  await server.stop();
  await pool.end();
});

describe('the API', () => {
  it('answers GET /api/health with exactly {"status":"ok"}', async () => {
    const response = await get('/api/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('lists the demo match with its live score, labelled as a simulation', async () => {
    const { matches } = (await (await get('/api/matches')).json()) as MatchesResponse;
    expect(matches[0]).toMatchObject({ id: 'demo', label: 'Live simulation' });
    expect(matches[0].teams).toHaveLength(2);
    expect(matches[0].lastBall?.seq).toBe(matches[0].lastSeq);
  });

  it('answers an unknown path or match with 404', async () => {
    expect((await get('/api/nope')).status).toBe(404);
    expect((await get('/api/matches/nope/balls')).status).toBe(404);
  });

  it('answers a bad since with 400', async () => {
    expect((await get('/api/matches/demo/balls?since=abc')).status).toBe(400);
  });
});

describe('GET /api/matches/:id/balls', () => {
  it('returns every ball after since, in order, across several batches', async () => {
    const { balls } = await getBalls(5);
    expect(balls.length).toBeGreaterThan(1_000);
    expect(balls.map((ball) => ball.seq)).toEqual(countFrom(6, balls.length));
  });

  it('returns every ball ever played when since is 0', async () => {
    const { balls } = await getBalls(0);
    expect(balls.length).toBeGreaterThan(LONG_HISTORY);
    expect(balls.map((ball) => ball.seq)).toEqual(countFrom(1, balls.length));
  });

  it('returns an empty list when nothing was missed', async () => {
    expect((await getBalls(999_999_999)).balls).toEqual([]);
  });
});

describe('the live feed', () => {
  it('sends missed balls first, then live ones, with no gap or repeat', async () => {
    const { lastSeq } = (await (await get('/api/matches')).json()).matches[0];
    const fan = new Fan(server.port, `matchId=demo&since=${lastSeq - 50}`);
    await waitUntil(() => fan.balls.length > 150);
    fan.leave();
    expect(fan.seqs).toEqual(countFrom(lastSeq - 49, fan.balls.length));
  });

  it('catches up a fan who was away longer than the balls kept in memory', async () => {
    const fan = new Fan(server.port, 'matchId=demo&since=5');
    await waitUntil(() => fan.balls.length > LONG_HISTORY + 100);
    fan.leave();
    expect(fan.seqs).toEqual(countFrom(6, fan.balls.length));
    expect(fan.history).toMatchObject({ firstSeq: 6, truncated: false });
  });

  it('gives a new fan recent balls and says that older ones were left out', async () => {
    const fan = new Fan(server.port, 'matchId=demo&since=0');
    await waitUntil(() => fan.balls.length > 1_000);
    fan.leave();
    expect(fan.history?.truncated).toBe(true);
    expect(fan.seqs).toEqual(countFrom(fan.history!.firstSeq!, fan.balls.length));
  });

  it('keeps playing when every other database connection is busy', async () => {
    const others = await Promise.all([1, 2, 3, 4].map(() => pool.connect()));
    const fan = new Fan(server.port, 'matchId=demo&since=0');
    await waitUntil(() => fan.balls.length > 0);
    const before = fan.seqs.at(-1)!;
    try {
      await waitUntil(() => fan.seqs.at(-1)! > before + 50);
    } finally {
      others.forEach((connection) => connection.release());
      fan.leave();
    }
  });

  it('sends the same ball that the API returns', async () => {
    const fan = new Fan(server.port, 'matchId=demo&since=10');
    await waitUntil(() => fan.balls.length > 20);
    fan.leave();
    expect((await getBalls(10)).balls.slice(0, 20)).toEqual(fan.balls.slice(0, 20));
  });

  it('closes with a reason when the match or since is wrong', async () => {
    const wrongMatch = await new Fan(server.port, 'matchId=nope&since=0').closed;
    expect(wrongMatch).toEqual({ code: 1008, reason: 'No such match' });
    expect((await new Fan(server.port, 'matchId=demo&since=-1').closed).code).toBe(1008);
  });
});

describe('a deploy, when two copies of the server overlap', () => {
  it('has one copy play at a time, and the next one continue without a gap', async () => {
    const next = await startServer({ pool, port: 0, ballIntervalMs: BALL_INTERVAL_MS, jwtSecret: JWT_SECRET });
    const fanOfOld = new Fan(server.port, 'matchId=demo&since=0');
    await waitUntil(() => fanOfOld.balls.length > 1_000);

    await server.stop();
    server = next;
    expect((await fanOfOld.closed).code).toBe(1012);

    const lastSeen = fanOfOld.seqs.at(-1)!;
    const fanOfNew = new Fan(server.port, `matchId=demo&since=${lastSeen}`);
    await waitUntil(() => fanOfNew.balls.length > 100);
    fanOfNew.leave();
    expect(fanOfNew.seqs).toEqual(countFrom(lastSeen + 1, fanOfNew.balls.length));
  });

  it('plays on when a lost connection still holds the lock', async () => {
    await server.stop();
    // Postgres does not know yet that the server on the other end has gone.
    const lost = await pool.connect();
    lost.on('error', () => undefined);
    await lost.query('SELECT pg_advisory_lock(hashtext($1))', ['match loop: demo']);

    server = await startServer({ pool, port: 0, ballIntervalMs: BALL_INTERVAL_MS, jwtSecret: JWT_SECRET });
    const fan = new Fan(server.port, 'matchId=demo&since=0');
    await waitUntil(() => fan.balls.length > 0);
    const stuckAt = fan.seqs.at(-1)!;
    await vi.waitUntil(() => fan.seqs.at(-1)! > stuckAt + 100, { timeout: 12_000, interval: 50 });
    fan.leave();
    expect(fan.seqs).toEqual(countFrom(fan.seqs[0], fan.balls.length));
    lost.release(true);
  }, 25_000);
});
