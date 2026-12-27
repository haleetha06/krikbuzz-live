// Sends a room's messages to the members who have it open, and to nobody else.
import type { WebSocket } from 'ws';
import type { RoomChatDeletedEvent, RoomChatEvent, RoomReadyEvent } from '../../../shared/messages.ts';
import type { Tokens } from '../auth/tokens.ts';
import { ChatLimit } from '../chat/chatLimit.ts';
import { isRoomId, type RoomStore } from '../db/rooms.ts';
import type { UserStore } from '../db/users.ts';
import { sendOrCutOff } from './hub.ts';

interface Watcher {
  roomId: string;
  userId: string;
  /** When their login ends. After that they get nothing more. */
  expiresAt: number;
  /** False until the database has said that this fan is a member. */
  isReady: boolean;
}

export class RoomHub {
  private readonly rooms: Pick<RoomStore, 'isMember'>;
  private readonly tokens: Pick<Tokens, 'read'>;
  private readonly users: Pick<UserStore, 'findByLogin'>;
  /** The one room each connection has open. */
  private readonly watchers = new Map<WebSocket, Watcher>();
  /** Opening a room asks the database, so one fan can't do it without end. */
  private readonly limit = new ChatLimit(30, 10_000);

  constructor(
    rooms: Pick<RoomStore, 'isMember'>,
    tokens: Pick<Tokens, 'read'>,
    users: Pick<UserStore, 'findByLogin'>,
  ) {
    this.rooms = rooms;
    this.tokens = tokens;
    this.users = users;
  }

  /** Opens a room on this connection in place of the last one. Without a room, only closes that. */
  async watch(socket: WebSocket, request: object): Promise<void> {
    this.watchers.delete(socket);
    const { roomId, token } = request as { roomId?: unknown; token?: unknown };
    if (!isRoomId(roomId) || typeof token !== 'string') return;
    const login = this.tokens.read(token);
    if (!login || this.limit.waitMs(login.userId) > 0) return;

    // Listed before we ask, so that leaving the room in the meantime still takes it off.
    const { userId, expiresAt } = login;
    const watcher: Watcher = { roomId, userId, expiresAt, isReady: false };
    this.watchers.set(socket, watcher);

    const isMember =
      (await this.rooms.isMember(roomId, userId)) && (await this.users.findByLogin(login)) !== null;
    if (this.watchers.get(socket) !== watcher) return; // Left, or opened another room.
    if (!isMember) return void this.watchers.delete(socket);
    watcher.isReady = true;
    const ready: RoomReadyEvent = { type: 'room-ready', roomId };
    socket.send(JSON.stringify(ready));
  }

  /** Call this when the connection has ended. */
  close(socket: WebSocket): void {
    this.watchers.delete(socket);
  }

  send(event: RoomChatEvent | RoomChatDeletedEvent): void {
    const to = event.type === 'room-chat' ? event.message.roomId : event.roomId;
    const text = JSON.stringify(event);
    for (const [socket, { roomId, isReady, expiresAt }] of this.watchers) {
      if (expiresAt <= Date.now()) this.watchers.delete(socket);
      else if (isReady && roomId === to) sendOrCutOff(socket, text);
    }
  }

  /** Call this after a new password, so a phone that was logged in before it gets nothing more. */
  endLogins(userId: string): void {
    for (const [socket, watcher] of this.watchers) {
      if (watcher.userId === userId) this.watchers.delete(socket);
    }
  }

  /** Call this once the fan is no longer a member. It covers all their phones and tabs. */
  remove(roomId: string, userId: string): void {
    for (const [socket, watcher] of this.watchers) {
      if (watcher.roomId === roomId && watcher.userId === userId) this.watchers.delete(socket);
    }
  }
}
