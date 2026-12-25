// Asks the AI to reword the innings summaries, and saves the ones that pass the check.
import type pg from 'pg';
import { z } from 'zod';
import { WRITING_MODEL, type Gemini } from './gemini.ts';
import type { SummaryBook } from './summary.ts';

const INSTRUCTIONS = `You are a cricket commentator. Each innings has a list of factual sentences.
Rewrite every sentence to be livelier, keeping it short and keeping the sentences in order.
- Keep every number exactly as it is written, in digits and in the same order.
- Keep every name exactly as it is written.
- Start every sentence with a name from the facts, or with A, An, The, It, That, What, With, Just, Only, Good or Great. Use no other capital letters.
- Add no fact, no other number and no other name. Do not describe shots, conditions or the crowd.
Return the same number of sentences for every id.`;

const reply = z.object({
  innings: z.array(z.object({ id: z.number(), sentences: z.array(z.string()) })),
});

/** Puts back what was written before the last restart. It is checked again. */
export async function loadSummaries(pool: pg.Pool, summaries: SummaryBook): Promise<void> {
  const { rows } = await pool.query<{
    script_id: number;
    ball_no: number;
    text: string;
    highlights: string[];
  }>('SELECT script_id, ball_no, text, highlights FROM innings_summaries');
  for (const row of rows) {
    summaries.offer({ scriptId: row.script_id, ballNo: row.ball_no }, [row.text, ...row.highlights]);
  }
}

/** One request covers all 16 innings. */
export async function writeSummaries(options: {
  pool: pg.Pool;
  gemini: Gemini;
  summaries: SummaryBook;
  stopping: AbortSignal;
}): Promise<void> {
  const { pool, gemini, summaries, stopping } = options;
  const todo = summaries.toWrite();
  const { innings } = await gemini.write({
    instructions: INSTRUCTIONS,
    input: JSON.stringify(todo.map(({ facts }, id) => ({ id, sentences: facts }))),
    schema: reply,
  });
  if (stopping.aborted) return;

  const byId = new Map(innings.map(({ id, sentences }) => [id, sentences]));
  for (const [id, each] of todo.entries()) {
    const sentences = (byId.get(id) ?? []).map((sentence) => sentence.trim());
    const problem = summaries.offer(each, sentences);
    if (problem) {
      console.log(`Summary refused, ${problem}: ${sentences.join(' ')}`);
      continue;
    }
    const [text, ...highlights] = sentences;
    await pool.query(
      `INSERT INTO innings_summaries (script_id, ball_no, text, highlights, model)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (script_id, ball_no)
       DO UPDATE SET text = $3, highlights = $4, model = $5, created_at = now()`,
      [each.scriptId, each.ballNo, text, highlights, WRITING_MODEL],
    );
  }
}
