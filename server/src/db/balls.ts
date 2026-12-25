// Reads and writes the balls that have been played.
import type pg from 'pg';
import type { BallMessage, Delivery } from '../../../shared/messages.ts';
import type { CommentaryBook } from '../ai/commentary.ts';
import type { SummaryBook } from '../ai/summary.ts';
import { nextPosition, scriptForRun, type Position } from '../sim/schedule.ts';
import { scorePredictions } from './predictions.ts';
import type { Scripts } from './scripts.ts';

interface BallRow {
  seq: string;
  run: number;
  script_id: number;
  ball_no: number;
  created_at: Date;
}

export class BallStore {
  private readonly pool: pg.Pool;
  private readonly scripts: Scripts;
  private readonly scriptIds: number[];
  private readonly commentary: CommentaryBook;
  private readonly summaries: SummaryBook;
  /** Finishes when every read asked for so far is done. */
  private lastRead: Promise<unknown> = Promise.resolve();

  constructor(pool: pg.Pool, scripts: Scripts, commentary: CommentaryBook, summaries: SummaryBook) {
    this.pool = pool;
    this.scripts = scripts;
    this.scriptIds = [...scripts.keys()];
    this.commentary = commentary;
    this.summaries = summaries;
  }

  async lastSeq(matchId: string): Promise<number> {
    const { rows } = await this.pool.query<{ last_seq: string }>(
      'SELECT last_seq FROM matches WHERE id = $1',
      [matchId],
    );
    return Number(rows[0].last_seq);
  }

  /** Where the match is now. */
  async position(matchId: string): Promise<Position> {
    const { rows } = await this.pool.query<{ run: number; ball_no: number }>(
      'SELECT run, ball_no FROM matches WHERE id = $1',
      [matchId],
    );
    return { run: rows[0].run, ballNo: rows[0].ball_no };
  }

  /** Every ball so far of the simulated match that is being played now. */
  currentMatch(matchId: string): Promise<BallMessage[]> {
    return this.inTurn(() => this.readCurrentMatch(matchId));
  }

  private async readCurrentMatch(matchId: string): Promise<BallMessage[]> {
    const { rows } = await this.pool.query<{ last_seq: string; ball_no: number }>(
      'SELECT last_seq, ball_no FROM matches WHERE id = $1',
      [matchId],
    );
    // ball_no counts from 1 in each match, so it also says how many balls belong to it.
    const { last_seq: lastSeq, ball_no: played } = rows[0];
    return this.read(matchId, Number(lastSeq) - played, played);
  }

  /** Up to `limit` balls after `since`, oldest first. */
  after(matchId: string, since: number, limit: number): Promise<BallMessage[]> {
    return this.inTurn(() => this.read(matchId, since, limit));
  }

  /**
   * Reads take turns, so however many fans are catching up or asking questions, they use one
   * database connection between them. The others stay free for predictions and chat.
   */
  private inTurn<T>(read: () => Promise<T>): Promise<T> {
    const result = this.lastRead.then(read);
    this.lastRead = result.catch(() => undefined); // One failed read must not block the next.
    return result;
  }

  private async read(matchId: string, since: number, limit: number): Promise<BallMessage[]> {
    const { rows } = await this.pool.query<BallRow>(
      `SELECT seq, run, script_id, ball_no, created_at FROM balls
       WHERE match_id = $1 AND seq > $2 ORDER BY seq LIMIT $3`,
      [matchId, since, limit],
    );
    return rows.map((row) => this.toMessage(matchId, row));
  }

  /**
   * Locks the match until the transaction ends, and says where it is. Anything else that
   * locks this match waits its turn, so the position cannot change in the meantime.
   */
  async lockMatch(matchId: string, connection: pg.PoolClient) {
    const { rows } = await connection.query<{ last_seq: string; run: number; ball_no: number }>(
      'SELECT last_seq, run, ball_no FROM matches WHERE id = $1 FOR UPDATE',
      [matchId],
    );
    const { last_seq: lastSeq, run, ball_no: ballNo } = rows[0];
    /** Every ball of the match being played, including the ones to come. */
    const script = run === 0 ? [] : this.script(scriptForRun(run, this.scriptIds));
    const newestBall: Delivery | undefined = script[ballNo - 1];
    return { lastSeq: Number(lastSeq), run, ballNo, script, newestBall };
  }

  /**
   * Plays the next ball: moves the match on, saves the ball and scores the predictions if the
   * over has ended. Either all of it happens or none of it.
   * It uses the match loop's own connection, so it never waits behind other work for one.
   * If it fails, the caller must close the connection, which undoes everything since BEGIN.
   */
  async playNext(matchId: string, connection: pg.PoolClient): Promise<BallMessage> {
    await connection.query('BEGIN');
    const match = await this.lockMatch(matchId, connection);
    const next = nextPosition(match, match.script.length);
    const row: BallRow = {
      seq: String(match.lastSeq + 1),
      run: next.run,
      script_id: scriptForRun(next.run, this.scriptIds),
      ball_no: next.ballNo,
      created_at: new Date(),
    };
    await connection.query(
      'UPDATE matches SET last_seq = $2, run = $3, ball_no = $4 WHERE id = $1',
      [matchId, row.seq, row.run, row.ball_no],
    );
    await connection.query(
      `INSERT INTO balls (match_id, seq, run, script_id, ball_no, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [matchId, row.seq, row.run, row.script_id, row.ball_no, row.created_at],
    );
    const ball = this.toMessage(matchId, row);
    await scorePredictions(connection, ball, this.script(row.script_id));
    await connection.query('COMMIT');
    return ball;
  }

  private script(id: number): Delivery[] {
    const script = this.scripts.get(id);
    if (!script) throw new Error(`There is no script ${id}`);
    return script;
  }

  private toMessage(matchId: string, row: BallRow): BallMessage {
    const id = { scriptId: row.script_id, ballNo: row.ball_no };
    return {
      type: 'ball',
      seq: Number(row.seq),
      matchId,
      run: row.run,
      ...this.script(row.script_id)[row.ball_no - 1],
      ts: row.created_at.toISOString(),
      commentary: this.commentary.lineFor(id),
      inningsSummary: this.summaries.after(id),
    };
  }
}
