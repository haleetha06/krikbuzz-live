// Sends every ball of one match to every connected fan.
import type pg from 'pg';
import type { WebSocket } from 'ws';
import type { BallMessage, HistoryMessage, ServerMessage } from '../../../shared/messages.ts';
import type { BallStore } from '../db/balls.ts';
import { RecentBalls } from './recentBalls.ts';

const RECENT_BALLS = 1_000;
const REPLAY_BATCH = 1_000;
/** A fan this far behind is cut off. They reconnect and catch up from their last seq. */
const MAX_WAITING_BYTES = 2_000_000;

export class MatchHub {
  readonly matchId: string;
  readonly name: string;
  readonly recent = new RecentBalls(RECENT_BALLS);
  private readonly store: BallStore;
  /** Each live fan, with the last seq they already had when they joined. */
  private readonly live = new Map<WebSocket, number>();
  /** Every connected fan, including those still being sent the balls they missed. */
  private readonly connected = new Set<WebSocket>();

  private readonly ballListeners: ((ball: BallMessage) => void)[] = [];

  /** Finishes when all the work asked for so far is done. See inTurn. */
  private lastJob: Promise<unknown> = Promise.resolve();

  constructor(match: { id: string; name: string }, store: BallStore) {
    this.matchId = match.id;
    this.name = match.name;
    this.store = store;
  }

  /** Saves the next ball, then sends it to every fan. */
  playNext(connection: pg.PoolClient): Promise<BallMessage> {
    return this.inTurn(async () => {
      const ball = await this.store.playNext(this.matchId, connection);
      // During a deploy the other copy may have played balls that we have not read yet.
      if (this.recent.newest && ball.seq > this.recent.lastSeq + 1) await this.readNewBalls();
      else this.publish(ball);
      return ball;
    });
  }

  /** Reads balls saved while this copy was not running the match, and sends them on. */
  catchUpWithDatabase(): Promise<void> {
    return this.inTurn(() => this.readNewBalls());
  }

  /**
   * Runs one job at a time. The match loop and an admin can both ask for a ball at the same
   * moment, and the second ball must not be sent before the first.
   */
  private inTurn<T>(job: () => Promise<T>): Promise<T> {
    const result = this.lastJob.then(job);
    this.lastJob = result.catch(() => undefined); // One failed job must not block the next.
    return result;
  }

  private async readNewBalls(): Promise<void> {
    const lastSeq = await this.store.lastSeq(this.matchId);
    // A copy that has just started only needs the balls that fit in memory.
    const from = this.recent.newest ? this.recent.lastSeq : Math.max(0, lastSeq - RECENT_BALLS);
    for (let since = from; since < lastSeq; since = this.recent.lastSeq) {
      const balls = await this.store.after(this.matchId, since, REPLAY_BATCH);
      balls.forEach((ball) => this.publish(ball));
    }
  }

  /** Calls the listener with every ball, once it has been sent to the fans. */
  onBall(listener: (ball: BallMessage) => void): void {
    this.ballListeners.push(listener);
  }

  publish(ball: BallMessage): void {
    const text = this.recent.add(ball);
    for (const [socket, alreadyHas] of this.live) {
      // During a deploy a fan can arrive from the old copy knowing a ball we are only now
      // reading from the database. Sending it again would be a repeat.
      if (ball.seq <= alreadyHas) continue;
      sendOrCutOff(socket, text);
    }
    for (const listener of this.ballListeners) listener(ball);
  }

  /** Sends a message that is not a ball, such as chat, to every connected fan. It is not replayed. */
  send(message: Exclude<ServerMessage, BallMessage>): void {
    const text = JSON.stringify(message);
    for (const socket of this.connected) sendOrCutOff(socket, text);
  }

  /** Sends a fan every ball after `since`, in order, and then keeps them live. */
  async connect(socket: WebSocket, since: number): Promise<void> {
    // A new fan (since=0) gets recent balls, not the whole history of the demo.
    const oldestForNewFan = this.recent.lastSeq - RECENT_BALLS;
    let sentUpTo = since === 0 ? Math.max(0, oldestForNewFan) : since;

    const history: HistoryMessage = {
      type: 'history',
      matchId: this.matchId,
      lastSeq: this.recent.lastSeq,
      firstSeq: sentUpTo < this.recent.lastSeq ? sentUpTo + 1 : null,
      truncated: sentUpTo > since,
    };
    socket.send(JSON.stringify(history));
    this.connected.add(socket);
    socket.once('close', () => {
      this.connected.delete(socket);
      this.live.delete(socket);
    });

    while (socket.readyState === socket.OPEN) {
      const missed = this.recent.after(sentUpTo);
      if (missed) {
        // Nothing below waits, so no new ball can arrive between the last missed ball
        // and joining the live list. That is why no ball is lost, repeated or out of order.
        missed.forEach((text) => socket.send(text));
        this.live.set(socket, sentUpTo);
        return;
      }

      // Too old for memory: read from the database, a batch at a time.
      const batch = await this.store.after(this.matchId, sentUpTo, REPLAY_BATCH);
      if (batch.length === 0) throw new Error(`Balls after ${sentUpTo} are missing`);
      await sendAll(socket, batch);
      sentUpTo = batch[batch.length - 1].seq;
    }
  }
}

export function sendOrCutOff(socket: WebSocket, text: string): void {
  if (socket.bufferedAmount > MAX_WAITING_BYTES) socket.terminate();
  else socket.send(text);
}

/** Resolves when the network has taken the whole batch, so a slow fan cannot fill our memory. */
function sendAll(socket: WebSocket, balls: BallMessage[]): Promise<void> {
  return new Promise((resolve, reject) => {
    balls.forEach((ball, index) => {
      const isLast = index === balls.length - 1;
      socket.send(JSON.stringify(ball), (error) => {
        if (error) reject(error);
        else if (isLast) resolve();
      });
    });
  });
}
