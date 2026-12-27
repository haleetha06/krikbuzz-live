import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import { newRoomCode, readRoomCode } from '../../server/src/chat/roomCode.ts';
import { RoomHub } from '../../server/src/realtime/roomHub.ts';

const roomId = '00000000-0000-4000-8000-000000000001';
const message = {
  type: 'room-chat' as const,
  message: {
    id: 1, roomId, user: { id: 'ravi', name: 'Ravi' }, text: 'hi', createdAt: '2026-12-27T00:00:00Z',
  },
};

describe('room codes', () => {
  it('have 6 letters or digits that are easy to tell apart', () => {
    const codes = Array.from({ length: 500 }, newRoomCode);
    for (const code of codes) expect(code).toMatch(/^[BCDFGHJKMNPQRSTVWXZ2-9]{6}$/);
    expect(new Set(codes).size).toBeGreaterThan(495);
  });

  it('can be typed in small letters, with spaces or a dash', () => {
    expect(['bcd 234', ' BCD-234\n', 'BCD234'].map(readRoomCode)).toEqual(
      Array(3).fill('BCD234'),
    );
  });
});

describe('opening a room', () => {
  const asha = { id: 'asha', email: 'asha@example.com', name: 'Asha', role: 'fan' as const };
  /** A fan whose membership check has not been answered yet. */
  function opening(expiresAt = Infinity) {
    let answer: (isMember: boolean) => void = () => undefined;
    const hub = new RoomHub(
      { isMember: () => new Promise((resolve) => (answer = resolve)) },
      { read: (userId) => ({ userId, expiresAt, version: 0 }) },
      { findByLogin: async (login) => (login.version === 0 ? asha : null) },
    );
    const socket = { bufferedAmount: 0, send: vi.fn() };
    const opened = hub.watch(socket as unknown as WebSocket, { roomId, token: 'asha' });
    return { hub, socket, opened, answer: (isMember: boolean) => answer(isMember) };
  }

  it('sends nothing until the database says the fan is a member', async () => {
    const { hub, socket, opened, answer } = opening();
    hub.send(message);
    expect(socket.send).not.toHaveBeenCalled();
    answer(true);
    await opened;
    hub.send(message);
    expect(socket.send.mock.calls.map(([text]) => JSON.parse(text).type)).toEqual([
      'room-ready', 'room-chat',
    ]);
  });

  it('stops when the login of the fan expires', async () => {
    vi.useFakeTimers();
    const { hub, socket, opened, answer } = opening(Date.now() + 1_000);
    answer(true);
    await opened;
    hub.send(message);
    expect(socket.send).toHaveBeenCalledTimes(2); // "room-ready" and the message.
    vi.advanceTimersByTime(1_000);
    hub.send(message);
    expect(socket.send).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('does not open a room that the fan left during the check', async () => {
    const { hub, socket, opened, answer } = opening();
    hub.remove(roomId, 'asha');
    answer(true); // The database answered just before the fan left.
    await opened;
    hub.send(message);
    expect(socket.send).not.toHaveBeenCalled();
  });
});
