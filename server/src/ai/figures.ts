// Adds up the figures of one match from its stored balls. Pure functions, no AI and no database.
import type { Delivery } from '../../../shared/messages.ts';
import { isLegalDelivery } from '../engine/score.ts';

export interface Batting {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  wicket: Delivery['wicket'];
}

export interface Bowling {
  name: string;
  wickets: number;
  runs: number;
  legalBalls: number;
}

/** Everyone who has batted, in batting order, including a partner who has not faced a ball. */
export function battingFigures(balls: Delivery[]): Batting[] {
  const batters = new Map<string, Batting>();
  const get = (name: string) => {
    const found = batters.get(name) ?? { name, runs: 0, balls: 0, fours: 0, sixes: 0, wicket: null };
    batters.set(name, found);
    return found;
  };
  for (const ball of balls) {
    const batter = get(ball.batter);
    get(ball.nonStriker);
    batter.runs += ball.runs;
    if (ball.extraType !== 'wide') batter.balls += 1; // A wide is not a ball faced.
    if (ball.runs === 4) batter.fours += 1;
    if (ball.runs === 6) batter.sixes += 1;
    if (ball.wicket) get(ball.wicket.player).wicket = ball.wicket;
  }
  return [...batters.values()];
}

export function bowlingFigures(balls: Delivery[]): Bowling[] {
  const bowlers = new Map<string, Bowling>();
  for (const ball of balls) {
    const bowler = bowlers.get(ball.bowler) ?? { name: ball.bowler, wickets: 0, runs: 0, legalBalls: 0 };
    bowlers.set(ball.bowler, bowler);
    // Byes and leg-byes are not the bowler's fault, and a run out is not the bowler's wicket.
    bowler.runs += ball.runs + (isLegalDelivery(ball.extraType) ? 0 : ball.extras);
    if (ball.wicket && ball.wicket.kind !== 'run out') bowler.wickets += 1;
    if (ball.isLegal) bowler.legalBalls += 1;
  }
  return [...bowlers.values()];
}

/** Everything that has the highest value. More than one when there is a tie. */
export function highest<T>(items: T[], value: (item: T) => number): T[] {
  const best = Math.max(...items.map(value));
  return items.filter((item) => value(item) === best);
}

/** The balls of each over, in the order they were bowled. */
export function oversOf(balls: Delivery[]): Delivery[][] {
  return [...Map.groupBy(balls, (ball) => `${ball.innings}:${ball.over}`).values()];
}

export function runsIn(balls: Delivery[]): number {
  return balls.reduce((sum, ball) => sum + ball.runs + ball.extras, 0);
}
