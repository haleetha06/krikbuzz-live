// Saves the simulated matches once, then reads them back.
// The database is the source of truth, so commentary and answers can use plain SQL later.
import type pg from 'pg';
import type { Delivery, ExtraType, WicketKind } from '../../../shared/messages.ts';
import { toScore } from '../engine/score.ts';
import { generateMatch } from '../sim/generator.ts';

export const SCRIPT_COUNT = 8;

/** Every script, by script id. Ball number 1 is at index 0. */
export type Scripts = Map<number, Delivery[]>;

interface ScriptBallRow {
  script_id: number;
  ball_no: number;
  innings: 1 | 2;
  over_no: number;
  ball_in_over: number;
  batting_team: string;
  bowling_team: string;
  batter: string;
  non_striker: string;
  bowler: string;
  runs: number;
  extras: number;
  extra_type: ExtraType | null;
  wicket_kind: WicketKind | null;
  wicket_player: string | null;
  fielder: string | null;
  total_runs: number;
  total_wickets: number;
  legal_balls: number;
  target: number | null;
}

function legalBallsFrom(overs: string): number {
  const [full, extra] = overs.split('.').map(Number);
  return full * 6 + extra;
}

function toRow(scriptId: number, ballNo: number, ball: Delivery): ScriptBallRow {
  return {
    script_id: scriptId,
    ball_no: ballNo,
    innings: ball.innings,
    over_no: ball.over,
    ball_in_over: ball.ball,
    batting_team: ball.battingTeam,
    bowling_team: ball.bowlingTeam,
    batter: ball.batter,
    non_striker: ball.nonStriker,
    bowler: ball.bowler,
    runs: ball.runs,
    extras: ball.extras,
    extra_type: ball.extraType,
    wicket_kind: ball.wicket?.kind ?? null,
    wicket_player: ball.wicket?.player ?? null,
    fielder: ball.wicket?.fielder ?? null,
    total_runs: ball.score.runs,
    total_wickets: ball.score.wickets,
    legal_balls: legalBallsFrom(ball.score.overs),
    target: ball.target,
  };
}

function toDelivery(row: ScriptBallRow): Delivery {
  const { extra_type: extraType, wicket_kind: kind, wicket_player: player } = row;
  return {
    innings: row.innings,
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    over: row.over_no,
    ball: row.ball_in_over,
    batter: row.batter,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    runs: row.runs,
    extras: row.extras,
    extraType,
    isLegal: extraType !== 'wide' && extraType !== 'no-ball',
    isWicket: kind !== null,
    wicket: kind && player ? { kind, player, fielder: row.fielder } : null,
    score: toScore({
      runs: row.total_runs,
      wickets: row.total_wickets,
      legalBalls: row.legal_balls,
    }),
    target: row.target,
  };
}

export async function loadScripts(pool: pg.Pool): Promise<Scripts> {
  const { rows: found } = await pool.query('SELECT 1 FROM script_balls LIMIT 1');
  if (found.length === 0) {
    const rows: ScriptBallRow[] = [];
    for (let id = 1; id <= SCRIPT_COUNT; id++) {
      generateMatch(id).forEach((ball, index) => rows.push(toRow(id, index + 1, ball)));
    }
    // One insert for all 2,000 or so rows. If two copies of the server start together, one wins.
    await pool.query(
      `INSERT INTO script_balls
       SELECT * FROM jsonb_populate_recordset(NULL::script_balls, $1)
       ON CONFLICT DO NOTHING`,
      [JSON.stringify(rows)],
    );
  }

  const { rows } = await pool.query<ScriptBallRow>(
    'SELECT * FROM script_balls ORDER BY script_id, ball_no',
  );
  const scripts: Scripts = new Map();
  for (const row of rows) {
    const balls = scripts.get(row.script_id) ?? [];
    balls.push(toDelivery(row));
    scripts.set(row.script_id, balls);
  }
  return scripts;
}
