import { describe, expect, it } from 'vitest';
import type { Prediction } from '../../shared/api.ts';
import type { Delivery } from '../../shared/messages.ts';
import { nextChance, streakOf } from '../../web/src/match/streak.ts';

/** Picks with these points, newest first. A word stands for a pick that has no points yet. */
function picks(...results: (number | 'pending' | 'void')[]): Prediction[] {
  return results.map((result, index) => ({
    matchId: 'demo', run: 1, innings: 1, over: 20 - index, bucket: '6-10',
    status: typeof result === 'number' ? 'scored' : result,
    overRuns: typeof result === 'number' ? 7 : null,
    points: typeof result === 'number' ? result : null,
  }));
}

describe('a prediction streak', () => {
  it('counts the newest right picks in a row', () => {
    expect(streakOf([])).toBe(0);
    expect(streakOf(picks(10, 10, 10))).toBe(3);
    expect(streakOf(picks(10, 10, 0, 10))).toBe(2);
  });

  it('ends with a near miss, so always picking the middle does not keep it going', () => {
    expect(streakOf(picks(3, 10, 10))).toBe(0);
  });

  it('is not broken by a pick that is waiting or an over that was never bowled', () => {
    expect(streakOf(picks('pending', 10, 'void', 10, 0))).toBe(2);
  });
});

describe('the next chance to predict', () => {
  function after(innings: 1 | 2, over: number, ball: number): Delivery {
    return {
      innings, over, ball, isLegal: true, target: innings === 2 ? 200 : null,
      score: { runs: 50, wickets: 2, overs: `${over - (ball === 6 ? 0 : 1)}.${ball % 6}`, runRate: 6 },
    } as Delivery;
  }

  it('is the next over while one is being bowled', () => {
    expect(nextChance(after(1, 5, 2))).toEqual({ innings: 1, over: 6 });
  });

  it('skips the over that starts within seconds', () => {
    expect(nextChance(after(1, 5, 6))).toEqual({ innings: 1, over: 7 });
    expect(nextChance(after(1, 20, 6))).toEqual({ innings: 2, over: 2 });
  });

  it('is null when no over is left', () => {
    expect(nextChance(after(1, 19, 6))).toBeNull();
    expect(nextChance(after(2, 20, 6))).toBeNull();
  });
});
