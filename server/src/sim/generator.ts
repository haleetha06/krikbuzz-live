// Makes up a complete T20 match, ball by ball, from a seed.
import type { Delivery, ExtraType, WicketKind } from '../../../shared/messages.ts';
import {
  addDelivery,
  BALLS_PER_OVER,
  emptyInnings,
  isLegalDelivery,
  runsRan,
  toScore,
} from '../engine/score.ts';
import { pick, pickWeighted, seededRandom, shuffle, type Random } from './random.ts';
import { TEAMS, type Team } from './teams.ts';

const OVERS_PER_INNINGS = 20;
const WICKETS_PER_INNINGS = 10;
// Places in a team's player list, counting from 0.
const KEEPER = 5;
const FIRST_BOWLER = 6;
const BOWLERS = 5;

/** Roughly how often each thing happens in a T20. Only the proportions matter. */
const OUTCOMES = {
  dot: 330, one: 375, two: 70, three: 5, four: 110, six: 50,
  wicket: 50, wide: 35, noBall: 5, bye: 5, legBye: 15,
};
const WICKETS: Record<WicketKind, number> = {
  caught: 60, bowled: 20, lbw: 10, 'run out': 6, stumped: 4,
};

interface Outcome {
  runs: number;
  extras: number;
  extraType: ExtraType | null;
  wicketKind: WicketKind | null;
}

function nextOutcome(random: Random): Outcome {
  const dot: Outcome = { runs: 0, extras: 0, extraType: null, wicketKind: null };
  switch (pickWeighted(random, OUTCOMES)) {
    case 'dot': return dot;
    case 'one': return { ...dot, runs: 1 };
    case 'two': return { ...dot, runs: 2 };
    case 'three': return { ...dot, runs: 3 };
    case 'four': return { ...dot, runs: 4 };
    case 'six': return { ...dot, runs: 6 };
    case 'wicket': return { ...dot, wicketKind: pickWeighted(random, WICKETS) };
    case 'wide': return { ...dot, extras: 1, extraType: 'wide' };
    case 'noBall': return { ...dot, runs: pick(random, [0, 1, 4]), extras: 1, extraType: 'no-ball' };
    case 'bye': return { ...dot, extras: 1, extraType: 'bye' };
    case 'legBye': return { ...dot, extras: 1, extraType: 'leg-bye' };
  }
}

function pickFielder(random: Random, kind: WicketKind, bowling: Team, bowler: string): string | null {
  if (kind === 'stumped') return bowling.players[KEEPER];
  if (kind === 'caught' || kind === 'run out') {
    return pick(random, bowling.players.filter((player) => player !== bowler));
  }
  return null;
}

function playInnings(
  random: Random,
  innings: 1 | 2,
  batting: Team,
  bowling: Team,
  target: number | null,
): Delivery[] {
  const deliveries: Delivery[] = [];
  let totals = emptyInnings();
  let striker = batting.players[0];
  let nonStriker = batting.players[1];
  let nextBatter = 2;

  const isFinished = () =>
    totals.wickets === WICKETS_PER_INNINGS ||
    totals.legalBalls === OVERS_PER_INNINGS * BALLS_PER_OVER ||
    (target !== null && totals.runs >= target);

  while (!isFinished()) {
    const oversDone = Math.floor(totals.legalBalls / BALLS_PER_OVER);
    const ball = (totals.legalBalls % BALLS_PER_OVER) + 1;
    // Five bowlers take turns, so each bowls at most 4 overs and never two in a row.
    const bowler = bowling.players[FIRST_BOWLER + (oversDone % BOWLERS)];

    const { runs, extras, extraType, wicketKind } = nextOutcome(random);
    const facts = { runs, extras, extraType, isWicket: wicketKind !== null };
    const isLegal = isLegalDelivery(extraType);
    totals = addDelivery(totals, facts);

    deliveries.push({
      innings,
      battingTeam: batting.name,
      bowlingTeam: bowling.name,
      over: oversDone + 1,
      ball,
      batter: striker,
      nonStriker,
      bowler,
      ...facts,
      isLegal,
      wicket: wicketKind && {
        kind: wicketKind,
        player: striker,
        fielder: pickFielder(random, wicketKind, bowling, bowler),
      },
      score: toScore(totals),
      target,
    });

    if (facts.isWicket && nextBatter < batting.players.length) {
      striker = batting.players[nextBatter];
      nextBatter += 1;
    }

    // The batters swap ends after an odd number of runs, and the strike also changes
    // at the end of an over. When both happen, they cancel out.
    const battersCrossed = runsRan(facts) % 2 === 1;
    const overEnded = isLegal && ball === BALLS_PER_OVER;
    if (battersCrossed !== overEnded) [striker, nonStriker] = [nonStriker, striker];
  }
  return deliveries;
}

export function generateMatch(seed: number): Delivery[] {
  const random = seededRandom(seed);
  const [first, second] = shuffle(random, TEAMS);
  const firstInnings = playInnings(random, 1, first, second, null);
  const target = firstInnings[firstInnings.length - 1].score.runs + 1;
  return [...firstInnings, ...playInnings(random, 2, second, first, target)];
}
