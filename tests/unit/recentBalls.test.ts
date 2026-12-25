import { describe, expect, it } from 'vitest';
import type { BallMessage } from '../../shared/messages.ts';
import { RecentBalls } from '../../server/src/realtime/recentBalls.ts';

const ball = (seq: number) => ({ type: 'ball', seq }) as BallMessage;
const seqs = (texts: string[] | null) => texts?.map((text) => (JSON.parse(text) as BallMessage).seq);

function filled(from: number, to: number, size: number): RecentBalls {
  const recent = new RecentBalls(size);
  for (let seq = from; seq <= to; seq++) recent.add(ball(seq));
  return recent;
}

describe('recent balls', () => {
  it('returns only the balls after since, in order', () => {
    expect(seqs(filled(1, 5, 10).after(2))).toEqual([3, 4, 5]);
  });

  it('returns nothing when the fan is up to date', () => {
    expect(filled(1, 5, 10).after(5)).toEqual([]);
    expect(new RecentBalls(10).after(0)).toEqual([]);
  });

  it('says so when a missed ball is no longer in memory', () => {
    const recent = filled(1, 8, 3); // holds 6, 7 and 8
    expect(seqs(recent.after(5))).toEqual([6, 7, 8]);
    expect(recent.after(4)).toBeNull();
  });

  it('refuses a ball that would leave a gap', () => {
    expect(() => filled(1, 3, 10).add(ball(5))).toThrow('Expected ball 4');
  });
});
