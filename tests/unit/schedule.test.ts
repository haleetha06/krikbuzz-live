import { describe, expect, it } from 'vitest';
import { nextPosition, scriptForRun } from '../../server/src/sim/schedule.ts';

const scripts = [1, 2, 3, 4, 5, 6, 7, 8];

describe('the never-ending demo', () => {
  it('moves to the next ball, then to the next match', () => {
    expect(nextPosition({ run: 1, ballNo: 1 }, 250)).toEqual({ run: 1, ballNo: 2 });
    expect(nextPosition({ run: 1, ballNo: 250 }, 250)).toEqual({ run: 2, ballNo: 1 });
  });

  it('starts at ball 1 of match 1', () => {
    expect(nextPosition({ run: 0, ballNo: 0 }, 0)).toEqual({ run: 1, ballNo: 1 });
  });

  it('plays every match once in each round of 8', () => {
    const round = (first: number) => scripts.map((_, i) => scriptForRun(first + i, scripts));
    expect(round(1).toSorted()).toEqual(scripts);
    expect(round(9).toSorted()).toEqual(scripts);
    expect(round(1)).not.toEqual(round(9));
  });
});
