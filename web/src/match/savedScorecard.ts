// Keeps the last scorecard on the phone, to show when the app is opened with no network.
import type { Match } from '../../../shared/api.ts';
import type { BallMessage } from '../../../shared/messages.ts';

const STORAGE_KEY = 'krikbuzz.scorecard';

export interface Scorecard {
  match: Match;
  /** Every ball we have of the match being played, oldest first. */
  balls: BallMessage[];
}

/** Leaves out balls of earlier matches, so it stays small: under 300 balls. */
export function saveScorecard(match: Match, balls: BallMessage[]): void {
  const run = balls.at(-1)?.run;
  const scorecard: Scorecard = { match, balls: balls.filter((ball) => ball.run === run) };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(scorecard));
  } catch {
    // Storage is full or blocked. Only the offline scorecard is lost.
  }
}

export function readScorecard(matchId: string): Scorecard | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Scorecard | null;
    return saved?.match.id === matchId && saved.balls.length > 0 ? saved : null;
  } catch {
    return null; // Storage is blocked or damaged.
  }
}
