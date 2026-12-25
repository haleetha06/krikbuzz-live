import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import type { SimulateResponse } from '../../../shared/api.ts';
import type { BallMessage } from '../../../shared/messages.ts';
import { HttpError } from '../httpError.ts';
import type { MatchHub } from '../realtime/hub.ts';
import { validate } from '../validate.ts';

const simulateSchema = z.object({
  balls: z.int('balls must be a whole number').min(1).max(36).default(1),
});

/** Plays balls at once, without waiting for the clock. Only admins reach this route. */
export function simulateRoutes(pool: pg.Pool, hubs: Map<string, MatchHub>): Router {
  // mergeParams passes on the :id from the address this router is mounted at.
  const router = Router({ mergeParams: true });

  router.post<{ id: string }>('/', async (req, res) => {
    const hub = hubs.get(req.params.id);
    if (!hub) throw new HttpError(404, 'No such match');
    const input = validate(simulateSchema, req.body);

    const balls: BallMessage[] = [];
    const connection = await pool.connect();
    try {
      for (let i = 0; i < input.balls; i++) balls.push(await hub.playNext(connection));
      connection.release();
    } catch (error) {
      connection.release(true); // Closing it undoes a half-saved ball.
      throw error;
    }
    const body: SimulateResponse = {
      matchId: hub.matchId,
      lastSeq: balls[balls.length - 1].seq,
      balls,
    };
    res.json(body);
  });

  return router;
}
