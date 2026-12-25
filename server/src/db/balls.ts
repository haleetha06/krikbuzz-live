// Reads and writes the balls that have been played.
import type pg from 'pg';
import type { BallMessage } from '../../../shared/messages.ts';
import type { CommentaryBook } from '../ai/commentary.ts';
import { nextPosition, scriptForRun, type Position } from '../sim/schedule.ts';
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
  /** Finishes when every read asked for so far is done. */
  private lastRead: Promise<unknown> = Promise.resolve();

  constructor(pool: pg.Pool, scripts: Scripts, commentary: CommentaryBook) {
    this.pool = pool;
    this.scripts = scripts;
    this.scriptIds = [...scripts.keys()];
    this.commentary = commentary;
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
  async currentMatch(matchId: string): Promise<BallMessage[]> {
    const { rows } = await this.pool.query<{ last_seq: string; ball_no: number }>(
      'SELECT last_seq, ball_no FROM matches WHERE id = $1',
      [matchId],
    );
    // ball_no counts from 1 in each match, so it also says how many balls belong to it.
    const { last_seq: lastSeq, ball_no: played } = rows[0];
    return this.read(matchId, Number(lastSeq) - played, played);
  }

  /**
   * Up to `limit` balls after `since`, oldest first. Reads take turns, so however many fans
   * are catching up, they use one database connection between them.
   */
  after(matchId: string, since: number, limit: number): Promise<BallMessage[]> {
    const result = this.lastRead.then(() => this.read(matchId, since, limit));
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
   * Plays the next ball: moves the match on and saves the ball, both or neither.
   * It uses the match loop's own connection, so it never waits behind other work for one.
   * If it fails, the caller must close the connection, which undoes everything since BEGIN.
   */
  async playNext(matchId: string, connection: pg.PoolClient): Promise<BallMessage> {
    await connection.query('BEGIN');
    // FOR UPDATE makes anything else that changes this match wait its turn.
    const { rows } = await connection.query<{ last_seq: string; run: number; ball_no: number }>(
      'SELECT last_seq, run, ball_no FROM matches WHERE id = $1 FOR UPDATE',
      [matchId],
    );
    const match = rows[0];
    const next = nextPosition(
      { run: match.run, ballNo: match.ball_no },
      match.run === 0 ? 0 : this.script(scriptForRun(match.run, this.scriptIds)).length,
    );
    const row: BallRow = {
      seq: String(Number(match.last_seq) + 1),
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
    await connection.query('COMMIT');
    return this.toMessage(matchId, row);
  }

  private script(id: number) {
    const script = this.scripts.get(id);
    if (!script) throw new Error(`There is no script ${id}`);
    return script;
  }

  private toMessage(matchId: string, row: BallRow): BallMessage {
    return {
      type: 'ball',
      seq: Number(row.seq),
      matchId,
      run: row.run,
      ...this.script(row.script_id)[row.ball_no - 1],
      ts: row.created_at.toISOString(),
      commentary: this.commentary.lineFor({ scriptId: row.script_id, ballNo: row.ball_no }),
    };
  }
}
