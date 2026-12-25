import { describe, expect, it } from 'vitest';
import type { Delivery } from '../../shared/messages.ts';
import { addDelivery, emptyInnings, toScore } from '../../server/src/engine/score.ts';
import { generateMatch } from '../../server/src/sim/generator.ts';

const seeds = Array.from({ length: 200 }, (_, index) => index + 1);
const matches = seeds.map(generateMatch);
const innings = (match: Delivery[], number: 1 | 2) =>
  match.filter((ball) => ball.innings === number);

describe('generated matches', () => {
  it('give the same match for the same seed', () => {
    expect(generateMatch(3)).toEqual(matches[2]);
    expect(generateMatch(4)).not.toEqual(matches[2]);
  });

  it('carry a score that equals a recount of the balls', () => {
    for (const match of matches) {
      for (const number of [1, 2] as const) {
        let totals = emptyInnings();
        for (const ball of innings(match, number)) {
          totals = addDelivery(totals, ball);
          expect(ball.score).toEqual(toScore(totals));
        }
      }
    }
  });

  it('end each innings at 20 overs, 10 wickets or the target, and not before', () => {
    for (const match of matches) {
      const first = innings(match, 1).at(-1)!;
      const second = innings(match, 2).at(-1)!;
      expect(first.score.overs === '20.0' || first.score.wickets === 10).toBe(true);
      expect(second.target).toBe(first.score.runs + 1);
      expect(
        second.score.overs === '20.0' ||
          second.score.wickets === 10 ||
          second.score.runs >= second.target!,
      ).toBe(true);
    }
  });

  it('never let a bowler bowl more than 4 overs or two in a row', () => {
    for (const match of matches) {
      const overs = new Map<number, string>();
      for (const ball of innings(match, 1)) overs.set(ball.over, ball.bowler);
      const bowlers = [...overs.values()];
      bowlers.forEach((bowler, index) => expect(bowler).not.toBe(bowlers[index + 1]));
      for (const bowler of bowlers) {
        expect(bowlers.filter((other) => other === bowler).length).toBeLessThanOrEqual(4);
      }
    }
  });

  it('never bring back a batter who is out', () => {
    for (const match of matches) {
      const out = new Set<string>();
      for (const ball of innings(match, 1)) {
        expect(out.has(ball.batter) || out.has(ball.nonStriker)).toBe(false);
        expect(ball.batter).not.toBe(ball.nonStriker);
        if (ball.wicket) out.add(ball.wicket.player);
      }
    }
  });
});
