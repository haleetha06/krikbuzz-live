// What we tell the AI about each ball, and how we ask it to write.
import type { Delivery } from '../../../shared/messages.ts';
import { bowlerPlaysAPart, eventsOf, type Event } from './lineCheck.ts';

/** Go up by 1 after changing the instructions. Saved lines are then rewritten, a few at a time. */
export const COMMENTARY_VERSION = 2;

interface Wording {
  /** What happened, in words that fit into a sentence. */
  event: string;
  /** The line must contain one of these, because lineCheck.ts looks for them. */
  say: string[];
  /** A way to open the line with the result. */
  shout: string;
  /** Lines in the style we want. Rao bats, Sen bowls and Das fields. */
  examples: string[];
}

export const WORDINGS: Record<Event, Wording> = {
  'no run': {
    event: 'a dot ball', say: ['dot ball', 'nothing', 'no run'], shout: 'Dot ball!',
    examples: [
      'Sen gives nothing away, and Rao has to wait.',
      'Rao gets nothing for all that effort.',
      'Dot ball! Sen wears the smile, Rao wears the frown.',
    ],
  },
  'one run': {
    event: 'a single', say: ['single'], shout: 'Just a single',
    examples: ['Rao is happy to take the single and move along.', 'Just a single, and Sen will settle for that against Rao.'],
  },
  'two runs': {
    event: 'two runs', say: ['two', 'couple'], shout: 'Two runs',
    examples: ['Rao wants two and gets them, what hunger!', 'Sen has to watch Rao scamper back for a couple.'],
  },
  'three runs': {
    event: 'three runs', say: ['three'], shout: 'Three runs!',
    examples: ['Rao just keeps running, and it is worth three!'],
  },
  'four runs': {
    event: 'a four', say: ['four', 'boundary'], shout: 'Four!',
    examples: ['Four! Rao makes Sen pay in style.', 'Rao finds the boundary, and Sen can only sigh.'],
  },
  'six runs': {
    event: 'a six', say: ['six', 'maximum'], shout: 'Six!',
    examples: ['Six! Rao launches it, and Sen can only stare.', 'Sen is sent sailing for six, take a bow, Rao!'],
  },
  wide: {
    event: 'a wide', say: ['wide'], shout: 'Wide!',
    examples: ['Sen loses control, and Rao happily lets the wide go.', 'Wide! Rao says thank you very much to Sen.'],
  },
  'no-ball': {
    event: 'a no-ball', say: ['no-ball'], shout: 'No-ball!',
    examples: ['No-ball! Sen will be cross with that gift to Rao.'],
  },
  bye: {
    event: 'a bye', say: ['bye'], shout: 'A bye',
    examples: ['Rao sneaks a bye, and every little helps.'],
  },
  'leg-bye': {
    event: 'a leg-bye', say: ['leg-bye'], shout: 'A leg-bye',
    examples: ['Rao will take anything on offer, even a leg-bye.'],
  },
  bowled: {
    event: 'bowled', say: ['bowled'], shout: 'Bowled!',
    examples: ['Bowled! Sen crashes through, and Rao has to go.'],
  },
  caught: {
    event: 'caught', say: ['caught'], shout: 'Caught!',
    examples: ['Caught! Das holds on, and Rao has to walk back.', 'Sen gets the breakthrough, Rao caught by a delighted Das!'],
  },
  lbw: {
    event: 'out lbw', say: ['lbw'], shout: 'Lbw!',
    examples: ['Sen traps Rao lbw, and what a moment that is!'],
  },
  'run out': {
    event: 'run out', say: ['run out'], shout: 'Run out!',
    examples: ['Run out! Das is too sharp for Rao.'],
  },
  stumped: {
    event: 'stumped', say: ['stumped'], shout: 'Stumped!',
    examples: ['Stumped! Das is lightning quick, and Rao has to go.'],
  },
};

const surname = (name: string) => name.split(' ').at(-1)!;

/** The AI sees only this about each ball. It is never given the score, so it cannot misquote it. */
export function factsFor(ball: Delivery, id: number) {
  const batter = surname(ball.batter);
  // Left out when the bowler did not cause it, so the AI cannot blame or praise the wrong person.
  const bowler = bowlerPlaysAPart(ball) ? surname(ball.bowler) : undefined;
  const wordings = eventsOf(ball).map((event) => WORDINGS[event]);
  // The exact words to open with, so there is no hint to copy by mistake. Taking turns keeps
  // the lines from sounding the same.
  const openings = [wordings[0].shout, bowler ?? batter, batter];
  return {
    id,
    batter,
    bowler,
    fielder: ball.wicket?.fielder ? surname(ball.wicket.fielder) : undefined,
    event: wordings.map(({ event }) => event).join(' and '),
    mustInclude: wordings.map(({ say }) => say.join(' or ')),
    startWith: openings[id % openings.length],
  };
}

export const INSTRUCTIONS = `You are a much-loved cricket commentator on live TV. For each ball, say one line of 6 to 15 words, the way you would say it out loud to fans.

Lines in the right style. Here Rao is batting, Sen is bowling and Das is fielding:
${Object.values(WORDINGS).flatMap(({ event, examples }) => examples.map((line) => `- ${event}: ${line}`)).join('\n')}

How to write:
- Begin the line with exactly the words in "startWith".
- Always use the players' names. Never write "the batter", "the bowler", "the fielder" or "what happened".
- "batter" is the one batting and "bowler" is the one bowling. Do not mix them up. When there is no "bowler" in the facts, do not mention the bowling.
- Say more than the bare result. "Sen gives a single to Rao" is too flat.
- Show feeling: joy for a six, drama for a wicket, a wry smile for a dot ball.
- Give every line in the list its own verbs and its own shape. Do not repeat the lines above.

Rules. A line that breaks one is thrown away:
- Name the batter. Use each player's name only once. Name nobody who is not in the facts for that ball.
- Include one of the words in each entry of "mustInclude", and claim nothing else. Say "out", "gone" or "wicket" only when the batter is out.
- Say "bowled" only when the event is "bowled", as in "Rao is bowled". For any other ball, the bowler "delivers" it or "sends it down".
- Write no digits, and no number except the runs in "event".
- Mention only this ball. Never use words like first, second, last, another, again, today, win, lead, target or crowd.
- You cannot see the shot, the type of delivery, where the ball went, the umpire or the fans. Never use words like drive, pull, cut, edge, sweep, block, high, low, drift, pace, fast, spin, straight, deep, point, cover, stands, decision or nobody.
- Use capital letters only for names and for the first word.

Return one line for every id.`;

const CLUMSY = [
  // Our own labels, dropped into a sentence as they are: "plays a no run", "runs one run".
  /\b(an?|the|plays?|runs?|hits?) (no|one|two|three|four|six) runs?\b/i,
  // Beside a name, these read like one more person.
  /\bthe (batter|batsman|bowler|fielder|striker)\b/i,
  /\bwhat happen(s|ed)\b/i,
  /\b(bowled|caught|stumped) dismissal\b/i,
];

/** Returns why a line is too clumsy to use, or null. Facts are checked in lineCheck.ts. */
export function clumsiness(line: string): string | null {
  const phrase = CLUMSY.map((words) => line.match(words)?.[0]).find(Boolean);
  return phrase ? `"${phrase}" sounds clumsy` : null;
}
