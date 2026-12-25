import { describe, expect, it } from 'vitest';
import type { Delivery } from '../../shared/messages.ts';
import { bucketFor, endsOver, isOpen, nextOver, pointsFor } from '../../shared/predictions.ts';
import { generateMatch } from '../../server/src/sim/generator.ts';

function ball(changes: Partial<Delivery>, score: Partial<Delivery['score']> = {}): Delivery {
  return {
    innings: 1, over: 5, ball: 3, isLegal: true, target: null, ...changes,
    score: { runs: 40, wickets: 2, overs: '4.3', runRate: 8.89, ...score },
  } as Delivery;
}

describe('points for a prediction', () => {
  it('puts the runs in the right bucket at each edge', () => {
    expect([0, 5, 6, 10, 11, 36].map(bucketFor)).toEqual(['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  });

  it('gives 10 for the right bucket, 3 for the one next to it, and 0 otherwise', () => {
    expect([2, 8, 15].map((runs) => pointsFor('0-5', runs))).toEqual([10, 3, 0]);
    expect([2, 8, 15].map((runs) => pointsFor('6-10', runs))).toEqual([3, 10, 3]);
    expect([2, 8, 15].map((runs) => pointsFor('11+', runs))).toEqual([0, 3, 10]);
  });
});

describe('when an over ends', () => {
  it('is on the 6th legal ball, not on a wide before it', () => {
    expect(endsOver(ball({ ball: 6 }))).toBe(true);
    expect(endsOver(ball({ ball: 6, isLegal: false }))).toBe(false);
    expect(endsOver(ball({ ball: 5 }))).toBe(false);
  });

  it('is also when the innings ends in the middle of it', () => {
    expect(endsOver(ball({}, { wickets: 10 }))).toBe(true);
    expect(endsOver(ball({ innings: 2, target: 40 }))).toBe(true);
    expect(endsOver(ball({ innings: 2, target: 41 }))).toBe(false);
  });

  it('happens exactly once in every over of a generated match', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const match = generateMatch(seed);
      match.forEach((delivery, index) => {
        const next = match[index + 1];
        const overChanges = next?.over !== delivery.over || next.innings !== delivery.innings;
        expect(endsOver(delivery)).toBe(overChanges);
      });
    }
  });
});

describe('which overs are open', () => {
  it('is every over after the current one', () => {
    expect(isOpen(ball({}), 1, 4)).toBe(false);
    expect(isOpen(ball({}), 1, 5)).toBe(false);
    expect(isOpen(ball({}), 1, 6)).toBe(true);
    expect(isOpen(ball({}), 2, 1)).toBe(true);
    expect(isOpen(ball({ innings: 2 }), 1, 6)).toBe(false);
  });

  it('is none of the overs left in an innings that has ended', () => {
    const allOut = ball({}, { wickets: 10 });
    expect(nextOver(allOut)).toEqual({ innings: 2, over: 1 });
    expect(isOpen(allOut, 1, 6)).toBe(false);
    expect(isOpen(allOut, 2, 1)).toBe(true);
  });

  it('never offers over 21, or anything after the match', () => {
    expect(nextOver(ball({ over: 20 }))).toEqual({ innings: 2, over: 1 });
    expect(nextOver(ball({ over: 20, innings: 2, target: 200 }))).toBeNull();
    const won = ball({ innings: 2, target: 40 });
    expect(nextOver(won)).toBeNull();
    expect(isOpen(won, 2, 6)).toBe(false);
  });
});
