// Checks accounts and roles from the outside, against a real, migrated database.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AuthResponse, SimulateResponse } from '../../shared/api.ts';
import { ensureAdmin } from '../../server/src/auth/admin.ts';
import { createPool } from '../../server/src/db/pool.ts';
import { UserStore } from '../../server/src/db/users.ts';
import { startServer, type RunningServer } from '../../server/src/server.ts';
import { countFrom, Fan } from './fan.ts';

const pool = createPool();
const users = new UserStore(pool);
const newEmail = () => `${randomUUID()}@example.com`;
const adminEmail = newEmail();
const PASSWORD = 'cover-drive-4';
let server: RunningServer;

async function post(path: string, body: unknown, token?: string) {
  const response = await fetch(`http://localhost:${server.port}/api${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

const signup = (extra: object = {}) =>
  post('/auth/signup', { email: newEmail(), password: PASSWORD, name: 'Asha', ...extra });
const tokenOf = (result: { body: AuthResponse }) => result.body.token;

beforeAll(async () => {
  await ensureAdmin(users, adminEmail, PASSWORD);
  server = await startServer({
    pool,
    port: 0,
    ballIntervalMs: 50,
    jwtSecret: 'only-for-tests-not-a-real-secret-0000',
  });
});

afterAll(async () => {
  await server.stop();
  await pool.query('DELETE FROM users WHERE email = $1', [adminEmail]);
  await pool.end();
});

describe('signing up', () => {
  it('returns a token and the new fan, without the password', async () => {
    const email = newEmail();
    const { status, body } = await signup({ email });
    expect(status).toBe(201);
    expect(body).toEqual({
      token: expect.any(String),
      user: { id: expect.any(String), email, name: 'Asha', role: 'fan' },
    });
  });

  it('ignores a role in the request', async () => {
    expect((await signup({ role: 'admin' })).body.user.role).toBe('fan');
  });

  it('refuses an email that is taken, whatever its capitals', async () => {
    const email = newEmail();
    await signup({ email });
    expect((await signup({ email: email.toUpperCase() })).status).toBe(409);
  });

  it('creates one account when the same email is sent twice at once', async () => {
    const email = newEmail();
    const results = await Promise.all([signup({ email }), signup({ email })]);
    expect(results.map((result) => result.status).toSorted()).toEqual([201, 409]);
  });

  it('says which field is wrong', async () => {
    const { status, body } = await signup({ email: 'nope', password: '123' });
    expect(status).toBe(400);
    expect(Object.keys(body.fields)).toEqual(['email', 'password']);
    expect((await post('/auth/signup', {})).status).toBe(400);
    expect((await post('/auth/signup', '{broken')).status).toBe(400);
  });

  it('refuses a name nobody can see, and keeps names in any script', async () => {
    for (const name of ['\u200b', '\u200b \u2060', 'a\u0000b']) {
      const { status, body } = await signup({ name });
      expect(status).toBe(400);
      expect(body.fields).toEqual({ name: 'Enter your name' });
    }
    for (const name of ['அருண்', 'José', '🏏']) expect((await signup({ name })).status).toBe(201);
  });
});

describe('logging in', () => {
  it('works with the right password only', async () => {
    const email = newEmail();
    await signup({ email });
    const right = await post('/auth/login', { email, password: PASSWORD });
    expect(right.status).toBe(200);
    expect(right.body.user.email).toBe(email);

    const wrong = await post('/auth/login', { email, password: 'wrong' });
    const unknown = await post('/auth/login', { email: newEmail(), password: PASSWORD });
    expect(wrong.status).toBe(401);
    expect(unknown).toEqual(wrong); // Gives no hint about who has an account.
  });

  it('pauses after 10 wrong passwords, even when they are sent together', async () => {
    const email = newEmail();
    const guesses = Array.from({ length: 15 }, () => post('/auth/login', { email, password: 'x' }));
    const statuses = (await Promise.all(guesses)).map((result) => result.status);
    expect(statuses.filter((status) => status === 401)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(5);
  });
});

describe('one account logging in from many places at once', () => {
  it('lets every correct password in', async () => {
    const email = newEmail();
    await signup({ email });
    const logins = Array.from({ length: 30 }, () => post('/auth/login', { email, password: PASSWORD }));
    const statuses = (await Promise.all(logins)).map((result) => result.status);
    expect(new Set(statuses)).toEqual(new Set([200]));
  });
});

describe('POST /api/matches/:id/simulate', () => {
  it('needs a valid token, and an admin', async () => {
    expect((await post('/matches/demo/simulate', {})).status).toBe(401);
    expect((await post('/matches/demo/simulate', {}, 'made-up')).status).toBe(401);
    const fan = tokenOf(await signup());
    expect((await post('/matches/demo/simulate', {}, fan)).status).toBe(403);
  });

  it('uses the role in the database now, not when the token was made', async () => {
    const { body } = await signup();
    await pool.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [body.user.id]);
    expect((await post('/matches/demo/simulate', {}, body.token)).status).toBe(200);
    await pool.query(`UPDATE users SET role = 'fan' WHERE id = $1`, [body.user.id]);
    expect((await post('/matches/demo/simulate', {}, body.token)).status).toBe(403);
  });

  it('plays balls for an admin, in order for every fan, beside the normal match', async () => {
    const admin = tokenOf(await post('/auth/login', { email: adminEmail, password: PASSWORD }));
    const fan = new Fan(server.port, 'matchId=demo&since=0');
    await vi.waitUntil(() => fan.balls.length > 0);

    const results = await Promise.all(
      [1, 2, 3].map(() => post('/matches/demo/simulate', { balls: 10 }, admin)),
    );
    const lastSeq = Math.max(...results.map(({ body }) => (body as SimulateResponse).lastSeq));
    await vi.waitUntil(() => fan.seqs.at(-1)! >= lastSeq);
    fan.leave();
    expect(results.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(fan.seqs).toEqual(countFrom(fan.seqs[0], fan.seqs.length));
  });

  it('refuses an unknown match and a silly number of balls', async () => {
    const admin = tokenOf(await post('/auth/login', { email: adminEmail, password: PASSWORD }));
    expect((await post('/matches/nope/simulate', {}, admin)).status).toBe(404);
    expect((await post('/matches/demo/simulate', { balls: 5_000 }, admin)).status).toBe(400);
  });
});

describe('a flood of requests from one address', () => {
  it('is slowed down with 429, while the health check still answers', async () => {
    const url = `http://localhost:${server.port}/api`;
    // Another address, so the other tests are not slowed down.
    const headers = { 'CF-Connecting-IP': '203.0.113.9' };
    let last = 0;
    for (let sent = 0; sent < 6_300 && last !== 429; sent += 100) {
      const batch = Array.from({ length: 100 }, () => fetch(`${url}/nope`, { headers }));
      last = Math.max(...(await Promise.all(batch)).map((response) => response.status));
    }
    expect(last).toBe(429);
    expect((await fetch(`${url}/health`, { headers })).status).toBe(200);
    expect((await fetch(`${url}/matches`)).status).toBe(200);
  });
});

describe('the admin account', () => {
  it('is never given to a fan who signed up with that email first', async () => {
    const email = newEmail();
    await signup({ email });
    await ensureAdmin(users, email, 'another-password');
    const found = await users.findByEmail(email);
    expect(found?.user.role).toBe('fan');
    expect((await post('/auth/login', { email, password: PASSWORD })).status).toBe(200);
  });

  it('needs a long password', async () => {
    await expect(ensureAdmin(users, newEmail(), 'short')).rejects.toThrow('ADMIN_PASSWORD');
  });

  it('gets a new password when the setting changes', async () => {
    await ensureAdmin(users, adminEmail, 'new-password');
    expect((await post('/auth/login', { email: adminEmail, password: 'new-password' })).status).toBe(200);
    await ensureAdmin(users, adminEmail, PASSWORD);
  });
});
