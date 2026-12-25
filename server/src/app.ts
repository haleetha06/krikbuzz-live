import path from 'node:path';
import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import type pg from 'pg';
import type { ErrorResponse } from '../../shared/api.ts';
import type { BallStore } from './db/balls.ts';
import type { MatchHub } from './realtime/hub.ts';
import { matchRoutes } from './routes/matches.ts';

const WEB_DIR = path.resolve(import.meta.dirname, '../../web/dist');

interface AppOptions {
  pool: pg.Pool;
  store: BallStore;
  hubs: Map<string, MatchHub>;
}

/** Builds the API and serves the web page. */
export function createApp(options: AppOptions): express.Express {
  const app = express();
  app.disable('x-powered-by');
  // Makes a long list of balls about 20 times smaller on the network.
  app.use(compression());

  // Says only that the server is up. It must not depend on the database,
  // or a short database problem would make the host restart a healthy server.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/matches', matchRoutes(options));

  app.use('/api', (_req, res: Response<ErrorResponse>) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use(express.static(WEB_DIR));

  // Express knows this is the error handler because it takes 4 arguments.
  app.use(
    (error: unknown, _req: Request, res: Response<ErrorResponse>, next: NextFunction) => {
      console.error(error);
      if (res.headersSent) return next(error);
      res.status(500).json({ error: 'Something went wrong' });
    },
  );

  return app;
}
