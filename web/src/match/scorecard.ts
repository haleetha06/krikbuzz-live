// Adds up what the screens show, from the balls alone. Pure functions, so they are easy to test.
import type { BallMessage, Delivery } from '../../../shared/messages.ts';
import { endsInnings } from '../../../shared/predictions.ts';

const BALLS_IN_INNINGS = 120;
const WICKETS_IN_INNINGS = 10;

/** 1 "run", 2 "runs". */
export function count(amount: number, word: string): string {
  return `${amount} ${word}${amount === 1 ? '' : 's'}`;
}

export function totalRuns(balls: Delivery[]): number {
  return balls.reduce((total, ball) => total + ball.runs + ball.extras, 0);
}

/** The balls bowled so far in the innings that `ball` belongs to. */
export function inningsOf(balls: BallMessage[], ball: BallMessage): BallMessage[] {
  return balls.filter((other) => other.run === ball.run && other.innings === ball.innings);
}

export interface Over {
  balls: BallMessage[];
  runs: number;
}

/** Puts balls that are next to each other in the same over together, in the order they came. */
export function groupByOver(balls: BallMessage[]): Over[] {
  const overs: Over[] = [];
  for (const ball of balls) {
    const current = overs.at(-1);
    const last = current?.balls[0];
    const isSame =
      last?.run === ball.run && last.innings === ball.innings && last.over === ball.over;
    if (current && isSame) {
      current.balls.push(ball);
      current.runs += ball.runs + ball.extras;
    } else {
      overs.push({ balls: [ball], runs: ball.runs + ball.extras });
    }
  }
  return overs;
}

export function battingFigures(innings: Delivery[], batter: string) {
  const faced = innings.filter((ball) => ball.batter === batter);
  return {
    runs: faced.reduce((total, ball) => total + ball.runs, 0),
    // A wide does not count as a ball faced. A no-ball does.
    balls: faced.filter((ball) => ball.extraType !== 'wide').length,
  };
}

export function bowlingFigures(innings: Delivery[], bowler: string) {
  const bowled = innings.filter((ball) => ball.bowler === bowler);
  const legalBalls = bowled.filter((ball) => ball.isLegal).length;
  return {
    // Byes and leg-byes are not the bowler's fault, and neither is a run out.
    runs: bowled.reduce((total, ball) => total + ball.runs + (ball.isLegal ? 0 : ball.extras), 0),
    wickets: bowled.filter((ball) => ball.wicket && ball.wicket.kind !== 'run out').length,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
  };
}

/** The two batters, whoever came in first on top, so the names don't swap places on every single. */
export function battersInOrder(innings: Delivery[], ball: Delivery): [string, string] {
  for (const { batter, nonStriker } of innings) {
    for (const name of [batter, nonStriker]) {
      if (name === ball.batter) return [ball.batter, ball.nonStriker];
      if (name === ball.nonStriker) return [ball.nonStriker, ball.batter];
    }
  }
  return [ball.batter, ball.nonStriker];
}

/** Who faces the next ball. */
export function nextOnStrike(ball: Delivery): string {
  // A wide or no-ball includes 1 penalty run that nobody ran.
  const runsRan = ball.runs + ball.extras - (ball.isLegal ? 0 : 1);
  const crossed = runsRan % 2 === 1;
  const overEnded = ball.isLegal && ball.ball === 6;
  // An odd number of runs swaps the batters, and so does the end of an over. Both cancel out.
  return crossed === overEnded ? ball.batter : ball.nonStriker;
}

export interface Marker {
  /** What a scorer would write in the book. */
  text: string;
  tone: 'wicket' | 'six' | 'four' | 'plain';
  /** The same in words, for screen readers. */
  label: string;
}

const EXTRA_SHORT = { wide: 'wd', 'no-ball': 'nb', bye: 'b', 'leg-bye': 'lb' };

export function markerFor(ball: Delivery): Marker {
  const label = describeRuns(ball);
  if (ball.isWicket) return { text: 'W', tone: 'wicket', label: 'wicket' };
  const tone = ball.runs === 6 ? 'six' : ball.runs === 4 ? 'four' : 'plain';
  if (ball.extraType) {
    const total = ball.runs + ball.extras;
    const text = `${total === 1 ? '' : total}${EXTRA_SHORT[ball.extraType]}`;
    return { text, tone, label };
  }
  return { text: ball.runs === 0 ? '•' : String(ball.runs), tone, label };
}

function describeRuns(ball: Delivery): string {
  if (ball.extraType === 'no-ball') {
    return ball.runs ? `no-ball, and ${count(ball.runs, 'run')} off the bat` : 'no-ball';
  }
  if (ball.extraType) return ball.extras === 1 ? ball.extraType : `${ball.extras} ${ball.extraType}s`;
  if (ball.runs === 0) return 'no run';
  if (ball.runs === 4) return 'four';
  if (ball.runs === 6) return 'six';
  return count(ball.runs, 'run');
}

/** What the innings needs next: the run rate, the chase, or the result. */
export function situation(ball: Delivery): string {
  const { runs, wickets, overs, runRate } = ball.score;
  if (ball.target === null) {
    if (endsInnings(ball)) return `${ball.bowlingTeam} need ${runs + 1} to win`;
    return `Run rate ${runRate.toFixed(2)}`;
  }
  const needed = ball.target - runs;
  if (needed <= 0) {
    return `${ball.battingTeam} won by ${count(WICKETS_IN_INNINGS - wickets, 'wicket')}`;
  }
  if (endsInnings(ball)) {
    return needed === 1 ? 'Match tied' : `${ball.bowlingTeam} won by ${count(needed - 1, 'run')}`;
  }
  const [fullOvers, extraBalls] = overs.split('.').map(Number);
  const ballsLeft = BALLS_IN_INNINGS - fullOvers * 6 - extraBalls;
  return `Need ${needed} off ${count(ballsLeft, 'ball')}`;
}

/** A big moment on this ball, in a word or two, or null for an ordinary ball. */
export function momentOf(ball: Delivery): string | null {
  if (endsInnings(ball)) return situation(ball);
  if (ball.isWicket) return 'Wicket';
  if (ball.runs === 6) return 'Six';
  return ball.runs === 4 ? 'Four' : null;
}

export type Scene = 'six' | 'four' | 'hit' | 'caught' | 'broken' | 'past' | 'stopped';

/** Which little animation fits the ball. */
export function sceneOf(ball: Delivery): Scene {
  if (ball.wicket?.kind === 'caught') return 'caught';
  if (ball.wicket?.kind === 'lbw') return 'stopped';
  // Every other way to get out breaks the stumps.
  if (ball.wicket) return 'broken';
  if (ball.runs === 6) return 'six';
  if (ball.runs === 4) return 'four';
  if (ball.runs > 0) return 'hit';
  // A wide, a bye or a leg-bye goes past the bat.
  return ball.extras > 0 && ball.extraType !== 'no-ball' ? 'past' : 'stopped';
}

/** The score as a person would say it, for screen readers. */
export function scoreSentence(ball: Delivery): string {
  const { runs, wickets, overs } = ball.score;
  return `${ball.battingTeam} ${runs} for ${wickets} after ${overs} overs. ${situation(ball)}.`;
}

export function missedSummary(balls: Delivery[]): string {
  const wickets = balls.filter((ball) => ball.isWicket).length;
  return `You missed ${count(balls.length, 'ball')}: ${count(totalRuns(balls), 'run')}, ${count(wickets, 'wicket')}`;
}
