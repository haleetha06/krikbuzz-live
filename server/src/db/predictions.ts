// Saves predictions, scores them when an over ends, and adds up the leaderboard.
import type pg from 'pg';
import type { LeaderboardEntry, Prediction } from '../../../shared/api.ts';
import type { BallMessage, Delivery } from '../../../shared/messages.ts';
import {
  BUCKETS,
  endsInnings,
  endsOver,
  isOpen,
  pointsFor,
  type Bucket,
} from '../../../shared/predictions.ts';
import type { BallStore } from './balls.ts';

const PREDICTION_COLUMNS = `match_id AS "matchId", run, innings, over_no AS "over", bucket,
  status, over_runs AS "overRuns", points`;

export interface NewPrediction {
  matchId: string;
  userId: string;
  innings: 1 | 2;
  over: number;
  bucket: Bucket;
}

export class PredictionStore {
  private readonly pool: pg.Pool;
  private readonly balls: BallStore;
  /** Finishes when every prediction asked for so far is saved or refused. */
  private lastSave: Promise<unknown> = Promise.resolve();

  constructor(pool: pg.Pool, balls: BallStore) {
    this.pool = pool;
    this.balls = balls;
  }

  /**
   * Predictions take turns. A rush of them just before an over then uses one database
   * connection, and the next ball never waits behind more than one of them.
   */
  save(prediction: NewPrediction): Promise<Prediction | 'closed' | 'duplicate'> {
    const result = this.lastSave.then(() => this.saveNow(prediction));
    this.lastSave = result.catch(() => undefined); // One failed save must not block the next.
    return result;
  }

  private async saveNow(input: NewPrediction): Promise<Prediction | 'closed' | 'duplicate'> {
    const connection = await this.pool.connect();
    try {
      await connection.query('BEGIN');
      // playNext locks the same row, so the over cannot start between this check and COMMIT.
      const { run, newestBall } = await this.balls.lockMatch(input.matchId, connection);
      let result: Prediction | 'closed' | 'duplicate' = 'closed';
      if (newestBall && isOpen(newestBall, input.innings, input.over)) {
        const { rows } = await connection.query<Prediction>(
          `INSERT INTO predictions (match_id, run, innings, over_no, user_id, bucket)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT DO NOTHING
           RETURNING ${PREDICTION_COLUMNS}`,
          [input.matchId, run, input.innings, input.over, input.userId, input.bucket],
        );
        result = rows[0] ?? 'duplicate';
      }
      await connection.query('COMMIT');
      connection.release();
      return result;
    } catch (error) {
      connection.release(true); // Closing it undoes everything since BEGIN and frees the row.
      throw error;
    }
  }

  /** A fan's own predictions, newest first. */
  async forUser(matchId: string, userId: string): Promise<Prediction[]> {
    const { rows } = await this.pool.query<Prediction>(
      `SELECT ${PREDICTION_COLUMNS} FROM predictions
       WHERE match_id = $1 AND user_id = $2
       ORDER BY run DESC, innings DESC, over_no DESC LIMIT 20`,
      [matchId, userId],
    );
    return rows;
  }

  async leaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const { rows } = await this.pool.query<LeaderboardEntry>(
      `SELECT rank, user_id AS "userId", name, points FROM leaderboard
       WHERE match_id = $1 ORDER BY rank, name, user_id`,
      [matchId],
    );
    return rows;
  }
}

/**
 * If this ball ended an over, gives every prediction for it its points. It runs in the same
 * transaction that saves the ball, so a crash can never leave an over played but not scored.
 * Only pending predictions change, so nobody can be given points twice.
 */
export async function scorePredictions(
  connection: pg.PoolClient,
  ball: BallMessage,
  script: readonly Delivery[],
): Promise<void> {
  if (!endsOver(ball)) return;
  const overRuns = script
    .filter(({ innings, over }) => innings === ball.innings && over === ball.over)
    .reduce((sum, { runs, extras }) => sum + runs + extras, 0);

  await connection.query(
    `UPDATE predictions
     SET status = 'scored', over_runs = $5, scored_seq = $6,
         points = ($7::jsonb ->> bucket)::integer
     WHERE match_id = $1 AND run = $2 AND innings = $3 AND over_no = $4 AND status = 'pending'`,
    [
      ball.matchId, ball.run, ball.innings, ball.over, overRuns, ball.seq,
      // For example {"0-5": 3, "6-10": 10, "11+": 3}
      JSON.stringify(Object.fromEntries(BUCKETS.map((b) => [b, pointsFor(b, overRuns)]))),
    ],
  );

  if (!endsInnings(ball)) return;
  // The rest of this innings will never be bowled.
  await connection.query(
    `UPDATE predictions SET status = 'void'
     WHERE match_id = $1 AND run = $2 AND innings = $3 AND status = 'pending'`,
    [ball.matchId, ball.run, ball.innings],
  );
}
