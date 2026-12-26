// Asks the AI for summaries and commentary in the background, ahead of the match.
// Nothing waits for it.
import { setTimeout as wait } from 'node:timers/promises';
import type pg from 'pg';
import { z } from 'zod';
import type { Delivery } from '../../../shared/messages.ts';
import type { Position } from '../sim/schedule.ts';
import type { BallId, CommentaryBook } from './commentary.ts';
import { COMMENTARY_VERSION, factsFor, INSTRUCTIONS } from './commentaryPrompt.ts';
import { WRITING_MODEL, type Gemini } from './gemini.ts';
import type { SummaryBook } from './summary.ts';
import { writeSummaries } from './summaryWriter.ts';

/**
 * 20 balls take 50 seconds to play, so one request every 6 seconds stays ahead of the match.
 * All 2,000 or so balls need about 100 requests, which leaves room in a free day for retries.
 */
const BALLS_PER_REQUEST = 20;
const PAUSE_MS = 6_000;
/** After a failure, such as an empty quota. */
const RETRY_MS = 5 * 60 * 1_000;

const reply = z.object({ lines: z.array(z.object({ id: z.number(), line: z.string() })) });

/** Puts the lines written before the last restart back into the book. They are checked again. */
export async function loadCommentary(pool: pg.Pool, book: CommentaryBook): Promise<void> {
  const { rows } = await pool.query<{ script_id: number; ball_no: number; line: string; version: number }>(
    'SELECT script_id, ball_no, line, version FROM commentary',
  );
  for (const { script_id: scriptId, ball_no: ballNo, line, version } of rows) {
    book.offer({ scriptId, ballNo }, line, version);
  }
}

interface WriterOptions {
  pool: pg.Pool;
  gemini: Gemini;
  book: CommentaryBook;
  summaries: SummaryBook;
  /** Where the live match is now. */
  position: () => Promise<Position>;
  pauseMs?: number;
}

/** Writes the summaries first, then lines until every ball has a new one. The returned function stops it. */
export function startWriter(options: WriterOptions): () => void {
  const stopping = new AbortController();
  void run(options, stopping.signal);
  return () => stopping.abort();
}

async function run(options: WriterOptions, stopping: AbortSignal): Promise<void> {
  const { pool, gemini, book, summaries, position, pauseMs = PAUSE_MS } = options;
  console.log(`Commentary started: ${book.progress()}`);
  /** Summaries wait until this time after a failure, while commentary goes on. */
  let summariesFrom = 0;
  while (!stopping.aborted) {
    let pause = pauseMs;
    const needsSummaries = summaries.toWrite().length > 0;
    if (needsSummaries && Date.now() >= summariesFrom) {
      try {
        await writeSummaries({ pool, gemini, summaries, stopping });
      } catch (error) {
        if (stopping.aborted) return;
        console.error(`Summaries paused, ${(error as Error).message}`);
        summariesFrom = Date.now() + RETRY_MS;
      }
    } else {
      try {
        const balls = book.nextToWrite(await position(), BALLS_PER_REQUEST);
        if (balls.length > 0) await writeLines(options, balls, stopping);
        else if (needsSummaries) pause = RETRY_MS;
        else return console.log(`Commentary finished: ${book.progress()}`);
      } catch (error) {
        if (stopping.aborted) return;
        console.error(`Commentary paused, ${(error as Error).message}: ${book.progress()}`);
        pause = Math.max(pauseMs, RETRY_MS);
      }
    }
    await wait(pause, undefined, { signal: stopping }).catch(() => undefined);
  }
}

async function writeLines(
  { pool, gemini, book }: WriterOptions,
  balls: (BallId & { ball: Delivery })[],
  stopping: AbortSignal,
): Promise<void> {
  const lines = await askForLines(gemini, balls);
  if (stopping.aborted) return;
  for (const [index, ball] of balls.entries()) {
    const line = lines.get(index) ?? '';
    const problem = book.offer(ball, line);
    if (problem) console.log(`Commentary refused, ${problem}: ${line}`);
    else await save(pool, ball, line);
  }
}

export async function askForLines(gemini: Gemini, balls: { ball: Delivery }[]): Promise<Map<number, string>> {
  const { lines } = await gemini.write({
    instructions: INSTRUCTIONS,
    input: JSON.stringify(balls.map(({ ball }, index) => factsFor(ball, index))),
    schema: reply,
  });
  return new Map(lines.map(({ id, line }) => [id, line.trim()]));
}

async function save(pool: pg.Pool, { scriptId, ballNo }: BallId, line: string): Promise<void> {
  await pool.query(
    `INSERT INTO commentary (script_id, ball_no, line, model, version) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (script_id, ball_no)
     DO UPDATE SET line = $3, model = $4, version = $5, created_at = now()`,
    [scriptId, ballNo, line, WRITING_MODEL, COMMENTARY_VERSION],
  );
}
