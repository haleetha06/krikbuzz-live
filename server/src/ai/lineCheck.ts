// Decides whether an AI commentary line may be shown. The AI is told these rules too, but a
// rule in a prompt is only a request. This file is what stops an invented fact.
import type { Delivery } from '../../../shared/messages.ts';

const MAX_LENGTH = 140;

/** The words that claim each thing that can happen on a ball. */
const CLAIMS = {
  'no run': /\b(dot|no runs?|nothing|scoreless)\b/i,
  'one run': /\b(one|single)\b/i,
  'two runs': /\b(two|couple)\b/i,
  'three runs': /\bthree\b/i,
  'four runs': /\b(four|boundary)\b/i,
  'six runs': /\b(six|maximum)\b/i,
  wide: /\bwide\b/i,
  'no-ball': /\bno-ball\b/i,
  bye: /(?<!leg-)\bbyes?\b/i,
  'leg-bye': /\bleg-byes?\b/i,
  bowled: /\bbowled\b/i,
  caught: /\b(caught|catch|catches)\b/i,
  lbw: /\blbw\b/i,
  'run out': /\brun[ -]out\b/i,
  stumped: /\bstumped\b/i,
} as const;
export type Event = keyof typeof CLAIMS;

const RUN_EVENTS: Record<number, Event> = {
  1: 'one run', 2: 'two runs', 3: 'three runs', 4: 'four runs', 6: 'six runs',
};

const CLAIMS_A_WICKET = /\b(out|wicket|dismissed|departs|gone|falls)\b/i;

/** Things one ball cannot tell us: other numbers, history, and where or how it was hit. */
const NOT_IN_THE_DATA = [
  /\d/,
  /\b(zero|five|seven|eight|nine|ten|eleven|twelve|dozen|hundred|fifty|century|double|triple)\b/i,
  /\b(\w+teen|twenty|thirty|forty|sixty|seventy|eighty|ninety)\b/i,
  /\b(first|second|third|last|final|another|again|consecutive|successive|record|hat-trick|maiden|duck)\b/i,
  /\b(partnership|season|career|target|chase|win|wins|winning|lead|crowd)\b/i,
  /\b(covers?|point|mid-\w+|midwicket|long-\w+|third man|fine leg|square|slips?|gully|straight|deep)\b/i,
  /\b(yorker|bouncer|full toss|googly|spin\w*|swing\w*|seam\w*|pace|fast)\b/i,
  /\b(drives?|drove|driven|pull\w*|cuts?|hook\w*|sweeps?|swept|flick\w*|glanc\w*|edg\w*)\b/i,
];

/** Words that may start with a capital because they start a sentence. Every other one is a name. */
export const SENTENCE_STARTS = new Set(
  `a an the and but it its that this there no nothing just only off for from with as what
   out four six one two three single dot wide no-ball bye leg-bye boundary maximum bowled
   caught stumped lbw run gone wicket quiet tidy good great`.split(/\s+/),
);

/** What happened on the ball. A no-ball that is also hit for four has two events. */
export function eventsOf(ball: Delivery): Event[] {
  if (ball.wicket) return [ball.wicket.kind];
  const events: Event[] = [];
  if (ball.extraType) events.push(ball.extraType);
  if (ball.runs > 0) events.push(RUN_EVENTS[ball.runs]);
  return events.length > 0 ? events : ['no run'];
}

/** Returns why the line may not be shown, or null when everything in it is true to the ball. */
export function problemWith(line: string, ball: Delivery): string | null {
  if (line.length > MAX_LENGTH || /[\r\n]/.test(line)) return 'too long';

  const happened = eventsOf(ball);
  for (const [event, words] of Object.entries(CLAIMS) as [Event, RegExp][]) {
    const claimed = words.test(line);
    if (happened.includes(event) && !claimed) return `does not say "${event}"`;
    if (!happened.includes(event) && claimed) return `says "${event}", which did not happen`;
  }
  if (!ball.isWicket && CLAIMS_A_WICKET.test(line)) return 'claims a wicket';

  const invented = NOT_IN_THE_DATA.map((words) => line.match(words)?.[0]).find(Boolean);
  if (invented) return `"${invented}" is not in the data`;

  const people = [ball.batter, ball.bowler, ball.wicket?.fielder ?? ''].join(' ').split(' ');
  const stranger = (line.match(/\p{Lu}[\p{L}-]*/gu) ?? []).find(
    (word) => !people.includes(word) && !SENTENCE_STARTS.has(word.toLowerCase()),
  );
  if (stranger) return `"${stranger}" is not on this ball`;
  if (!ball.batter.split(' ').some((name) => line.includes(name))) return 'does not name the batter';
  return null;
}
