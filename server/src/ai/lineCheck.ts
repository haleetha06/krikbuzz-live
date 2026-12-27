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
  // In "a no-ball bowled by Paal" or "Paal bowled a wide", nobody is out.
  bowled: /(?<!\b(no-ball|wide|dot ball|delivery) )\bbowled\b(?! an? (no-ball|wide|dot ball|delivery)\b)/i,
  caught: /\b(caught|catch|catches)\b/i,
  lbw: /\blbw\b/i,
  'run out': /\brun[ -]out\b/i,
  // "Oont stumps Bargad" is a stumping, but "hits the stumps" is not, so a name must follow.
  stumped: /\b([Ss]tump(ed|ing)|STUMPED)\b|\bstumps (?=\p{Lu})/u,
} as const;
export type Event = keyof typeof CLAIMS;

const RUN_EVENTS: Record<number, Event> = {
  1: 'one run', 2: 'two runs', 3: 'three runs', 4: 'four runs', 6: 'six runs',
};

const CLAIMS_A_WICKET = /\b(out|wicket|dismissed|departs|gone|falls)\b/i;

/** Things we never tell the AI: other numbers, history, and where or how it was hit. */
const NOT_IN_THE_DATA = [
  /\b(zero|five|seven|eight|nine|ten|eleven|twelve|dozen|hundred|fifty|century|double|triple)\b/i,
  /\b(\w+teen|twenty|thirty|forty|sixty|seventy|eighty|ninety)\b/i,
  /\b(first|second|third|last|final|another|again|consecutive|successive|record|hat-trick|maiden|duck)\b/i,
  /\b(partnership|season|career|target|chas\w+|win|wins|winning|lead|crowd)\b/i,
  /\b(covers?|point|mid-\w+|midwicket|long-\w+|third man|fine leg|square|slips?|gully|straight|deep)\b/i,
  /\b(yorker|bouncer|full toss|googly|spin\w*|swing\w*|seam\w*|pace|fast)\b/i,
  /\b(high|low|air|sky|drift\w*|leg side|off side|overstep\w*|plumb|block\w*|today|tonight|fouls?|everything)\b/i,
  /\b(nobody|no one|(in|into|to) the stands|umpire\w*|decision|review\w*)\b/i,
  /\b(drives?|drove|driven|pull\w*|cuts?|hook\w*|sweeps?|swept|flick\w*|glanc\w*|edg\w*)\b/i,
];

/** Words that may start with a capital because they start a sentence. Every other one is a name. */
const SENTENCE_STARTS = new Set(
  `a an the and but it its that this there no nothing just only off for from with as what
   out four six one two three single dot wide no-ball bye leg-bye boundary maximum bowled
   caught stumped stumping lbw run gone wicket quiet tidy good great`.split(/\s+/),
);

/** The bowler does not cause these, so a line about one must not name the bowler. */
const NOT_BY_THE_BOWLER: Event[] = ['bye', 'leg-bye', 'run out'];
export const bowlerPlaysAPart = (ball: Delivery) =>
  !eventsOf(ball).some((event) => NOT_BY_THE_BOWLER.includes(event));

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

  const invented = [/\d/, ...NOT_IN_THE_DATA].map((words) => line.match(words)?.[0]).find(Boolean);
  if (invented) return `"${invented}" is not in the data`;

  const bowler = bowlerPlaysAPart(ball) ? ball.bowler : '';
  const people = [ball.batter, bowler, ball.wicket?.fielder ?? ''].join(' ').split(' ');
  const stranger = capitalsIn(line).find((word) => !people.includes(word));
  if (stranger) return `"${stranger}" is not on this ball`;
  if (!ball.batter.split(' ').some((name) => line.includes(name))) return 'does not name the batter';
  const repeated = [ball.batter, ball.bowler, ball.wicket?.fielder].find(
    (player) => player && timesNamed(line, player) > 1,
  );
  if (repeated) return `names ${repeated} twice`;
  return null;
}

/** A full name counts once. "Jamun watches Jamun run three" makes one player sound like two. */
function timesNamed(line: string, player: string): number {
  // A name may hold characters that mean something in a pattern, such as "(" or ".".
  const names = [player, ...player.split(' ')].map((name) => name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('|');
  return line.match(new RegExp(`(?<!\\p{L})(${names})(?!\\p{L})`, 'gu'))?.length ?? 0;
}

/** The words with a capital that are not a usual start of a sentence. They should all be names. */
const capitalsIn = (text: string) =>
  (text.match(/\p{Lu}[\p{L}-]*/gu) ?? []).filter((word) => !SENTENCE_STARTS.has(word.toLowerCase()));

/** Words that would turn a result around. */
const REVERSES_THE_RESULT = /\b(lost|loses?|losing|beaten|beat|defeat\w*|fail\w*|not|never)\b/i;

const numbersIn = (text: string) => text.match(/\d+(?:[./]\d+)*/g) ?? [];

/**
 * Checks an AI rewording of a sentence that our code wrote. It must have the same numbers in the
 * same order, name the same people and teams, and claim nothing that the sentence does not say.
 */
export function rewordingProblem(line: string, fact: string): string | null {
  if (line.length > fact.length * 2 || /[\r\n]/.test(line)) return 'too long';
  if (numbersIn(line).join() !== numbersIn(fact).join()) return 'the numbers are different';

  // A word that the fact has in small letters is not a name: "over 18" may become "Over 18".
  const ordinary = fact.split(/[^\p{L}-]+/u);
  const namesIn = (text: string) => [
    ...new Set(capitalsIn(text).filter((word) => !ordinary.includes(word.toLowerCase()))),
  ];
  const stranger = namesIn(line).find((name) => !namesIn(fact).includes(name));
  if (stranger) return `"${stranger}" is not in the facts`;
  if (namesIn(line).join() !== namesIn(fact).join()) return 'the names are different';

  // "had the best bowling" may become "bowled well". That sentence names only bowlers.
  const said = fact.toLowerCase().replace('bowling', 'bowling bowled');
  const claims = [...Object.values(CLAIMS), ...NOT_IN_THE_DATA, CLAIMS_A_WICKET, REVERSES_THE_RESULT];
  const invented = claims.map((words) => line.match(words)?.[0]).find(
    (word) => word && !said.includes(word.toLowerCase()),
  );
  return invented ? `"${invented}" is not in the facts` : null;
}
