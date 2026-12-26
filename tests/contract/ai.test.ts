// Checks commentary and "Ask the match" from the outside, with a pretend Gemini.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AskResponse, BallsResponse, MatchesResponse } from '../../shared/api.ts';
import { factsFor } from '../../server/src/ai/commentaryPrompt.ts';
import { Gemini, GeminiError } from '../../server/src/ai/gemini.ts';
import { createPool } from '../../server/src/db/pool.ts';
import { startServer, type RunningServer } from '../../server/src/server.ts';
import { Fan } from './fan.ts';

const pool = createPool();
const settings = { pool, port: 0, ballIntervalMs: 20, jwtSecret: 'only-for-tests-not-a-real-secret-0000' };
const gemini = new Gemini('test-key', vi.fn());
let server: RunningServer;
let token: string;

const url = (path: string) => `http://localhost:${server.port}/api${path}`;
const post = (path: string, body: unknown, login = token) =>
  fetch(url(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login}` },
    body: JSON.stringify(body),
  });
const newFan = async () =>
  (await (await post('/auth/signup', { email: `${randomUUID()}@example.com`, password: 'cover-drive-4', name: 'Asha' }, '')).json()).token;

/** Until this is called, the pretend AI is asked for lines but does not answer. */
let wakeAi: () => void;
const aiIsAwake = new Promise<void>((resolve) => (wakeAi = resolve));

/** Rewords 3 of every 4 innings truthfully. The first one gets an extra number. */
function rewordAll(innings: { id: number; sentences: string[] }[]) {
  return innings.map(({ id, sentences }) => ({
    id,
    sentences: sentences.map((sentence) => (id === 0 ? `${sentence} That is 99!` : `And ${sentence}`)),
  }));
}

/** Writes a true line for each ball, except every third one, which has an invented number. */
let timesAsked = 0;
let summariesFail = false;
async function writeLines({ input }: { input: string }) {
  timesAsked += 1;
  await aiIsAwake;
  const facts = JSON.parse(input);
  if (facts[0].sentences) {
    if (summariesFail) throw new GeminiError('no quota');
    return { innings: rewordAll(facts) };
  }
  return {
    lines: (facts as ReturnType<typeof factsFor>[]).map(({ id, batter, mustInclude }) => ({
      id,
      line:
        id % 3 === 2
          ? `${batter} races to 99!`
          : `It is ${mustInclude.map((words) => words.split(' or ')[0]).join(' and ')} for ${batter}.`,
    })),
  };
}

beforeAll(async () => {
  await pool.query('DELETE FROM commentary');
  await pool.query('DELETE FROM innings_summaries');
  gemini.write = writeLines as unknown as Gemini['write'];
  gemini.choose = vi.fn().mockRejectedValue(new GeminiError('no quota'));
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  server = await startServer({ ...settings, gemini, commentaryPauseMs: 1 });
  token = await newFan();
});

afterAll(async () => {
  await server.stop();
  await pool.query('DELETE FROM commentary');
  await pool.query('DELETE FROM innings_summaries');
  await pool.end();
});

describe('commentary', () => {
  it('never makes a ball wait for the AI', async () => {
    const fan = new Fan(server.port, 'matchId=demo&since=0');
    await vi.waitUntil(() => timesAsked > 0 && fan.balls.length > 0);
    const seq = fan.seqs.at(-1)!;
    await vi.waitUntil(() => fan.seqs.at(-1)! > seq + 20, { timeout: 5_000 });
    fan.leave();
    expect(timesAsked).toBe(1); // Still waiting for its first answer.
    wakeAi();
  });

  it('comes with every ball, and AI lines appear once they are written', async () => {
    const fan = new Fan(server.port, 'matchId=demo&since=0');
    await vi.waitUntil(() => fan.balls.some((ball) => ball.commentary.source === 'ai'), { timeout: 10_000 });
    fan.leave();
    expect(fan.balls.every((ball) => ball.commentary.text.length > 0)).toBe(true);
    expect(fan.balls.some((ball) => ball.commentary.text.includes('99'))).toBe(false);
  });

  it('saves the good lines and never the invented ones', async () => {
    await vi.waitUntil(async () => {
      const { rows } = await pool.query('SELECT count(*)::int AS lines FROM commentary');
      return rows[0].lines > 50;
    }, { timeout: 10_000 });
    const { rows } = await pool.query(`SELECT 1 FROM commentary WHERE line LIKE '%99%'`);
    expect(rows).toEqual([]);
  });

  it('ends every innings with a summary, by AI when it is true and by code when it is not', async () => {
    const saved = await pool.query('SELECT score FROM innings_summaries');
    expect(saved.rows.length).toBeGreaterThan(8);
    expect(saved.rows.some(({ score }) => score.includes('99!'))).toBe(false);

    const { balls } = (await (await fetch(url('/matches/demo/balls?since=0'))).json()) as BallsResponse;
    balls.slice(0, -1).forEach((ball, index) => {
      const next = balls[index + 1];
      const endsInnings = next.innings !== ball.innings || next.run !== ball.run;
      expect(ball.inningsSummary?.highlights.length).toBe(endsInnings ? 3 : undefined);
    });
  });

  it('is kept after a restart, and works with no AI at all', async () => {
    await server.stop();
    server = await startServer(settings);
    const { balls } = (await (await fetch(url('/matches/demo/balls?since=0'))).json()) as BallsResponse;
    expect(new Set(balls.map((ball) => ball.commentary.source))).toContain('ai');
  });

  it('replaces lines from older instructions, and shows them until then', async () => {
    await server.stop();
    await pool.query(`UPDATE commentary SET version = 1, line = 'And ' || line`);
    const linesOf = async (version: number) =>
      (await pool.query('SELECT line FROM commentary WHERE version = $1', [version])).rows.length;
    const older = await linesOf(1);

    server = await startServer(settings); // No AI yet, so nothing is replaced.
    const { balls } = (await (await fetch(url('/matches/demo/balls?since=0'))).json()) as BallsResponse;
    expect(balls.some(({ commentary }) => commentary.text.startsWith('And It is'))).toBe(true);

    await server.stop();
    summariesFail = true; // Which must not stop the commentary.
    await pool.query('DELETE FROM innings_summaries');
    server = await startServer({ ...settings, gemini, commentaryPauseMs: 1 });
    await vi.waitUntil(async () => (await linesOf(1)) < older, { timeout: 4_000 });
    expect(await linesOf(2)).toBeGreaterThan(0);
  });
});

describe('POST /api/matches/:id/ask', () => {
  const ask = async (question: string) =>
    (await (await post('/matches/demo/ask', { question })).json()) as AskResponse;

  it('gives the same top scorer as adding up the balls from the API', async () => {
    const { answer, answered, ballSeq } = await ask('Who is the top scorer?');
    expect(answered).toBe(true);

    const { balls } = (await (await fetch(url('/matches/demo/balls?since=0'))).json()) as BallsResponse;
    const { run } = balls.find((ball) => ball.seq === ballSeq)!;
    const totals = new Map<string, number>();
    for (const ball of balls) {
      if (ball.run !== run || ball.seq > ballSeq) continue;
      totals.set(ball.batter, (totals.get(ball.batter) ?? 0) + ball.runs);
    }
    const [name, runs] = [...totals].toSorted((a, b) => b[1] - a[1])[0];
    if (runs > 0) expect(answer).toContain(`${name} with ${runs} off`);
    else expect(answer).toContain('Nobody has scored');
  });

  it('gives the score at the ball it names', async () => {
    const { answer, ballSeq } = await ask("What's the score?");
    const { balls } = (await (await fetch(url(`/matches/demo/balls?since=${ballSeq - 1}`))).json()) as BallsResponse;
    const { score, battingTeam } = balls[0];
    expect(answer).toContain(`${battingTeam} are ${score.runs}/${score.wickets} after ${score.overs} overs`);
  });

  it('says so when the data cannot answer', async () => {
    const { answer, answered } = await ask('Who will win?');
    expect(answered).toBe(false);
    expect(answer).toContain("can't answer that");
  });

  it('needs a login, a real match and a question', async () => {
    expect((await post('/matches/demo/ask', { question: 'score' }, '')).status).toBe(401);
    expect((await post('/matches/nope/ask', { question: 'score' })).status).toBe(404);
    expect((await post('/matches/demo/ask', {})).status).toBe(400);
    expect((await post('/matches/demo/ask', { question: '  ' })).status).toBe(400);
    expect((await post('/matches/demo/ask', { question: 'x'.repeat(301) })).status).toBe(400);
  });

  it('slows down one fan who asks too much, but not the others', async () => {
    const [busy, calm] = [await newFan(), await newFan()];
    const answers = await Promise.all(
      Array.from({ length: 31 }, () => post('/matches/demo/ask', { question: 'score' }, busy)),
    );
    expect(answers.filter(({ status }) => status === 429)).toHaveLength(1);
    expect((await post('/matches/demo/ask', { question: 'score' }, calm)).status).toBe(200);
  });
});

it('lists the match with commentary on its newest ball', async () => {
  const { matches } = (await (await fetch(url('/matches'))).json()) as MatchesResponse;
  expect(matches[0].lastBall?.commentary.text).toBeTruthy();
});
