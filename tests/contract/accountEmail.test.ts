// Checks forgot password and confirming an email, with a pretend email script.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureAdmin } from '../../server/src/auth/admin.ts';
import { Mailer } from '../../server/src/auth/mailer.ts';
import { createPool } from '../../server/src/db/pool.ts';
import { UserStore } from '../../server/src/db/users.ts';
import { startServer, type RunningServer } from '../../server/src/server.ts';
import { Fan } from './fan.ts';

const pool = createPool();
const settings = { pool, port: 0, ballIntervalMs: 50, jwtSecret: 'only-for-tests-not-a-real-secret-0000' };
const APP_URL = 'https://krikbuzz.example';
const OLD = 'cover-drive-4';
const NEW = 'square-cut-6';
const sent: { to: string; subject: string; text: string }[] = [];
let scriptAnswer = 'sent';
let mailer: Mailer;
let server: RunningServer;
let callers = 0;

/** Each call comes from its own address unless one is given, so the limits don't mix. */
async function call(path: string, body?: unknown, token?: string, from = `198.51.100.${(callers += 1)}`) {
  const response = await fetch(`http://localhost:${server.port}/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': from,
      Host: 'evil.example',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function newFan() {
  const email = `${randomUUID()}@example.com`;
  const { body } = await call('/auth/signup', { email, password: OLD, name: 'Asha' });
  return { email, id: body.user.id as string, token: body.token as string };
}

const logIn = (email: string, password: string) => call('/auth/login', { email, password });
const linksTo = (email: string) =>
  sent.filter(({ to }) => to === email).flatMap(({ text }) => /#(?:reset|confirm)=(\S+)/.exec(text)?.[1] ?? []);

async function askForLink(email: string): Promise<string> {
  const before = linksTo(email).length;
  expect((await call('/auth/forgot', { email })).status).toBe(202);
  await vi.waitUntil(() => linksTo(email).length > before);
  return linksTo(email).at(-1)!;
}

beforeAll(async () => {
  mailer = new Mailer('https://script.example', 'secret', async (_url, request) => {
    if (scriptAnswer === 'sent') sent.push(JSON.parse(String(request?.body)));
    return new Response(scriptAnswer);
  });
  server = await startServer({ ...settings, mailer, appUrl: APP_URL });
});

beforeEach(() => {
  scriptAnswer = 'sent';
});

afterAll(async () => {
  await server.stop();
  await pool.end();
});

describe('forgot password', () => {
  it('sets a new password once, and ends every earlier login', async () => {
    const fan = await newFan();
    const link = await askForLink(fan.email);
    expect(sent.at(-1)!.text).toContain(`${APP_URL}/#reset=${link}`);

    expect((await call('/auth/reset', { token: link, password: '123' })).body.fields).toHaveProperty('password');
    expect(await call('/auth/reset', { token: link, password: NEW })).toEqual({ status: 200, body: { changed: true } });
    expect((await call('/auth/reset', { token: link, password: 'third-try' })).status).toBe(400);

    expect((await logIn(fan.email, OLD)).status).toBe(401);
    const fresh = await logIn(fan.email, NEW);
    expect(fresh.status).toBe(200);
    expect((await call('/rooms', undefined, fan.token)).status).toBe(401);
    expect((await call('/rooms', undefined, fresh.body.token)).status).toBe(200);
    await vi.waitUntil(() => sent.some(({ to, subject }) => to === fan.email && subject.includes('was changed')));
  });

  it('answers the same for an unknown email, and sends nothing', async () => {
    const { email } = await newFan();
    const known = await call('/auth/forgot', { email });
    const nobody = `${randomUUID()}@example.com`;
    expect(await call('/auth/forgot', { email: nobody })).toEqual(known);
    await vi.waitUntil(() => linksTo(email).length === 1);
    expect(linksTo(nobody)).toEqual([]);
  });

  it('keeps only a hash of the link, and refuses it after 30 minutes', async () => {
    const { email, id } = await newFan();
    const link = await askForLink(email);
    const { rows } = await pool.query('SELECT * FROM email_links WHERE user_id = $1', [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash.toString('base64url')).not.toBe(link);
    expect(rows[0].expires_at - Date.now()).toBeLessThanOrEqual(30 * 60_000 + 2_000);
    await pool.query('UPDATE email_links SET expires_at = now() WHERE user_id = $1', [id]);
    expect((await call('/auth/reset', { token: link, password: NEW })).status).toBe(400);
    expect((await logIn(email, OLD)).status).toBe(200);
  });

  it('works once when used twice together, and ends the other links', async () => {
    const { email } = await newFan();
    const other = await askForLink(email);
    const link = await askForLink(email);
    const tries = await Promise.all(
      [NEW, 'late-cut-22'].map((password) => call('/auth/reset', { token: link, password })),
    );
    expect(tries.map(({ status }) => status).toSorted()).toEqual([200, 400]);
    expect((await call('/auth/reset', { token: other, password: 'pull-shot-1' })).status).toBe(400);
  });

  it('lets someone back in who was paused after 10 wrong passwords', async () => {
    const { email } = await newFan();
    for (let i = 0; i < 10; i += 1) await logIn(email, 'wrong');
    expect((await logIn(email, OLD)).status).toBe(429);
    await call('/auth/reset', { token: await askForLink(email), password: NEW });
    expect((await logIn(email, NEW)).status).toBe(200);
  });

  it('stops room messages to a phone that was logged in before', async () => {
    const { email, token } = await newFan();
    const { room } = (await call('/rooms', { name: 'Friends' }, token)).body;
    const phone = new Fan(server.port, 'matchId=demo&since=0');
    await vi.waitUntil(() => phone.history);
    phone.send({ type: 'watch-room', roomId: room.id, token });
    await vi.waitUntil(() => phone.openRooms.length === 1);

    await call('/auth/reset', { token: await askForLink(email), password: NEW });
    phone.send({ type: 'watch-room', roomId: room.id, token }); // The old login can't open it again.
    const fresh = (await logIn(email, NEW)).body.token;
    expect((await call(`/rooms/${room.id}/chat`, { text: 'only for me' }, fresh)).status).toBe(201);
    const seen = phone.balls.length;
    await vi.waitUntil(() => phone.balls.length > seen + 3);
    phone.leave();
    expect(phone.openRooms).toHaveLength(1);
    expect(phone.roomChat).toEqual([]);
  });

  it('sends one inbox 3 emails an hour, without saying so', async () => {
    const { email } = await newFan();
    for (let i = 0; i < 5; i += 1) expect((await call('/auth/forgot', { email })).status).toBe(202);
    await vi.waitUntil(() => linksTo(email).length === 3);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(linksTo(email)).toHaveLength(3);
  });

  it('refuses the 11th email asked for from one address in an hour', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      statuses.push((await call('/auth/forgot', { email: `${randomUUID()}@example.com` }, undefined, '203.0.113.50')).status);
    }
    expect(statuses).toEqual([...Array(10).fill(202), 429]);
  });

  it('never sends a link for the admin account', async () => {
    const email = `${randomUUID()}@example.com`;
    await ensureAdmin(new UserStore(pool), email, 'a-long-admin-password');
    expect((await call('/auth/forgot', { email })).status).toBe(202);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(linksTo(email)).toEqual([]);
    await pool.query('DELETE FROM users WHERE email = $1', [email]);
  });
});

describe('confirming an email', () => {
  it('is only an offer, and the link works once', async () => {
    const { email, token } = await newFan();
    expect((await call('/rooms', undefined, token)).status).toBe(200);
    expect((await call('/auth/email', undefined, token)).body).toEqual({ canSend: true, isConfirmed: false });
    expect((await call('/auth/confirm/send', {})).status).toBe(401);
    expect((await call('/auth/confirm/send', {}, token)).status).toBe(202);
    const [link] = linksTo(email);

    // A link for one thing can't be used for the other.
    expect((await call('/auth/reset', { token: link, password: NEW })).status).toBe(400);
    expect((await call('/auth/confirm', { token: link })).status).toBe(200);
    expect((await call('/auth/confirm', { token: link })).status).toBe(400);
    expect((await call('/auth/email', undefined, token)).body.isConfirmed).toBe(true);
  });
});

describe('when emails do not work', () => {
  it('stops offering them after a failure, and everything else goes on', async () => {
    const { email, token } = await newFan();
    scriptAnswer = '<html>Service invoked too many times for one day: email.</html>';
    expect((await call('/auth/confirm/send', {}, token)).status).toBe(503);
    expect((await call('/auth/email')).body).toEqual({ canSend: false, isConfirmed: null });
    expect((await call('/auth/forgot', { email })).status).toBe(503);
    expect((await logIn(email, OLD)).status).toBe(200);
  });

  it('never offers them without a script', async () => {
    const plain = await startServer(settings);
    const url = `http://localhost:${plain.port}/api/auth`;
    expect(await (await fetch(`${url}/email`)).json()).toEqual({ canSend: false, isConfirmed: null });
    const forgot = await fetch(`${url}/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'asha@example.com' }),
    });
    expect(forgot.status).toBe(503);
    await plain.stop();
  });
});
