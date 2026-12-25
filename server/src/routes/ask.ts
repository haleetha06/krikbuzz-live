import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { AskResponse, ErrorResponse } from '../../../shared/api.ts';
import type { MatchQuestions } from '../ai/ask.ts';
import { currentUser } from '../auth/middleware.ts';
import type { BallStore } from '../db/balls.ts';
import { HttpError } from '../httpError.ts';
import type { MatchHub } from '../realtime/hub.ts';
import { validate } from '../validate.ts';

const MAX_QUESTIONS_PER_MINUTE = 30;

const askSchema = z.object({
  question: z
    .string('Type a question')
    .trim()
    .min(1, 'Type a question')
    .max(300, 'Use at most 300 characters'),
});

interface AskRoutesOptions {
  store: BallStore;
  hubs: Map<string, MatchHub>;
  questions: MatchQuestions;
}

/** Only logged-in fans reach this route, so the limit can count questions per fan. */
export function askRoutes({ store, hubs, questions }: AskRoutesOptions): Router {
  const router = Router({ mergeParams: true });
  const message: ErrorResponse = { error: 'Too many questions. Try again in a minute.' };
  router.use(
    rateLimit({
      windowMs: 60_000,
      limit: MAX_QUESTIONS_PER_MINUTE,
      keyGenerator: (_req, res) => currentUser(res).id,
      message,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  router.post<{ id: string }>('/', async (req, res) => {
    if (!hubs.has(req.params.id)) throw new HttpError(404, 'No such match');
    const { question } = validate(askSchema, req.body);
    const balls = await store.currentMatch(req.params.id);
    const answer = await questions.answer(question, balls);
    const body: AskResponse = { ...answer, ballSeq: balls[balls.length - 1].seq };
    res.json(body);
  });

  return router;
}
