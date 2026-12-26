import { describe, expect, it } from 'vitest';
import { rewordingProblem } from '../../server/src/ai/lineCheck.ts';
import { inningsFacts, SummaryBook } from '../../server/src/ai/summary.ts';
import { generateMatch } from '../../server/src/sim/generator.ts';

const scripts = new Map([1, 2, 3].map((id) => [id, generateMatch(id)]));

describe('the check on AI summaries', () => {
  const fact = 'Mohit Lahar top-scored with 49 off 24 balls.';

  it('lets a rewording through when it says the same thing', () => {
    expect(rewordingProblem('Mohit Lahar led the way with a brilliant 49 off just 24 balls!', fact)).toBeNull();
  });

  it.each([
    ['another number', 'Mohit Lahar led the way with 50 off 24 balls.'],
    ['an extra number', 'Mohit Lahar hit 5 sixes in his 49 off 24 balls.'],
    ['an extra number in words', 'Mohit Lahar hit three sixes in a 49 off 24 balls.'],
    ['numbers that changed places', 'Mohit Lahar faced 24 balls for his 49.'],
    ['another name', 'Mohit Lahar outshone Kohli with 49 off 24 balls.'],
    ['a missing name', 'A lovely 49 off 24 balls.'],
    ['an extra claim', 'Mohit Lahar drove his way to 49 off 24 balls.'],
  ])('refuses %s', (_what, line) => {
    expect(rewordingProblem(line, fact)).not.toBeNull();
  });

  it('refuses a result that is turned around', () => {
    expect(rewordingProblem('Banyan Tigers lost by 5 runs.', 'Banyan Tigers won by 5 runs.')).not.toBeNull();
  });
});

describe('a tie', () => {
  it('names everyone who shares it', () => {
    const [ball] = scripts.get(1)!;
    const over = (number: number, batter: string, bowler: string) => ({
      ...ball, over: number, batter, bowler, runs: 4, extras: 0, extraType: null, isLegal: true, isWicket: false, wicket: null,
    });
    const facts = inningsFacts([over(1, 'Asha One', 'Bela Two'), over(2, 'Chitra Three', 'Devi Four')]);
    expect(facts.slice(1)).toEqual([
      'Asha One and Chitra Three top-scored with 4 runs each.',
      'Bela Two and Devi Four had the best bowling, 0/4 each.',
      'The biggest overs were over 1 from Bela Two and over 2 from Devi Four, with 4 runs in each.',
    ]);
    const swapped = 'The big overs were over 1 from Devi Four and over 2 from Bela Two, with 4 runs in each.';
    expect(rewordingProblem(swapped, facts[3])).toBe('the names are different');
  });
});

describe('innings summaries', () => {
  const lastBall = (scriptId: number, innings: 1 | 2) =>
    scripts.get(scriptId)!.findLastIndex((ball) => ball.innings === innings) + 1;

  it('come only after the ball that ends an innings, with 3 highlights', () => {
    const book = new SummaryBook(scripts);
    for (const [scriptId, balls] of scripts) {
      const ends = balls.flatMap((_, index) => (book.after({ scriptId, ballNo: index + 1 }) ? [index + 1] : []));
      expect(ends).toEqual([lastBall(scriptId, 1), lastBall(scriptId, 2)]);
      expect(book.after({ scriptId, ballNo: ends[0] })!.highlights).toHaveLength(3);
    }
  });

  it('carry the figures of that match', () => {
    const book = new SummaryBook(scripts);
    // Match 2. The same figures come from adding up its stored balls with SQL.
    expect(book.after({ scriptId: 2, ballNo: lastBall(2, 2) })).toEqual({
      text: 'Harbour Kites made 162/7 in 20.0 overs. Banyan Tigers won by 5 runs.',
      highlights: [
        'Mohit Lahar top-scored with 49 off 24 balls.',
        'Suresh Pattha had the best bowling, 3/19 in 4.0 overs.',
        'The biggest over was over 19, when Gopal Chandan gave away 19 runs.',
      ],
      source: 'template',
    });
  });

  it('take an AI rewording only when every sentence is right', () => {
    const book = new SummaryBook(scripts);
    const [first] = book.toWrite();
    expect(book.offer(first, [...first.facts.slice(0, 3), 'It was 99 runs!'])).not.toBeNull();
    expect(book.offer(first, first.facts.slice(0, 2))).not.toBeNull();
    expect(book.after(first)!.source).toBe('template');
    expect(book.toWrite()).toHaveLength(5); // Two bad tries, so it is not asked for again.

    const [next] = book.toWrite();
    const result = book.after(next)!.text.replace(next.facts[0], '');
    expect(result).toMatch(/ won by | tie/);
    expect(next.facts.join()).not.toContain(result); // The AI is never shown who won.
    expect(book.offer(next, ['And ' + next.facts[0], ...next.facts.slice(1)])).toBeNull();
    expect(book.after(next)!.text).toBe(`And ${next.facts[0]}${result}`);
    expect(book.after(next)!.source).toBe('ai');
  });
});
