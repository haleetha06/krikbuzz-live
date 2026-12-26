import { WebSocket } from 'ws';
import type {
  BallMessage,
  ChatMessage,
  HistoryMessage,
  LeaderboardMessage,
  ServerMessage,
} from '../../shared/messages.ts';

/** A test fan: connects like the app does and remembers everything it receives. */
export class Fan {
  readonly balls: BallMessage[] = [];
  readonly chat: ChatMessage[] = [];
  readonly leaderboards: LeaderboardMessage[] = [];
  history: HistoryMessage | null = null;
  readonly closed: Promise<{ code: number; reason: string }>;
  private readonly socket: WebSocket;

  constructor(port: number, query: string) {
    this.socket = new WebSocket(`ws://localhost:${port}/ws?${query}`);
    this.socket.on('message', (data) => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      if (message.type === 'ball') this.balls.push(message);
      if (message.type === 'chat') this.chat.push(message.message);
      if (message.type === 'leaderboard') this.leaderboards.push(message);
      if (message.type === 'history') this.history = message;
    });
    this.closed = new Promise((resolve) => {
      this.socket.on('close', (code, reason) => resolve({ code, reason: reason.toString() }));
    });
  }

  get seqs(): number[] {
    return this.balls.map((ball) => ball.seq);
  }

  leave(): void {
    this.socket.close();
  }
}

/** first, first+1, first+2... */
export function countFrom(first: number, length: number): number[] {
  return Array.from({ length }, (_, index) => first + index);
}
