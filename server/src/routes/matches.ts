import { Router } from 'express';
import type pg from 'pg';
import type { MatchesResponse } from '../../../shared/api.ts';

interface MatchRow {
  id: string;
  name: string;
  last_seq: string;
}

export function matchRoutes(pool: pg.Pool): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const { rows } = await pool.query<MatchRow>(
      'SELECT id, name, last_seq FROM matches ORDER BY created_at, id',
    );
    const body: MatchesResponse = {
      matches: rows.map((row) => ({
        id: row.id,
        name: row.name,
        label: 'Live simulation',
        // Postgres sends bigint as text, because it can be larger than a JS number.
        lastSeq: Number(row.last_seq),
      })),
    };
    res.json(body);
  });

  return router;
}
