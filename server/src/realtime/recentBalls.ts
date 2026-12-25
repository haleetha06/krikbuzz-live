import type { BallMessage } from '../../../shared/messages.ts';

/** Keeps the newest balls in memory, so most reconnects never touch the database. */
export class RecentBalls {
  private readonly size: number;
  /** Always in seq order with no gaps. The text is kept so it is only made once. */
  private balls: { seq: number; text: string }[] = [];
  newest: BallMessage | null = null;

  constructor(size: number) {
    this.size = size;
  }

  get lastSeq(): number {
    return this.newest?.seq ?? 0;
  }

  /** Returns the ball as text, ready to send. */
  add(ball: BallMessage): string {
    if (this.newest && ball.seq !== this.newest.seq + 1) {
      throw new Error(`Expected ball ${this.newest.seq + 1} but got ${ball.seq}`);
    }
    const text = JSON.stringify(ball);
    this.balls.push({ seq: ball.seq, text });
    if (this.balls.length > this.size) this.balls.shift();
    this.newest = ball;
    return text;
  }

  /** Every ball after `since`, or null when some of them are no longer in memory. */
  after(since: number): string[] | null {
    if (since >= this.lastSeq) return [];
    if (since + 1 < this.balls[0].seq) return null;
    return this.balls.slice(since + 1 - this.balls[0].seq).map((ball) => ball.text);
  }
}
