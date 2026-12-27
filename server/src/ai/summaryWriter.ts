// Asks the AI to reword the innings summaries, and saves the ones that pass the check.
import type pg from 'pg';
import { z } from 'zod';
import { WRITING_MODEL, type Gemini } from './gemini.ts';
import type { SummaryBook } from './summary.ts';

/** Few enough to be answered quickly. All 16 innings take 4 requests. */
const INNINGS_PER_REQUEST = 4;

const INSTRUCTIONS = `You are a much-loved cricket commentator, summing up an innings on live TV in a warm, calm voice.
You get 4 factual sentences for each innings. Say each one in a more natural way, in the same order.

For example:
- "Ravi Rao top-scored with 61 off 38 balls." could become "Ravi Rao was the star, with a superb 61 off only 38 balls."
- "The biggest over was over 14, when Omar Sen gave away 18 runs." could become "The big one was over 14, and Omar Sen will want to forget those 18 runs."

Rules. A sentence that breaks one is thrown away:
- Keep every number exactly as it is written, in digits and in the same order.
- Keep every full name and team name exactly as it is written, in the same order.
- Add no fact, no other number and no other name. Do not mention shots, the pitch, the crowd, winning or losing.
- Begin each sentence with a name, "The" or "Over". Use no other capital letters, except in names.
- End each sentence with a full stop, and never use an exclamation mark.
- Keep each sentence under 20 words.
Return 4 sentences for every id.`;

const reply = z.object({
  innings: z.array(z.object({ id: z.number(), sentences: z.array(z.string()) })),
});

/** Puts back what was written before the last restart. It is checked again. */
export async function loadSummaries(pool: pg.Pool, summaries: SummaryBook): Promise<void> {
  const { rows } = await pool.query<{
    script_id: number;
    ball_no: number;
    score: string;
    highlights: string[];
  }>('SELECT script_id, ball_no, score, highlights FROM innings_summaries');
  for (const row of rows) {
    summaries.offer({ scriptId: row.script_id, ballNo: row.ball_no }, [row.score, ...row.highlights]);
  }
}

/** Turns every "!" into a full stop, or into a comma when the sentence carries on after it. */
const calm = (sentence: string) =>
  sentence
    .replace(/!+(?=\s+\p{Ll})/gu, ',')
    .replace(/!+/g, '.');

/** Asks for the wording only. Everything it returns must still go through SummaryBook.offer. */
export async function askForSummaries(gemini: Gemini, todo: { facts: string[] }[]): Promise<string[][]> {
  const { innings } = await gemini.write({
    instructions: INSTRUCTIONS,
    input: JSON.stringify(todo.map(({ facts }, id) => ({ id, sentences: facts }))),
    schema: reply,
  });
  const byId = new Map(innings.map(({ id, sentences }) => [id, sentences]));
  // The real Gemini ended every sentence with "!", so we also make sure of the calmer voice here.
  return todo.map((_, id) => (byId.get(id) ?? []).map((sentence) => calm(sentence.trim())));
}

/** Writes a few of the missing summaries. */
export async function writeSummaries(options: {
  pool: pg.Pool;
  gemini: Gemini;
  summaries: SummaryBook;
  stopping: AbortSignal;
}): Promise<void> {
  const { pool, gemini, summaries, stopping } = options;
  const todo = summaries.toWrite().slice(0, INNINGS_PER_REQUEST);
  const answers = await askForSummaries(gemini, todo);
  if (stopping.aborted) return;

  for (const [index, each] of todo.entries()) {
    const sentences = answers[index];
    const problem = summaries.offer(each, sentences);
    if (problem) {
      console.log(`Summary refused, ${problem}: ${sentences.join(' ')}`);
      continue;
    }
    const [score, ...highlights] = sentences;
    await pool.query(
      `INSERT INTO innings_summaries (script_id, ball_no, score, highlights, model)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (script_id, ball_no)
       DO UPDATE SET score = $3, highlights = $4, model = $5, created_at = now()`,
      [each.scriptId, each.ballNo, score, highlights, WRITING_MODEL],
    );
  }
}
