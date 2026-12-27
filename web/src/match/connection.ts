// Keeps one fan connected to the live feed of one match, and reconnects when the network drops.
import type { BallMessage, ClientMessage, ServerMessage } from '../../../shared/messages.ts';

/** A ball comes every 2.5 seconds, so this much silence means the connection is dead. */
const SILENCE_MS = 8_000;
const FIRST_RETRY_MS = 500;
const LONGEST_RETRY_MS = 10_000;

/** Everything except balls and the two messages this file handles itself. */
export type OtherMessage = Exclude<ServerMessage, { type: 'ball' | 'history' | 'pong' }>;

interface Handlers {
  /** New balls in order. More than one arrives at once only after a reconnect. */
  onBalls(balls: BallMessage[]): void;
  onOther(message: OtherMessage): void;
  /** True once every missed ball has arrived, false when the connection is lost. */
  onLive(isLive: boolean): void;
}

export class MatchConnection {
  private readonly matchId: string;
  private readonly handlers: Handlers;
  /** The newest ball we have. The server replays everything after it. */
  private lastSeq: number;
  /** The newest ball there was when we connected. Up to here, balls are a replay. */
  private replayUntil = 0;
  /** Replayed balls, held back until the last one is here, so the screen updates once. */
  private replayed: BallMessage[] = [];

  private socket: WebSocket | null = null;
  private failures = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private silenceTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(matchId: string, lastSeq: number, handlers: Handlers) {
    this.matchId = matchId;
    this.lastSeq = lastSeq;
    this.handlers = handlers;
  }

  /** Connects now. Does nothing if we are already connected. */
  start(): void {
    if (this.socket) return;
    clearTimeout(this.retryTimer);
    this.replayed = [];

    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const query = new URLSearchParams({ matchId: this.matchId, since: String(this.lastSeq) });
    const socket = new WebSocket(`${protocol}://${location.host}/ws?${query}`);
    this.socket = socket;
    socket.onmessage = (event) => this.receive(JSON.parse(event.data as string));
    socket.onclose = () => this.reconnect();
    this.waitForNextMessage();
  }

  stop(): void {
    clearTimeout(this.retryTimer);
    clearTimeout(this.silenceTimer);
    if (!this.socket) return;
    // Without this, closing on purpose would start a reconnect.
    this.socket.onclose = null;
    this.socket.onmessage = null;
    this.socket.close();
    this.socket = null;
    this.handlers.onLive(false);
  }

  /** Does nothing while disconnected. Whoever needs an answer sends it again when we are live. */
  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private receive(message: ServerMessage): void {
    this.waitForNextMessage();
    if (message.type === 'ball') {
      this.receiveBall(message);
    } else if (message.type === 'history') {
      this.replayUntil = message.lastSeq;
      if (this.replayUntil <= this.lastSeq) this.becomeLive();
    } else if (message.type !== 'pong') {
      this.handlers.onOther(message);
    }
  }

  private receiveBall(ball: BallMessage): void {
    const newest = this.replayed.at(-1)?.seq ?? this.lastSeq;
    if (ball.seq <= newest) return; // We already have it.
    if (ball.seq > newest + 1) return this.reconnect(); // One is missing, so ask again.

    this.replayed.push(ball);
    if (ball.seq < this.replayUntil) return;

    const balls = this.replayed;
    this.replayed = [];
    this.lastSeq = ball.seq;
    this.handlers.onBalls(balls);
    if (ball.seq === this.replayUntil) this.becomeLive();
  }

  private becomeLive(): void {
    this.failures = 0;
    this.handlers.onLive(true);
  }

  private reconnect(): void {
    this.stop();
    // Each failure doubles the wait. The random part stops thousands of fans who lost the
    // same network from all coming back at the same moment.
    const wait = Math.min(FIRST_RETRY_MS * 2 ** this.failures, LONGEST_RETRY_MS);
    this.failures += 1;
    this.retryTimer = setTimeout(() => this.start(), wait * (0.5 + Math.random() / 2));
  }

  /** A phone that loses signal is not told, so silence is the only sign. */
  private waitForNextMessage(): void {
    clearTimeout(this.silenceTimer);
    this.silenceTimer = setTimeout(() => this.reconnect(), SILENCE_MS);
  }
}
