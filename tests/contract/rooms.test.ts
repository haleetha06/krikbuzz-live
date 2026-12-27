// Checks chat rooms from the outside, against a real, migrated database.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Room } from '../../shared/api.ts';
import { Gemini } from '../../server/src/ai/gemini.ts';
import { createPool } from '../../server/src/db/pool.ts';
import { startServer, type RunningServer } from '../../server/src/server.ts';
import { TEAMS } from '../../server/src/sim/teams.ts';
import { countFrom, Fan } from './fan.ts';

const pool = createPool();
/** Stands in for Google. Each test can choose its answer. */
const yesNo = vi.fn<Gemini['yesNo']>();
let server: RunningServer;

async function request(path: string, token?: string, body?: unknown, method?: 'DELETE') {
  const response = await fetch(`http://localhost:${server.port}/api${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function newToken(name = 'Asha'): Promise<string> {
  const account = { email: `${randomUUID()}@example.com`, password: 'cover-drive-4', name };
  return (await request('/auth/signup', undefined, account)).body.token;
}

async function newRoom(token: string, name = 'Hostel gang'): Promise<Room> {
  return (await request('/rooms', token, { name })).body.room;
}

const join = (token: string, by: object) => request('/rooms/join', token, by);
const say = (room: Room, token: string, text: string) =>
  request(`/rooms/${room.id}/chat`, token, { text });
const history = (room: Room, token?: string) => request(`/rooms/${room.id}/chat`, token);

/** Connects like the app does, and opens the room. */
async function watch(room: Room, token: string): Promise<Fan> {
  const fan = new Fan(server.port, 'matchId=demo&since=0');
  await vi.waitUntil(() => fan.history);
  fan.send({ type: 'watch-room', roomId: room.id, token });
  return fan;
}

/** Long enough for a message to arrive if it was wrongly sent. The server has answered by then. */
async function settled(fan: Fan): Promise<void> {
  const before = fan.balls.length;
  await vi.waitUntil(() => fan.balls.length > before + 2);
}

beforeAll(async () => {
  yesNo.mockResolvedValue(0);
  const gemini = new Gemini('test-key');
  gemini.yesNo = yesNo;
  server = await startServer({
    pool,
    port: 0,
    ballIntervalMs: 50,
    jwtSecret: 'only-for-tests-not-a-real-secret-0000',
    gemini,
  });
});

afterAll(async () => {
  await server.stop();
  await pool.end();
});

describe('making and joining a room', () => {
  it('gives a code that a friend can type in their own way', async () => {
    const [asha, ravi] = await Promise.all([newToken(), newToken('Ravi')]);
    const { status, body } = await request('/rooms', asha, { name: '  Hostel gang ' });
    expect(status).toBe(201);
    expect(body.room).toEqual({
      id: expect.any(String),
      name: 'Hostel gang',
      code: expect.stringMatching(/^[B-Z2-9]{6}$/),
      team: null,
      members: 1,
    });

    const { code } = body.room;
    const typed = ` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)}`;
    const joined = await join(ravi, { code: typed });
    expect(joined).toEqual({ status: 200, body: { room: { ...body.room, members: 2 } } });
    // Joining again changes nothing.
    expect((await join(ravi, { code })).body.room.members).toBe(2);
    expect((await request('/rooms', ravi)).body).toEqual({ rooms: [joined.body.room] });
  });

  it('keeps the rooms with the account, so they are there on another phone', async () => {
    const account = { email: `${randomUUID()}@example.com`, password: 'cover-drive-4' };
    const first = await request('/auth/signup', undefined, { ...account, name: 'Asha' });
    const room = await newRoom(first.body.token);
    await say(room, first.body.token, 'from my first phone');

    const { token } = (await request('/auth/login', undefined, account)).body;
    expect((await request('/rooms', token)).body.rooms).toEqual([room]);
    expect((await history(room, token)).body.messages).toHaveLength(1);
  });

  it('has a room for the fans of every team', async () => {
    const token = await newToken();
    for (const { name } of TEAMS) {
      const { status, body } = await join(token, { team: name });
      expect(status).toBe(200);
      expect(body.room).toMatchObject({ team: name, code: null });
    }
    expect((await request('/rooms', token)).body.rooms).toHaveLength(TEAMS.length);
  });

  it('refuses guests, wrong codes and unfit names', async () => {
    const token = await newToken();
    expect((await request('/rooms')).status).toBe(401);
    expect((await request('/rooms', undefined, { name: 'x' })).status).toBe(401);
    expect((await join(token, { code: 'BCDFG' })).status).toBe(404);
    for (const by of [{}, { code: '' }, { code: ' - ' }, { code: 7 }, { team: 'Nobody XI' }]) {
      expect((await join(token, by)).status).toBe(400);
    }
    for (const name of [undefined, '', ' ', 'a'.repeat(31)]) {
      expect((await request('/rooms', token, { name })).status).toBe(400);
    }
    expect((await request('/rooms', token, { name: 'chutiya gang' })).status).toBe(422);
    expect((await request('/rooms', token)).body.rooms).toEqual([]);
  });

  it('slows down guessing codes and making rooms', async () => {
    const token = await newToken();
    const guesses = await Promise.all(countFrom(1, 11).map(() => join(token, { code: 'BCDFG' })));
    expect(guesses.filter(({ status }) => status === 429)).toHaveLength(1);
    const made = await Promise.all(
      countFrom(1, 6).map((n) => request('/rooms', token, { name: `Room ${n}` })),
    );
    expect(made.filter(({ status }) => status === 429)).toHaveLength(1);
  });

  it('allows 20 rooms at a time', async () => {
    const token = await newToken();
    const { id } = (await pool.query(
      'SELECT id FROM users ORDER BY created_at DESC LIMIT 1',
    )).rows[0];
    await pool.query(
      `WITH made AS (INSERT INTO rooms (name, code)
         SELECT 'Room ' || n, left(gen_random_uuid()::text, 13) FROM generate_series(1, 20) n
         RETURNING id)
       INSERT INTO room_members (room_id, user_id) SELECT id, $1 FROM made`,
      [id],
    );
    expect((await join(token, { team: TEAMS[0].name })).status).toBe(409);
    expect((await request('/rooms', token, { name: 'One more' })).status).toBe(409);
    // These tries count too, so a fan with a full list cannot ask the database without end.
    const more = await Promise.all(countFrom(2, 10).map(() => join(token, { code: 'BCDFG' })));
    expect(more.filter(({ status }) => status === 429)).toHaveLength(1);
  });
});

describe('only members', () => {
  it('get a message, within a second, and it stays out of the public chat', async () => {
    const [asha, ravi, stranger] = await Promise.all([newToken(), newToken('Ravi'), newToken()]);
    const room = await newRoom(asha);
    await join(ravi, { code: room.code });
    const inRoom = await watch(room, ravi);
    const outside = await watch(room, stranger); // Asks for the room, but is not a member.
    const forged = await watch(room, 'not-a-token');
    await vi.waitUntil(() => inRoom.openRooms.length > 0);

    const text = `Only for us ${randomUUID()}`;
    const { status, body } = await say(room, asha, text);
    expect(status).toBe(201);
    expect(body.message).toMatchObject({ roomId: room.id, text, user: { name: 'Asha' } });
    await vi.waitUntil(() => inRoom.roomChat.length > 0, 1_000);
    expect(inRoom.roomChat).toEqual([body.message]);
    expect((await history(room, ravi)).body).toEqual({ messages: [body.message] });

    await Promise.all([outside, forged].map(settled));
    for (const fan of [outside, forged]) {
      expect(fan.openRooms).toEqual([]);
      expect(fan.roomChat).toEqual([]);
    }
    for (const fan of [inRoom, outside, forged]) {
      expect(fan.chat).toEqual([]);
      fan.leave();
    }
    const publicChat = await request('/matches/demo/chat');
    expect(JSON.stringify(publicChat.body)).not.toContain(text);
  });

  it('can read and write, and a stranger learns nothing about which rooms exist', async () => {
    const [asha, stranger] = await Promise.all([newToken(), newToken()]);
    const room = await newRoom(asha);
    const noRoom = { ...room, id: randomUUID() };
    const badId = { ...room, id: 'x' };
    yesNo.mockClear();
    for (const place of [room, noRoom, badId]) {
      const refused = { status: 403, body: { error: 'You are not in this room' } };
      expect(await history(place, stranger)).toEqual(refused);
      expect(await say(place, stranger, 'let me in')).toEqual(refused);
    }
    expect(yesNo).not.toHaveBeenCalled();
    expect((await history(room)).status).toBe(401);
  });

  it('stops at once for a fan who leaves, on every phone they have open', async () => {
    const [asha, ravi] = await Promise.all([newToken(), newToken('Ravi')]);
    const room = await newRoom(asha);
    await join(ravi, { code: room.code });
    const phones = await Promise.all([watch(room, ravi), watch(room, ravi)]);
    await vi.waitUntil(() => phones.every((phone) => phone.openRooms.length > 0));

    expect(await request(`/rooms/${room.id}/leave`, ravi, {})).toEqual({
      status: 200, body: { left: true },
    });
    expect((await say(room, asha, 'has he gone?')).status).toBe(201);
    await Promise.all(phones.map(settled));
    for (const phone of phones) {
      expect(phone.roomChat).toEqual([]);
      phone.leave();
    }
    expect((await history(room, ravi)).status).toBe(403);
    expect((await say(room, ravi, 'still here')).status).toBe(403);
    expect((await request('/rooms', ravi)).body.rooms).toEqual([]);
    // The code still works for coming back.
    expect((await join(ravi, { code: room.code })).body.room.members).toBe(2);
  });

  it('refuses a message from a fan who left while the AI was checking it', async () => {
    const asha = await newToken();
    const room = await newRoom(asha);
    let answer: (chance: number) => void = () => undefined;
    yesNo.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const waiting = say(room, asha, 'slow to check');
    await vi.waitUntil(() => yesNo.mock.lastCall?.[1] === 'slow to check');
    await request(`/rooms/${room.id}/leave`, asha, {});
    answer(0);
    expect((await waiting).status).toBe(403);
    const { rows } = await pool.query(`SELECT 1 FROM room_messages WHERE room_id = $1 AND kind = 'message'`, [room.id]);
    expect(rows).toEqual([]);
  });
});

describe('when a fan leaves', () => {
  it('the others are told at once, once, and still see it later', async () => {
    const [asha, ravi] = await Promise.all([newToken(), newToken('Ravi')]);
    const room = await newRoom(asha);
    await join(ravi, { code: room.code });
    const watching = await watch(room, asha);
    await vi.waitUntil(() => watching.openRooms.length > 0);

    const leave = () => request(`/rooms/${room.id}/leave`, ravi, {});
    await leave();
    await vi.waitUntil(() => watching.roomChat.length > 0, 1_000);
    expect((await leave()).body).toEqual({ left: true }); // Again, for example from another tab.
    await settled(watching);
    watching.leave();
    const [note] = watching.roomChat;
    expect(note).toMatchObject({ kind: 'left', text: 'left the room', user: { name: 'Ravi' } });
    expect(watching.membersLeft).toEqual([1]);
    expect((await history(room, asha)).body.messages).toEqual([note]);
  });

  it('a stranger who "leaves" makes no note', async () => {
    const [asha, stranger] = await Promise.all([newToken(), newToken()]);
    const room = await newRoom(asha);
    await request(`/rooms/${room.id}/leave`, stranger, {});
    expect((await history(room, asha)).body.messages).toEqual([]);
  });
});

describe('deleting a message in a room', () => {
  const remove = (room: Room, id: unknown, token?: string) =>
    request(`/rooms/${room.id}/chat/${id}`, token, undefined, 'DELETE');

  it('works for the fan who wrote it, and takes it off the screens of the members', async () => {
    const [asha, ravi] = await Promise.all([newToken(), newToken('Ravi')]);
    const room = await newRoom(asha);
    await join(ravi, { code: room.code });
    const { message } = (await say(room, asha, 'wrong room, sorry')).body;
    const watching = await watch(room, ravi);
    await vi.waitUntil(() => watching.openRooms.length > 0);
    expect(await remove(room, message.id, asha)).toEqual({ status: 200, body: { deleted: message.id } });
    await vi.waitUntil(() => watching.deletedRoomChat.length > 0, 1_000);
    watching.leave();
    expect(watching.deletedRoomChat).toEqual([message.id]);
    expect(watching.deletedChat).toEqual([]);
    expect((await history(room, ravi)).body.messages).toEqual([]);
    expect((await remove(room, message.id, asha)).status).toBe(404);
  });

  it('is refused for anyone else, the admin too, and for the note that a fan left', async () => {
    const [asha, ravi, stranger] = await Promise.all([newToken(), newToken('Ravi'), newToken()]);
    const account = { email: `${randomUUID()}@example.com`, password: 'cover-drive-4', name: 'Admin' };
    const { token: admin, user } = (await request('/auth/signup', undefined, account)).body;
    await pool.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [user.id]);
    const room = await newRoom(asha);
    await join(ravi, { code: room.code });
    const { id } = (await say(room, asha, 'stays here')).body.message;
    expect((await remove(room, id)).status).toBe(401);
    for (const token of [stranger, admin]) expect((await remove(room, id, token)).status).toBe(403);
    expect((await remove(room, id, ravi)).status).toBe(404);
    expect((await remove(room, 'abc', asha)).status).toBe(400);

    // Not from another room of the same fan either.
    expect((await remove(await newRoom(asha, 'Other'), id, asha)).status).toBe(404);

    await request(`/rooms/${room.id}/leave`, ravi, {});
    await join(ravi, { code: room.code });
    const note = (await history(room, ravi)).body.messages.at(-1);
    expect(note.kind).toBe('left');
    expect((await remove(room, note.id, ravi)).status).toBe(404);
    expect((await history(room, asha)).body.messages).toHaveLength(2);
  });
});

it('has one room open at a time on each connection', async () => {
  const asha = await newToken();
  const [first, second] = [await newRoom(asha, 'First'), await newRoom(asha, 'Second')];
  const fan = await watch(first, asha);
  fan.send({ type: 'watch-room', roomId: second.id, token: asha });
  await vi.waitUntil(() => fan.openRooms.includes(second.id));
  await say(first, asha, 'in the first');
  const { body } = await say(second, asha, 'in the second');
  await vi.waitUntil(() => fan.roomChat.length > 0);
  fan.send({ type: 'watch-room', roomId: null });
  await settled(fan);
  await say(second, asha, 'after closing it');
  await settled(fan);
  fan.leave();
  expect(fan.roomChat).toEqual([body.message]);
});

describe('moderation in a room', () => {
  it('is the same as in the public chat', async () => {
    const asha = await newToken();
    const room = await newRoom(asha);
    expect((await say(room, asha, 'you are a stupid idiot')).status).toBe(422);
    yesNo.mockResolvedValueOnce(0.9);
    expect((await say(room, asha, 'abuse only the AI understands')).status).toBe(422);
    expect((await say(room, asha, ' ')).status).toBe(400);
    expect((await history(room, asha)).body.messages).toEqual([]);
  });

  it('counts 5 messages in 10 seconds across rooms and the public chat', async () => {
    const asha = await newToken();
    const room = await newRoom(asha);
    for (const n of countFrom(1, 3)) expect((await say(room, asha, `room ${n}`)).status).toBe(201);
    const inPublic = (text: string) => request('/matches/demo/chat', asha, { text });
    for (const n of countFrom(1, 2)) expect((await inPublic(`all ${n}`)).status).toBe(201);
    expect((await inPublic('one too many')).status).toBe(429);
    expect((await say(room, asha, 'one too many')).status).toBe(429);
  });
});
