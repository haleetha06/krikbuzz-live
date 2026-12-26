import { describe, expect, it } from 'vitest';
import type { Delivery } from '../../shared/messages.ts';
import { CommentaryBook } from '../../server/src/ai/commentary.ts';
import { factsFor } from '../../server/src/ai/commentaryWriter.ts';
import { problemWith } from '../../server/src/ai/lineCheck.ts';
import { templateLine } from '../../server/src/ai/templates.ts';
import { generateMatch } from '../../server/src/sim/generator.ts';

const ball = (facts: Partial<Delivery>): Delivery => ({
  innings: 1, battingTeam: 'Monsoon XI', bowlingTeam: 'Harbour Kites', over: 3, ball: 2,
  batter: 'Kabir Nadi', nonStriker: 'Arun Megham', bowler: 'Parth Dori',
  runs: 0, extras: 0, extraType: null, isLegal: true, isWicket: false, wicket: null,
  score: { runs: 24, wickets: 1, overs: '2.2', runRate: 10.29 }, target: null,
  ...facts,
});
const four = ball({ runs: 4 });
const dot = ball({});
const caught = ball({
  isWicket: true,
  wicket: { kind: 'caught', player: 'Kabir Nadi', fielder: 'Neel Samudra' },
});

describe('the check on AI commentary', () => {
  it('lets a line through when it only says what happened', () => {
    expect(problemWith('Four! Nadi finds the boundary off Dori.', four)).toBeNull();
    expect(problemWith('Dori keeps it tidy, and Kabir Nadi gets no run.', dot)).toBeNull();
    expect(problemWith('Out! Nadi is caught by Samudra off Dori.', caught)).toBeNull();
    const hitNoBall = ball({ runs: 4, extras: 1, extraType: 'no-ball', isLegal: false });
    expect(problemWith('A no-ball from Dori, and Nadi hits it for four.', hitNoBall)).toBeNull();
  });

  it.each([
    ['a number', 'Four! Nadi moves to 45.'],
    ['a number in words', 'Four! Nadi reaches fifty.'],
    ['the wrong runs', 'Nadi hits Dori for six.'],
    ['two results at once', 'Four! Or was that a six from Nadi?'],
    ['a player who is not on this ball', 'Four! Kohli would be proud of that, Nadi.'],
    ['a player whose name starts the line', 'Megham watches Nadi hit a four.'],
    ['a wicket that did not fall', 'Nadi is out trying to hit a four.'],
    ['history', 'Another four for Nadi.'],
    ['a shot nobody recorded', 'Nadi drives Dori for four.'],
    ['a place nobody recorded', 'Nadi finds the covers boundary for four.'],
    ['nothing about the result', 'Nadi and Dori are having a good battle.'],
    ['an empty line', ''],
  ])('refuses %s', (_what, line) => {
    expect(problemWith(line, four)).not.toBeNull();
  });
});

describe('the lines used without AI', () => {
  const balls = Array.from({ length: 50 }, (_, seed) => generateMatch(seed + 1)).flat();

  it('name only the people on the ball, and no number except its runs', () => {
    for (const each of balls) {
      for (const turn of [0, 1, 2]) {
        const line = templateLine(each, turn);
        expect(line).not.toMatch(/undefined|null/);
        expect((line.match(/\d+/g) ?? []).every((number) => Number(number) === each.runs)).toBe(true);
      }
    }
  });
});

describe('the commentary book', () => {
  const scripts = new Map([1, 2, 3].map((id) => [id, generateMatch(id)]));
  const total = [...scripts.values()].reduce((sum, balls) => sum + balls.length, 0);

  it('starts with a template line for every ball, and never lets a bad AI line replace it', () => {
    const book = new CommentaryBook(scripts);
    const id = { scriptId: 1, ballNo: 1 };
    const before = book.lineFor(id);
    expect(before.source).toBe('template');
    expect(book.offer(id, 'Kohli hits 100!')).not.toBeNull();
    expect(book.lineFor(id)).toEqual(before);
  });

  it('asks for the balls that fans will see next, then all the others once', () => {
    const book = new CommentaryBook(scripts);
    const next = book.nextToWrite({ run: 1, ballNo: 40 }, 2);
    expect(next.map(({ ballNo }) => ballNo)).toEqual([41, 42]);
    const all = book.nextToWrite({ run: 1, ballNo: 40 }, 10_000);
    expect(new Set(all.map(({ scriptId, ballNo }) => `${scriptId}:${ballNo}`)).size).toBe(total);
    expect(all).toHaveLength(total);
  });

  it('stops asking about a ball after two bad lines', () => {
    const book = new CommentaryBook(scripts);
    const [first] = book.nextToWrite({ run: 1, ballNo: 0 }, 1);
    book.offer(first, 'bad');
    book.offer(first, 'bad');
    expect(book.nextToWrite({ run: 1, ballNo: 0 }, 1)[0].ballNo).toBe(2);
    expect(book.progress()).toBe(`0 of ${total} balls have an AI line, 1 keep their template line`);
  });

  it('gives the AI no score, so it cannot misquote one', () => {
    expect(factsFor(caught, 3)).toEqual({
      id: 3, batter: 'Kabir Nadi', bowler: 'Parth Dori', fielder: 'Neel Samudra', event: 'caught',
    });
  });
});
