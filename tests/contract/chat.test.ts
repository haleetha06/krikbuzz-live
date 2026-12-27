// Checks fan chat from the outside, against a real, migrated database.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from '../../shared/messages.ts';
import { Gemini, GeminiError } from '../../server/src/ai/gemini.ts';
import { createPool } from '../../server/src/db/pool.ts';
import { startServer, type RunningServer } from '../../server/src/server.ts';
import { countFrom, Fan } from './fan.ts';

const BALL_INTERVAL_MS = 50;
const pool = createPool();
/** Stands in for Google. Each test can choose its answer. */
const yesNo = vi.fn<Gemini['yesNo']>();
let server: RunningServer;

async function request(path: string, body?: unknown, token?: string, method?: 'DELETE') {
  const response = await fetch(`http://localhost:${server.port}/api${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });
  const retryAfter = response.headers.get('retry-after');
  return { status: response.status, retryAfter, body: await response.json() };
}

const signup = (name = 'Asha') =>
  request('/auth/signup', { email: `${randomUUID()}@example.com`, password: 'cover-drive-4', name });
const newToken = async (): Promise<string> => (await signup()).body.token;
const say = (text: unknown, token?: string) => request('/matches/demo/chat', { text }, token);
const history = async (): Promise<ChatMessage[]> =>
  (await request('/matches/demo/chat')).body.messages;

beforeAll(async () => {
  yesNo.mockResolvedValue(0);
  const gemini = new Gemini('test-key');
  gemini.yesNo = yesNo;
  server = await startServer({
    pool,
    port: 0,
    ballIntervalMs: BALL_INTERVAL_MS,
    jwtSecret: 'only-for-tests-not-a-real-secret-0000',
    gemini,
  });
});

afterAll(async () => {
  await server.stop();
  await pool.end();
});

describe('sending a message', () => {
  it('returns it, saves it and sends it to every fan within a second', async () => {
    const fans = [1, 2].map(() => new Fan(server.port, 'matchId=demo&since=0'));
    await vi.waitUntil(() => fans.every((fan) => fan.balls.length > 0));
    const { body: asha } = await signup();

    const text = `What a <b>shot</b>! 🔥 ${randomUUID()}`;
    const { status, body } = await say(`  ${text}\n`, asha.token);
    expect(status).toBe(201);
    expect(body.message).toEqual({
      id: expect.any(Number),
      matchId: 'demo',
      user: { id: asha.user.id, name: 'Asha' }, // Never the email.
      text,
      createdAt: expect.any(String),
    });
    await vi.waitUntil(() => fans.every((fan) => fan.chat.length > 0), 1_000);
    fans.forEach((fan) => fan.leave());
    for (const fan of fans) expect(fan.chat).toEqual([body.message]);
    expect((await history()).at(-1)).toEqual(body.message); // Read without logging in.
  });

  it('needs a login, a known match and some text', async () => {
    const token = await newToken();
    expect((await say('hello')).status).toBe(401);
    expect((await request('/matches/nope/chat', { text: 'hello' }, token)).status).toBe(404);
    expect((await request('/matches/nope/chat')).status).toBe(404);
    for (const text of [undefined, 7, '', ' \n ', '\u200b', '\u0000', 'a'.repeat(301)]) {
      expect((await say(text, token)).status).toBe(400);
    }
    expect((await say('🏏'.repeat(150), token)).status).toBe(201);
  });
});

describe('the limit of 5 messages in 10 seconds', () => {
  it('refuses the 6th, even when they are sent together, and only for that fan', async () => {
    const token = await newToken();
    const results = await Promise.all(countFrom(1, 6).map((n) => say(`message ${n}`, token)));
    expect(results.map(({ status }) => status).toSorted()).toEqual([201, 201, 201, 201, 201, 429]);
    const refused = results.find(({ status }) => status === 429);
    expect(Number(refused?.retryAfter)).toBeGreaterThan(0);
    expect((await say('hello', await newToken())).status).toBe(201);
  });
});

describe('moderation', () => {
  it('blocks abuse with 422, and nobody sees it', async () => {
    const token = await newToken();
    const fan = new Fan(server.port, 'matchId=demo&since=0');
    await vi.waitUntil(() => fan.balls.length > 0);

    yesNo.mockClear();
    expect((await say('you are a stupid idiot', token)).status).toBe(422);
    expect(yesNo).not.toHaveBeenCalled(); // The word list was enough.
    yesNo.mockResolvedValueOnce(0.9);
    expect((await say('abuse only the AI understands', token)).status).toBe(422);
    const { body } = await say('good over', token);

    await vi.waitUntil(() => fan.chat.length > 0);
    fan.leave();
    expect(fan.chat).toEqual([body.message]);
    expect((await history()).slice(-1)).toEqual([body.message]);
    const { rows } = await pool.query('SELECT 1 FROM chat_messages WHERE text LIKE $1', ['abuse only%']);
    expect(rows).toEqual([]);
  });

  it('still works when the AI fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const token = await newToken();
    yesNo.mockRejectedValueOnce(new GeminiError('Gemini answered 429'));
    expect((await say('great catch', token)).status).toBe(201);
    expect((await say('chutiya', token)).status).toBe(422);
    log.mockRestore();
  });

  it('never delays a ball, however slow the AI is', async () => {
    const answers: ((chance: number) => void)[] = [];
    yesNo.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const tokens = await Promise.all(countFrom(1, 10).map(newToken));
    const fan = new Fan(server.port, 'matchId=demo&since=0');
    await vi.waitUntil(() => fan.balls.length > 0);

    const waiting = tokens.map((token) => say('slow to check', token));
    await vi.waitUntil(() => answers.length === 10);
    const before = fan.balls.length;
    await vi.waitUntil(() => fan.balls.length >= before + 10, 10 * BALL_INTERVAL_MS + 1_000);

    answers.forEach((answer) => answer(0));
    yesNo.mockReset().mockResolvedValue(0);
    expect((await Promise.all(waiting)).every(({ status }) => status === 201)).toBe(true);
    fan.leave();
  });
});

describe('deleting a message', () => {
  const remove = (id: unknown, token?: string, match = 'demo') =>
    request(`/matches/${match}/chat/${id}`, undefined, token, 'DELETE');

  it('takes it away from every fan and from the database, and only that one', async () => {
    const admin = (await signup('Admin')).body;
    await pool.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [admin.user.id]);
    const token = await newToken();
    const bad = (await say('something that slipped through', token)).body.message;
    const good = (await say('lovely over', token)).body.message;
    const fans = [1, 2].map(() => new Fan(server.port, 'matchId=demo&since=0'));
    await vi.waitUntil(() => fans.every((fan) => fan.balls.length > 0));

    expect(await remove(bad.id, admin.token)).toMatchObject({ status: 200, body: { deleted: bad.id } });
    await vi.waitUntil(() => fans.every((fan) => fan.deletedChat.length > 0), 1_000);
    expect((await remove(bad.id, admin.token)).status).toBe(404); // It is already gone.
    fans.forEach((fan) => fan.leave());
    for (const fan of fans) expect(fan.deletedChat).toEqual([bad.id]);
    const ids = (await history()).map(({ id }) => id);
    expect(ids).not.toContain(bad.id);
    expect(ids).toContain(good.id);

    expect((await remove(good.id, admin.token, 'nope')).status).toBe(404);
    for (const id of ['abc', '-1', '1.5', '9'.repeat(30)]) {
      expect((await remove(id, admin.token)).status).toBe(400);
    }
  });

  it('is refused for guests, and for a fan who did not write it', async () => {
    const { id } = (await say('my own message', await newToken())).body.message;
    expect((await remove(id)).status).toBe(401);
    expect((await remove(id, await newToken())).status).toBe(403);
    expect((await history()).map((message) => message.id)).toContain(id);
  });

  it('works for the fan who wrote it, and reaches the others within a second', async () => {
    const token = await newToken();
    const { id } = (await say('typed too fast', token)).body.message;
    const other = new Fan(server.port, 'matchId=demo&since=0');
    await vi.waitUntil(() => other.balls.length > 0);
    expect(await remove(id, token)).toMatchObject({ status: 200, body: { deleted: id } });
    await vi.waitUntil(() => other.deletedChat.length > 0, 1_000);
    other.leave();
    expect(other.deletedChat).toEqual([id]);
    expect((await history()).map((message) => message.id)).not.toContain(id);
    expect((await remove(id, token)).status).toBe(404);
  });
});

it('returns the newest 50 messages, oldest first', async () => {
  const { body } = await signup();
  await pool.query(
    `INSERT INTO chat_messages (match_id, user_id, text)
     SELECT 'demo', $1, 'old ' || n FROM generate_series(1, 60) n ORDER BY n`,
    [body.user.id],
  );
  expect((await history()).map(({ text }) => text)).toEqual(countFrom(11, 50).map((n) => `old ${n}`));
});

it('does not let anyone sign up with an abusive name', async () => {
  const { status, body } = await signup('Chutiya');
  expect(status).toBe(400);
  expect(body.fields).toEqual({ name: 'Choose a different name' });
});
