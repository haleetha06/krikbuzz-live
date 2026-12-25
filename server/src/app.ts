import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type pg from 'pg';
import type { ErrorResponse } from '../../shared/api.ts';
import { matchRoutes } from './routes/matches.ts';

const WEB_DIR = path.resolve(import.meta.dirname, '../../web/dist');

/** Builds the web server. It does not start listening, so tests can use it too. */
export function createApp(pool: pg.Pool): express.Express {
  const app = express();
  app.disable('x-powered-by');

  // Says only that the server is up. It must not depend on the database,
  // or a short database problem would make the host restart a healthy server.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/matches', matchRoutes(pool));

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
