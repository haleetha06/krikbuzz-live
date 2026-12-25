import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Router } from 'express';
import type pg from 'pg';
import type { MatchesResponse } from '../../../shared/api.ts';
import type { BallStore } from '../db/balls.ts';
import { parseSince } from '../engine/since.ts';
import type { MatchHub } from '../realtime/hub.ts';

const BATCH = 1_000;
/** The most balls that since=0 returns: about 7 hours of play. */
const MAX_FULL_HISTORY = 10_000;

interface MatchRoutesOptions {
  pool: pg.Pool;
  store: BallStore;
  hubs: Map<string, MatchHub>;
}

export function matchRoutes({ pool, store, hubs }: MatchRoutesOptions): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const { rows } = await pool.query<{ id: string; name: string }>(
      'SELECT id, name FROM matches ORDER BY created_at, id',
    );
    const body: MatchesResponse = { matches: [] };
    for (const { id, name } of rows) {
      const lastBall = hubs.get(id)?.recent.newest;
      if (!lastBall) continue;
      const { innings, battingTeam, bowlingTeam } = lastBall;
      body.matches.push({
        id,
        name,
        teams: innings === 1 ? [battingTeam, bowlingTeam] : [bowlingTeam, battingTeam],
        label: 'Live simulation',
        lastSeq: lastBall.seq,
        lastBall,
      });
    }
    res.json(body);
  });

  router.get('/:id/balls', async (req, res) => {
    const matchId = req.params.id;
    const since = parseSince(req.query.since);
    if (!hubs.has(matchId)) return void res.status(404).json({ error: 'No such match' });
    if (since === null) {
      return void res.status(400).json({ error: 'since must be a whole number, 0 or more' });
    }

    const lastSeq = await store.lastSeq(matchId);
    const start = since === 0 ? Math.max(0, lastSeq - MAX_FULL_HISTORY) : since;

    // The reply can be long, so it is sent in pieces instead of being held in memory.
    // pipeline waits when the network is slow and stops if the fan leaves.
    res.type('json');
    try {
      await pipeline(Readable.from(ballsAsJson(store, matchId, start, lastSeq, start > since)), res);
    } catch (error) {
      if (!res.destroyed) throw error;
    }
  });

  return router;
}

/** Writes a BallsResponse (see shared/api.ts) piece by piece. */
async function* ballsAsJson(
  store: BallStore,
  matchId: string,
  start: number,
  lastSeq: number,
  truncated: boolean,
): AsyncGenerator<string> {
  const firstSeq = start < lastSeq ? start + 1 : null;
  yield `{"firstSeq":${firstSeq},"truncated":${truncated},"balls":[`;
  let sentUpTo = start;
  while (sentUpTo < lastSeq) {
    const balls = await store.after(matchId, sentUpTo, Math.min(BATCH, lastSeq - sentUpTo));
    const comma = sentUpTo === start ? '' : ',';
    yield comma + balls.map((ball) => JSON.stringify(ball)).join(',');
    sentUpTo = balls[balls.length - 1].seq;
  }
  yield ']}';
}
