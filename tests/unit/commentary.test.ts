import { describe, expect, it } from 'vitest';
import type { Delivery } from '../../shared/messages.ts';
import { CommentaryBook } from '../../server/src/ai/commentary.ts';
import { clumsiness, factsFor, WORDINGS } from '../../server/src/ai/commentaryPrompt.ts';
import { problemWith, type Event } from '../../server/src/ai/lineCheck.ts';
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

/** A plain, true line for any ball. */
const lineFor = (each: Delivery) =>
  `${each.batter}: ${factsFor(each, 0).mustInclude.map((words) => words.split(' or ')[0]).join(' and ')}.`;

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
    expect(book.progress()).toBe(`0 of ${total} balls have a new AI line, 0 have an older one, ${total} have a template line, and 1 will not be asked for again`);
  });

  it('keeps an older AI line in use until a better one replaces it', () => {
    const book = new CommentaryBook(scripts);
    const [next] = book.nextToWrite({ run: 1, ballNo: 0 }, 1);
    const older = lineFor(next.ball);
    expect(book.offer(next, older, 1)).toBeNull();
    expect(book.lineFor(next)).toEqual({ text: older, source: 'ai' });

    expect(book.nextToWrite({ run: 1, ballNo: 0 }, 1)[0].ballNo).toBe(next.ballNo);
    expect(book.offer(next, 'Kohli hits 100!')).not.toBeNull();
    expect(book.lineFor(next).text).toBe(older);

    expect(book.offer(next, `And ${older}`)).toBeNull();
    expect(book.lineFor(next).text).toBe(`And ${older}`);
    expect(book.nextToWrite({ run: 1, ballNo: 0 }, 1)[0].ballNo).not.toBe(next.ballNo);
  });
});

describe('what the AI is told', () => {
  it('gets no score, so it cannot misquote one', () => {
    expect(factsFor(caught, 3)).toEqual({
      id: 3, batter: 'Nadi', bowler: 'Dori', fielder: 'Samudra',
      event: 'caught', mustInclude: ['caught'], startWith: 'Caught!',
    });
  });

  it('gets examples that pass our own checks, for everything that can happen', () => {
    const players = { batter: 'Ravi Rao', bowler: 'Omar Sen' };
    const extras: Event[] = ['wide', 'no-ball', 'bye', 'leg-bye'];
    const runs: Partial<Record<Event, number>> = {
      'no run': 0, 'one run': 1, 'two runs': 2, 'three runs': 3, 'four runs': 4, 'six runs': 6,
    };
    for (const [event, { examples, say, shout }] of Object.entries(WORDINGS) as [Event, (typeof WORDINGS)[Event]][]) {
      const isExtra = extras.includes(event);
      const facts = isExtra
        ? { extras: 1, extraType: event as Delivery['extraType'] }
        : event in runs
          ? { runs: runs[event] }
          : { isWicket: true, wicket: { kind: event, player: 'Ravi Rao', fielder: 'Leo Das' } as Delivery['wicket'] };
      const delivery = ball({ ...players, ...facts });
      for (const line of [...examples, ...say.map((words) => `${shout} It is ${words} for Rao.`)]) {
        expect([line, problemWith(line, delivery), clumsiness(line)]).toEqual([line, null, null]);
      }
      // The players are made up, so an example that is copied word for word is refused.
      const real = { ...delivery, batter: 'Kabir Nadi', bowler: 'Parth Dori' };
      for (const line of examples) expect(problemWith(line, real)).not.toBeNull();
    }
  });

  // All of these came from the real Gemini, in version 1 or in the trial of version 2.
  it.each([
    'Rafiq Jahaaz plays a no run.',
    'Shiv Langar runs one run.',
    'What happened is a wide, and Neel Samudra smiles.',
    'The bowler bowls a dot ball to Neel Samudra.',
    'The batter watches a wide sail past Neel Samudra safely.',
    'Gopal Chandan delivers a bowled dismissal.',
  ])('refuses clumsy wording: %s', (line) => {
    expect(clumsiness(line)).not.toBeNull();
  });

  it('refuses details that the trial made up', () => {
    const hitHigh = 'Nadi hits it high and is caught by Samudra.';
    expect(problemWith(hitHigh, caught)).toBe('"high" is not in the data');
    expect(problemWith('Nadi hits a four today.', four)).toBe('"today" is not in the data');
    const hitNoBall = ball({ runs: 4, extras: 1, extraType: 'no-ball', isLegal: false });
    expect(problemWith('No-ball! Dori concedes a boundary and a foul to Nadi.', hitNoBall)).toBe('"foul" is not in the data');
  });

  // The first three came from the last trial with the real Gemini, with this ball's players.
  it.each([
    ['bye', 'Nadi sneaks a bye while nobody is looking.', '"nobody" is not in the data'],
    ['six', 'Six! Nadi sends Dori into the stands.', '"into the stands" is not in the data'],
    ['lbw', 'Dori gets Nadi lbw, an absolute out decision!', '"decision" is not in the data'],
    ['six', 'Six! Nadi stands tall against Dori.', null],
  ])('refuses scenes that the trial made up, and only those: %s, %s', (event, line, problem) => {
    const balls: Record<string, Delivery> = {
      bye: ball({ extras: 1, extraType: 'bye' }),
      six: ball({ runs: 6 }),
      lbw: ball({ isWicket: true, wicket: { kind: 'lbw', player: 'Kabir Nadi', fielder: null } }),
    };
    expect(problemWith(line, balls[event])).toBe(problem);
  });

  it('refuses a line that names one player twice', () => {
    const three = ball({ runs: 3 });
    expect(problemWith('Three runs! Nadi watches Nadi run three.', three)).toBe('names Kabir Nadi twice');
    expect(problemWith('Kabir takes three, and Nadi smiles.', three)).toBe('names Kabir Nadi twice');
    expect(problemWith('Dori sighs as Nadi takes three off Dori.', three)).toBe('names Parth Dori twice');
    expect(problemWith('Kabir Nadi takes three off Parth Dori.', three)).toBeNull();
  });

  it('knows a stumping from the stumps', () => {
    const wicket = (kind: 'stumped' | 'bowled') =>
      ball({ isWicket: true, wicket: { kind, player: 'Kabir Nadi', fielder: kind === 'stumped' ? 'Neel Samudra' : null } });
    expect(problemWith('Dori smiles as Samudra stumps Nadi in a flash.', wicket('stumped'))).toBeNull();
    expect(problemWith('A brilliant stumping by Samudra, and Nadi is gone.', wicket('stumped'))).toBeNull();
    expect(problemWith('Samudra hits the stumps, and Nadi is gone.', wicket('stumped'))).toBe('does not say "stumped"');
    expect(problemWith('Bowled! Dori hits the stumps, and Nadi is gone.', wicket('bowled'))).toBeNull();
    expect(problemWith('Samudra stumps Nadi.', caught)).not.toBeNull();
  });

  it('counts names with special characters', () => {
    const four = ball({ runs: 4, batter: 'Leo (Jr) Nadi', bowler: "Parth O'Dori" });
    expect(problemWith('Four! Nadi hits it, and Nadi smiles.', four)).toBe('names Leo (Jr) Nadi twice');
  });

  it('knows a ball that is bowled from a batter who is bowled', () => {
    const noBall = ball({ extras: 1, extraType: 'no-ball', isLegal: false });
    const wide = ball({ extras: 1, extraType: 'wide', isLegal: false });
    const bowled = ball({ isWicket: true, wicket: { kind: 'bowled', player: 'Kabir Nadi', fielder: null } });
    expect(problemWith('Nadi enjoys a no-ball bowled by Dori.', noBall)).toBeNull();
    expect(problemWith('Dori bowled a wide, and Nadi smiles.', wide)).toBeNull();
    expect(problemWith('Nadi is bowled by Dori, what a moment!', bowled)).toBeNull();
    for (const line of ['Dot ball! Nadi is bowled by Dori.', 'Dot ball! Dori bowled a helpless Nadi.']) {
      expect(problemWith(line, dot)).toBe('says "bowled", which did not happen');
    }
  });

  it('keeps the bowler out of byes and run outs', () => {
    const bye = ball({ extras: 1, extraType: 'bye' });
    const runOut = ball({ isWicket: true, wicket: { kind: 'run out', player: 'Kabir Nadi', fielder: 'Neel Samudra' } });
    expect(problemWith('Dori concedes a bye against Nadi quite easily.', bye)).toBe('"Dori" is not on this ball');
    expect(problemWith('Samudra and Dori combine for a run out of Nadi.', runOut)).toBe('"Dori" is not on this ball');
    expect(problemWith('Run out! Samudra is too sharp for Nadi.', runOut)).toBeNull();
    for (const each of [bye, runOut]) expect(JSON.stringify(factsFor(each, 1))).not.toContain('Dori');
  });
});
