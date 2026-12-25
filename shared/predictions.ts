// The rules for predictions. Pure functions, so the server and the app both use the same ones.
import type { Delivery } from './messages.ts';

export const BUCKETS = ['0-5', '6-10', '11+'] as const;
/** How many runs a fan thinks the over will bring, extras included. */
export type Bucket = (typeof BUCKETS)[number];

/** True on the ball that ends the innings: all out, 20 overs bowled, or the target reached. */
export function endsInnings(ball: Delivery): boolean {
  const { runs, wickets, overs } = ball.score;
  return wickets === 10 || overs === '20.0' || (ball.target !== null && runs >= ball.target);
}

/** True on the last ball of an over. An innings can end in the middle of one. */
export function endsOver(ball: Delivery): boolean {
  return (ball.isLegal && ball.ball === 6) || endsInnings(ball);
}

/** The next over to predict, or null when there is none left. `ball` is the newest ball. */
export function nextOver(ball: Delivery): { innings: 1 | 2; over: number } | null {
  if (!endsInnings(ball) && ball.over < 20) return { innings: ball.innings, over: ball.over + 1 };
  return ball.innings === 1 ? { innings: 2, over: 1 } : null;
}

/** An over is open until its first ball. Later overs are open too. */
export function isOpen(newestBall: Delivery, innings: number, over: number): boolean {
  const next = nextOver(newestBall);
  if (!next) return false;
  return innings > next.innings || (innings === next.innings && over >= next.over);
}

export function bucketFor(runs: number): Bucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/** 10 points for the right bucket, 3 for the one next to it. */
export function pointsFor(bucket: Bucket, runs: number): number {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketFor(runs)));
  return [10, 3, 0][distance];
}
