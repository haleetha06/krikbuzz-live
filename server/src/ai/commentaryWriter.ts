// Asks the AI for commentary in the background, ahead of the match. Nothing waits for it.
import { setTimeout as wait } from 'node:timers/promises';
import type pg from 'pg';
import { z } from 'zod';
import type { Delivery } from '../../../shared/messages.ts';
import type { Position } from '../sim/schedule.ts';
import type { BallId, CommentaryBook } from './commentary.ts';
import { WRITING_MODEL, type Gemini } from './gemini.ts';
import { eventsOf } from './lineCheck.ts';

/** 10 balls take 25 seconds to play, so one request every 6 seconds stays ahead of the match. */
const BALLS_PER_REQUEST = 10;
const PAUSE_MS = 6_000;
/** After a failure, such as an empty quota. */
const RETRY_MS = 5 * 60 * 1_000;

const INSTRUCTIONS = `You are a cricket commentator. For each ball, write one lively sentence of at most 15 words.
Use only the facts given for that ball:
- Name the batter. You may also name the bowler and the fielder. Name nobody else.
- Say what happened using the exact words in "event", for example "four", "single", "wide" or "caught". For "no run", say "dot ball" or "no run".
- Start every sentence with a name from the facts, or with A, An, The, It, That, What, With, Just, Only, Out, Four, Six, Wide, Dot, Good or Great. Use no other capital letters.
- Write no digits, and no number except the runs in "event".
- Never mention the shot, the type of delivery, where the ball went, the score, the crowd, or anything that happened before or after.
Return one line for every id.`;

const reply = z.object({ lines: z.array(z.object({ id: z.number(), line: z.string() })) });

/** Puts the lines written before the last restart back into the book. They are checked again. */
export async function loadCommentary(pool: pg.Pool, book: CommentaryBook): Promise<void> {
  const { rows } = await pool.query<{ script_id: number; ball_no: number; line: string }>(
    'SELECT script_id, ball_no, line FROM commentary',
  );
  for (const row of rows) book.offer({ scriptId: row.script_id, ballNo: row.ball_no }, row.line);
}

interface WriterOptions {
  pool: pg.Pool;
  gemini: Gemini;
  book: CommentaryBook;
  /** Where the live match is now. */
  position: () => Promise<Position>;
  pauseMs?: number;
}

/** Writes lines until every ball has one. The returned function stops it. */
export function startCommentaryWriter(options: WriterOptions): () => void {
  const stopping = new AbortController();
  void run(options, stopping.signal);
  return () => stopping.abort();
}

async function run(options: WriterOptions, stopping: AbortSignal): Promise<void> {
  const { pool, gemini, book, position, pauseMs = PAUSE_MS } = options;
  console.log(`Commentary started: ${book.progress()}`);
  while (!stopping.aborted) {
    let pause = pauseMs;
    try {
      const balls = book.nextToWrite(await position(), BALLS_PER_REQUEST);
      if (balls.length === 0) return console.log(`Commentary finished: ${book.progress()}`);
      const lines = await askForLines(gemini, balls);
      if (stopping.aborted) return;
      for (const [index, ball] of balls.entries()) {
        const line = lines.get(index) ?? '';
        const problem = book.offer(ball, line);
        if (problem) console.log(`Commentary refused, ${problem}: ${line}`);
        else await save(pool, ball, line);
      }
    } catch (error) {
      if (stopping.aborted) return;
      console.error(`Commentary paused, ${(error as Error).message}: ${book.progress()}`);
      pause = Math.max(pauseMs, RETRY_MS);
    }
    await wait(pause, undefined, { signal: stopping }).catch(() => undefined);
  }
}

/** The AI sees only this about each ball. It is never given the score, so it cannot misquote it. */
export function factsFor(ball: Delivery, id: number) {
  const { batter, bowler } = ball;
  const fielder = ball.wicket?.fielder ?? undefined;
  return { id, batter, bowler, fielder, event: eventsOf(ball).join(' and ') };
}

async function askForLines(gemini: Gemini, balls: { ball: Delivery }[]): Promise<Map<number, string>> {
  const { lines } = await gemini.write({
    instructions: INSTRUCTIONS,
    input: JSON.stringify(balls.map(({ ball }, index) => factsFor(ball, index))),
    schema: reply,
  });
  return new Map(lines.map(({ id, line }) => [id, line.trim()]));
}

async function save(pool: pg.Pool, { scriptId, ballNo }: BallId, line: string): Promise<void> {
  await pool.query(
    `INSERT INTO commentary (script_id, ball_no, line, model) VALUES ($1, $2, $3, $4)
     ON CONFLICT (script_id, ball_no) DO UPDATE SET line = $3, model = $4, created_at = now()`,
    [scriptId, ballNo, line, WRITING_MODEL],
  );
}
