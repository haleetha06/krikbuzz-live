// Accepts WebSocket connections at /ws?matchId=<id>&since=<seq>.
import type { Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import type { PongMessage } from '../../../shared/messages.ts';
import { parseSince } from '../engine/since.ts';
import type { MatchHub } from './hub.ts';
import type { RoomHub } from './roomHub.ts';

const HEARTBEAT_MS = 30_000;

// Standard WebSocket close codes.
const BAD_REQUEST = 1008;
const SERVER_ERROR = 1011;
const SERVER_RESTARTING = 1012;

export function attachSocketServer(server: Server, hubs: Map<string, MatchHub>, roomHub: RoomHub) {
  // Fans only send tiny messages, so anything bigger than 1 KB is refused.
  const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  const answered = new WeakSet<WebSocket>();

  sockets.on('connection', (socket, request) => {
    answered.add(socket);
    socket.on('pong', () => answered.add(socket));
    socket.on('close', () => roomHub.close(socket));
    socket.on('error', () => socket.terminate());
    socket.on('message', (data) => receive(socket, data.toString(), roomHub));

    const query = new URL(request.url ?? '', 'http://localhost').searchParams;
    const hub = hubs.get(query.get('matchId') ?? '');
    const since = parseSince(query.get('since') ?? undefined);
    if (!hub) return socket.close(BAD_REQUEST, 'No such match');
    if (since === null) return socket.close(BAD_REQUEST, 'since must be a whole number, 0 or more');

    hub.connect(socket, since).catch((error: unknown) => {
      if (socket.readyState !== socket.OPEN) return; // The fan left during the replay.
      console.error('Replay failed:', error);
      socket.close(SERVER_ERROR, 'Please reconnect');
    });
  });

  // A phone that loses signal does not say goodbye. If it misses a whole heartbeat, drop it.
  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!answered.has(socket)) {
        socket.terminate();
        continue;
      }
      answered.delete(socket);
      socket.ping();
    }
  }, HEARTBEAT_MS);

  return {
    /** Tells every fan to reconnect. They will reach the new copy of the server. */
    close() {
      clearInterval(heartbeat);
      sockets.clients.forEach((socket) => socket.close(SERVER_RESTARTING, 'Please reconnect'));
      sockets.close();
    },
  };
}

/** What a client may send. Anything else is ignored. */
function receive(socket: WebSocket, text: string, roomHub: RoomHub): void {
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return;
  }
  if (!message || typeof message !== 'object' || !('type' in message)) return;
  if (message.type === 'ping') {
    // Lets a client compare its clock with ours.
    const pong: PongMessage = { type: 'pong', serverTime: Date.now() };
    socket.send(JSON.stringify(pong));
  } else if (message.type === 'watch-room') {
    roomHub.watch(socket, message).catch((error: unknown) => {
      console.error('A room could not be opened:', error);
    });
  }
}
