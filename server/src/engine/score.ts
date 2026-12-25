// Cricket scoring rules. Pure functions: no database, network or clock.
import type { ExtraType, Score } from '../../../shared/messages.ts';

export const BALLS_PER_OVER = 6;

export interface InningsTotals {
  runs: number;
  wickets: number;
  legalBalls: number;
}

/** The parts of a delivery that change the score. */
export interface ScoringFacts {
  runs: number;
  extras: number;
  extraType: ExtraType | null;
  isWicket: boolean;
}

export function emptyInnings(): InningsTotals {
  return { runs: 0, wickets: 0, legalBalls: 0 };
}

/** Wides and no-balls must be bowled again, so they never count towards the over. */
export function isLegalDelivery(extraType: ExtraType | null): boolean {
  return extraType !== 'wide' && extraType !== 'no-ball';
}

export function addDelivery(totals: InningsTotals, ball: ScoringFacts): InningsTotals {
  return {
    runs: totals.runs + ball.runs + ball.extras,
    wickets: totals.wickets + (ball.isWicket ? 1 : 0),
    legalBalls: totals.legalBalls + (isLegalDelivery(ball.extraType) ? 1 : 0),
  };
}

export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

/** Runs per over, to 2 decimals. Uses balls, because 3.2 overs is 3 and a third, not 3.2. */
export function runRate(runs: number, legalBalls: number): number {
  if (legalBalls === 0) return 0;
  return Math.round((runs * BALLS_PER_OVER * 100) / legalBalls) / 100;
}

export function toScore(totals: InningsTotals): Score {
  return {
    runs: totals.runs,
    wickets: totals.wickets,
    overs: formatOvers(totals.legalBalls),
    runRate: runRate(totals.runs, totals.legalBalls),
  };
}

/** How many runs the batters physically ran. If it is odd, they have swapped ends. */
export function runsRan(ball: ScoringFacts): number {
  // A wide or no-ball includes 1 penalty run that nobody ran.
  const penalty = isLegalDelivery(ball.extraType) ? 0 : 1;
  return ball.runs + ball.extras - penalty;
}
