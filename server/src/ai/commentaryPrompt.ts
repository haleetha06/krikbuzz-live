// What we tell the AI about each ball, and how we ask it to write.
import type { Delivery } from '../../../shared/messages.ts';
import { eventsOf, SENTENCE_STARTS, type Event } from './lineCheck.ts';

/** Go up by 1 after changing the instructions. Saved lines are then rewritten, a few at a time. */
export const COMMENTARY_VERSION = 2;

interface Wording {
  /** What happened, in words that fit into a sentence. */
  event: string;
  /** The line must contain one of these, because lineCheck.ts looks for them. */
  say: string[];
  /** Made-up players, so a copied example is refused as a stranger's name. */
  example: string;
}

export const WORDINGS: Record<Event, Wording> = {
  'no run': { event: 'a dot ball', say: ['dot ball', 'nothing', 'no run'], example: 'Sen gives nothing away, and Rao has to wait.' },
  'one run': { event: 'a single', say: ['single'], example: 'Just a single, and Rao is happy to take it.' },
  'two runs': { event: 'two runs', say: ['two', 'couple'], example: 'Good running from Rao brings a couple.' },
  'three runs': { event: 'three runs', say: ['three'], example: 'Rao keeps on running, and it is worth three!' },
  'four runs': { event: 'a four', say: ['four', 'boundary'], example: 'What a boundary! Rao makes Sen pay in style.' },
  'six runs': { event: 'a six', say: ['six', 'maximum'], example: 'Six! Rao launches it, and Sen can only stare.' },
  wide: { event: 'a wide', say: ['wide'], example: 'Sen loses control, and Rao happily lets the wide go.' },
  'no-ball': { event: 'a no-ball', say: ['no-ball'], example: 'A no-ball from Sen, and Rao gladly accepts the gift.' },
  bye: { event: 'a bye', say: ['bye'], example: 'It beats Rao and everyone else, and they steal a bye.' },
  'leg-bye': { event: 'a leg-bye', say: ['leg-bye'], example: 'Rao will take anything on offer, even a leg-bye.' },
  bowled: { event: 'the batter is bowled', say: ['bowled'], example: 'Bowled! Sen crashes through, and Rao has to go.' },
  caught: { event: 'the batter is caught by the fielder', say: ['caught'], example: 'Caught! Das holds on, and Rao has to walk back.' },
  lbw: { event: 'the batter is out lbw', say: ['lbw'], example: 'Sen traps Rao lbw, and what a moment that is!' },
  'run out': { event: 'the batter is run out by the fielder', say: ['run out'], example: 'Run out! Das is too sharp for Rao.' },
  stumped: { event: 'the batter is stumped by the fielder', say: ['stumped'], example: 'Stumped! Das is lightning quick, and Rao has to go.' },
};

/** Asking for a different opening each time stops every line from sounding the same. */
const OPENINGS = ['what happened', 'the bowler', 'the batter'];

/** The AI sees only this about each ball. It is never given the score, so it cannot misquote it. */
export function factsFor(ball: Delivery, id: number) {
  const { batter, bowler } = ball;
  const wordings = eventsOf(ball).map((event) => WORDINGS[event]);
  return {
    id,
    batter,
    bowler,
    fielder: ball.wicket?.fielder ?? undefined,
    event: wordings.map(({ event }) => event).join(' and '),
    say: wordings.map(({ say }) => say.join(' or ')),
    openWith: OPENINGS[id % OPENINGS.length],
  };
}

export const INSTRUCTIONS = `You are a cricket commentator on live TV, warm, quick and full of energy. For each ball, write one natural spoken line of 6 to 15 words.

Style:
- Sound like a person talking to fans, not a report. React to the moment: joy for a six, drama for a wicket, a wry smile for a dot ball.
- "event" says what happened. Work it into the sentence naturally. Never write phrases like "plays a no run" or "runs one run".
- Begin with the thing in "openWith". Use different verbs and a different shape for every line in the list.

Examples of the style, about other players:
${Object.values(WORDINGS).map(({ event, example }) => `- ${event}: ${example}`).join('\n')}

Rules. A line that breaks one is thrown away:
- Name the batter. You may also name the bowler and the fielder. Name nobody else.
- Include one of the words in each entry of "say". Claim nothing else: say "out", "gone" or "wicket" only when the batter is out.
- Write no digits, and no number except the runs in "event".
- Mention only this ball. Never use words like first, second, last, another, again, win, lead, target or crowd.
- You do not know the shot, the type of delivery or where the ball went, so never mention them. Avoid drive, pull, cut, edge, sweep, pace, fast, spin, straight, deep, point and cover.
- Start every sentence with a name from the facts or with one of these words: ${[...SENTENCE_STARTS].join(', ')}. Use no other capital letters.

Return one line for every id.`;

/** Our own labels, dropped into a sentence as they are: "plays a no run", "runs one run". */
const FLAT = /\b(an?|the|plays?|runs?|hits?) (no|one|two|three|four|six) runs?\b/i;

/** Returns why a line is too clumsy to use, or null. Facts are checked in lineCheck.ts. */
export function clumsiness(line: string): string | null {
  const phrase = line.match(FLAT)?.[0];
  return phrase ? `"${phrase}" sounds clumsy` : null;
}
