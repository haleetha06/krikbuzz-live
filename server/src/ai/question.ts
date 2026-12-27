// Finds the players, team, innings and over that a question is about. Code does this, not the AI.
import type { Delivery } from '../../../shared/messages.ts';

const ORDINALS = `first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth
  thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth`.split(/\s+/);

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];

/** Names that share a word with the question, so "Nadi" finds Kabir Nadi. */
function namesIn(question: string, names: Iterable<string>): string[] {
  const asked = new Set(wordsOf(question));
  return [...new Set(names)].filter((name) =>
    wordsOf(name).some((word) => word !== 'xi' && asked.has(word)),
  );
}

export function playersIn(question: string, balls: Delivery[]): string[] {
  return namesIn(question, balls.flatMap((ball) => [ball.batter, ball.nonStriker, ball.bowler]));
}

export function teamIn(question: string, balls: Delivery[]): string | undefined {
  return namesIn(question, [balls[0].battingTeam, balls[0].bowlingTeam])[0];
}

export function inningsIn(question: string): 1 | 2 | undefined {
  if (/\b(first|1st) innings\b|\binnings (one|1)\b/i.test(question)) return 1;
  if (/\b(second|2nd) innings\b|\binnings (two|2)\b/i.test(question)) return 2;
}

/** "over 5", "5th over", "fifth over", "last over" or "this over". */
export function overIn(question: string): number | 'last' | 'current' | undefined {
  const text = question.toLowerCase();
  const digits = text.match(/\bover (?:number )?(\d{1,3})\b/) ?? text.match(/\b(\d{1,3})(?:st|nd|rd|th) over\b/);
  if (digits) return Number(digits[1]);
  const word = text.match(/\b(\w+) over\b/)?.[1] ?? '';
  if (['last', 'previous', 'latest'].includes(word)) return 'last';
  if (['this', 'current'].includes(word)) return 'current';
  if (ORDINALS.includes(word)) return ORDINALS.indexOf(word) + 1;
}

const NUMBER_WORDS = 'one two three four five six seven eight nine ten'.split(' ');

/** "last 5 overs", "past three overs" or "the previous 2 overs": how many recent overs, if any. */
export function recentOversIn(question: string): number | undefined {
  const word = question.toLowerCase().match(/\b(?:last|past|previous|latest|final) (\d{1,2}|[a-z]+) overs\b/)?.[1];
  if (word === undefined) return undefined;
  const number = /^\d+$/.test(word) ? Number(word) : NUMBER_WORDS.indexOf(word) + 1;
  return number > 0 ? number : undefined;
}
