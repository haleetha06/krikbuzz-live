// Streaks and next chances for predictions. Pure functions, so they are easy to test.
import type { Prediction } from '../../../shared/api.ts';
import type { Delivery } from '../../../shared/messages.ts';
import { endsOver, nextOver } from '../../../shared/predictions.ts';

const RIGHT = 10;

/**
 * How many of the fan's newest picks in a row had the right bucket. The one next to it does not
 * count, or picking 6–10 every time would never lose. Picks that are waiting or void are skipped.
 * `predictions` is newest first. The server sends 20, so a longer streak shows as 20.
 */
export function streakOf(predictions: Prediction[]): number {
  const scored = predictions.filter(({ status }) => status === 'scored');
  const miss = scored.findIndex(({ points }) => points !== RIGHT);
  return miss === -1 ? scored.length : miss;
}

/**
 * The next over a fan has time to predict. Straight after an over, the next one starts within
 * seconds, so this names the one after it.
 */
export function nextChance(newest: Delivery): { innings: 1 | 2; over: number } | null {
  const next = nextOver(newest);
  if (!next || !endsOver(newest)) return next;
  return next.over < 20 ? { ...next, over: next.over + 1 } : null;
}
