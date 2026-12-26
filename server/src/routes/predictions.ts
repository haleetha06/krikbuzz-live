import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type {
  LeaderboardResponse,
  PredictionResponse,
  PredictionsResponse,
} from '../../../shared/api.ts';
import { BUCKETS } from '../../../shared/predictions.ts';
import { currentUser, userIdFrom } from '../auth/middleware.ts';
import type { Tokens } from '../auth/tokens.ts';
import type { PredictionStore } from '../db/predictions.ts';
import { HttpError } from '../httpError.ts';
import type { LiveLeaderboard } from '../realtime/liveLeaderboard.ts';
import { validate } from '../validate.ts';

const predictionSchema = z.object({
  innings: z.literal([1, 2], 'innings must be 1 or 2'),
  over: z.int('over must be a whole number').min(1, 'over starts at 1').max(20, 'There are 20 overs'),
  bucket: z.enum(BUCKETS, `bucket must be one of ${BUCKETS.join(', ')}`),
});

interface PredictionRoutesOptions {
  loggedIn: RequestHandler;
  tokens: Tokens;
  predictions: PredictionStore;
  /** One for each match, by match id. */
  leaderboards: Map<string, LiveLeaderboard>;
}

export function predictionRoutes(options: PredictionRoutesOptions): Router {
  const { loggedIn, tokens, predictions, leaderboards } = options;
  const router = Router();

  // Every fan can ask for this at once, so it comes from memory. Guests can read it too.
  router.get('/:id/leaderboard', (req, res) => {
    const leaderboard = leaderboardOf(req.params.id).topAnd(userIdFrom(req, tokens));
    const body: LeaderboardResponse = { leaderboard };
    res.json(body);
  });

  router.get('/:id/predictions', loggedIn, async (req, res) => {
    const matchId = String(req.params.id);
    leaderboardOf(matchId);
    const body: PredictionsResponse = {
      predictions: await predictions.forUser(matchId, currentUser(res).id),
    };
    res.json(body);
  });

  router.post('/:id/predictions', loggedIn, async (req, res) => {
    const matchId = String(req.params.id);
    leaderboardOf(matchId);
    const input = validate(predictionSchema, req.body);

    const result = await predictions.save({ matchId, userId: currentUser(res).id, ...input });
    if (result === 'closed') throw new HttpError(409, 'Predictions for this over are closed');
    if (result === 'duplicate') throw new HttpError(409, 'You have already predicted this over');
    const body: PredictionResponse = { prediction: result };
    res.status(201).json(body);
  });

  /** Answers 404 when there is no such match. */
  function leaderboardOf(matchId: string): LiveLeaderboard {
    const leaderboard = leaderboards.get(matchId);
    if (!leaderboard) throw new HttpError(404, 'No such match');
    return leaderboard;
  }

  return router;
}
