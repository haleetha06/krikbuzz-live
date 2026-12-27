import { expect, test } from 'vitest';
import { isInningsBreak } from '../../web/src/ad/inningsBreak.ts';
import { twoMatches } from '../screens/pretendMatch.ts';

const balls = twoMatches(1, 2);

test('there is one innings break in each match, after the first innings', () => {
  const breaks = balls.filter((ball, place) => isInningsBreak(balls[place - 1] ?? null, ball));
  expect(breaks.map(({ run, innings }) => [run, innings])).toEqual([[1, 1], [2, 1]]);
  for (const { seq } of breaks) expect(balls[seq].innings).toBe(2);
});

test('a fan who arrives or comes back during the break gets no ad', () => {
  const last = balls.findLast(({ run, innings }) => run === 1 && innings === 1)!;
  expect(isInningsBreak(null, last)).toBe(false);
  expect(isInningsBreak(balls[last.seq - 4], last)).toBe(false);
});
