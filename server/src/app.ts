import path from 'node:path';
import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type pg from 'pg';
import type { ErrorResponse } from '../../shared/api.ts';
import { MatchQuestions } from './ai/ask.ts';
import type { Gemini } from './ai/gemini.ts';
import { LoginLimit } from './auth/loginLimit.ts';
import type { Mailer } from './auth/mailer.ts';
import { requireAdmin, requireUser } from './auth/middleware.ts';
import type { Tokens } from './auth/tokens.ts';
import { MessageCheck } from './chat/messageCheck.ts';
import type { BallStore } from './db/balls.ts';
import { ChatStore } from './db/chat.ts';
import { EmailLinkStore } from './db/emailLinks.ts';
import type { PredictionStore } from './db/predictions.ts';
import type { RoomStore } from './db/rooms.ts';
import type { UserStore } from './db/users.ts';
import { addressKey } from './clientAddress.ts';
import { HttpError } from './httpError.ts';
import type { MatchHub } from './realtime/hub.ts';
import { askRoutes } from './routes/ask.ts';
import type { LiveLeaderboard } from './realtime/liveLeaderboard.ts';
import type { RoomHub } from './realtime/roomHub.ts';
import { accountEmailRoutes } from './routes/accountEmail.ts';
import { authRoutes } from './routes/auth.ts';
import { chatRoutes } from './routes/chat.ts';
import { matchRoutes } from './routes/matches.ts';
import { predictionRoutes } from './routes/predictions.ts';
import { roomRoutes } from './routes/rooms.ts';
import { simulateRoutes } from './routes/simulate.ts';

const WEB_DIR = path.resolve(import.meta.dirname, '../../web/dist');

/**
 * Stops one address from flooding the small server. A whole office, or 50 test clients that each
 * ask once a second (3,000 a minute), can share one address, so there is room for them.
 */
const MAX_REQUESTS_PER_MINUTE = 6_000;
const MAX_LOGINS_PER_MINUTE = 300;

interface AppOptions {
  pool: pg.Pool;
  store: BallStore;
  hubs: Map<string, MatchHub>;
  users: UserStore;
  tokens: Tokens;
  gemini?: Gemini;
  predictions: PredictionStore;
  leaderboards: Map<string, LiveLeaderboard>;
  rooms: RoomStore;
  roomHub: RoomHub;
  mailer?: Mailer;
  appUrl: string;
}

/** Builds the API and serves the web page. */
export function createApp(options: AppOptions): express.Express {
  const app = express();
  app.disable('x-powered-by');
  // The host passes requests on to us, and says in a header which address they came from.
  app.set('trust proxy', 1);
  // Makes a long list of balls about 20 times smaller on the network.
  app.use(compression());
  // Our requests are short, so anything bigger than 10 KB is refused.
  app.use(express.json({ limit: '10kb' }));

  // Says only that the server is up. It must not depend on the database,
  // or a short database problem would make the host restart a healthy server.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const { pool, store, users, tokens, hubs, gemini, predictions, leaderboards } = options;
  const { rooms, roomHub } = options;
  const loggedIn = requireUser(users, tokens);
  const check = new MessageCheck(gemini);
  app.use('/api', limitPerMinute(MAX_REQUESTS_PER_MINUTE));
  const loginLimit = new LoginLimit();
  const { mailer, appUrl } = options;
  app.use(
    '/api/auth',
    limitPerMinute(MAX_LOGINS_PER_MINUTE),
    authRoutes(users, tokens, loginLimit),
    accountEmailRoutes({
      users, tokens, links: new EmailLinkStore(pool), loggedIn, loginLimit, roomHub, mailer, appUrl,
    }),
  );
  app.use('/api/matches', matchRoutes(options));
  app.use('/api/matches', predictionRoutes({ loggedIn, tokens, predictions, leaderboards }));
  app.use(
    '/api/matches/:id/chat',
    chatRoutes({ chat: new ChatStore(pool), hubs, loggedIn, check }),
  );
  app.use('/api/rooms', loggedIn, roomRoutes({ rooms, roomHub, check }));
  app.use(
    '/api/matches/:id/simulate',
    loggedIn,
    requireAdmin,
    simulateRoutes(pool, hubs),
  );
  app.use(
    '/api/matches/:id/ask',
    loggedIn,
    askRoutes({ store, hubs, questions: new MatchQuestions(gemini) }),
  );

  app.use('/api', (_req, res: Response<ErrorResponse>) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use(express.static(WEB_DIR));

  // Express knows this is the error handler because it takes 4 arguments.
  app.use(
    (error: unknown, _req: Request, res: Response<ErrorResponse>, next: NextFunction) => {
      if (res.headersSent) return next(error);
      if (error instanceof HttpError) {
        return void res.status(error.status).json({ error: error.message, fields: error.fields });
      }
      if (isBadBody(error)) {
        return void res.status(error.status).json({ error: 'The request body could not be read' });
      }
      console.error(error);
      res.status(500).json({ error: 'Something went wrong' });
    },
  );

  return app;
}

function limitPerMinute(limit: number) {
  const message: ErrorResponse = { error: 'Too many requests. Try again in a minute.' };
  return rateLimit({
    windowMs: 60_000,
    limit,
    keyGenerator: addressKey,
    message,
    standardHeaders: true,
    legacyHeaders: false,
  });
}

/** express.json() throws this when a body is too long or is not JSON. */
function isBadBody(error: unknown): error is Error & { status: number } {
  return (
    error instanceof Error &&
    'type' in error &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status < 500
  );
}
