// What the app says to a fan about their own team. Pure functions of the stored balls: every
// name and number comes from them, and no AI is involved.
import type { BallMessage, Delivery } from '../../../shared/messages.ts';
import { endsInnings } from '../../../shared/predictions.ts';
import {
  battingFigures,
  bowlingFigures,
  count,
  momentOf,
  situation,
  totalRuns,
} from '../match/scorecard.ts';
import { cheeringFor, type TeamChoice, type TeamName } from './choice.ts';

/**
 * joy: a six or a wicket for the fan's team. cheer: something smaller. comfort: a bad moment.
 * The style sheet decides what each one looks like.
 */
export type Mood = 'joy' | 'cheer' | 'comfort' | 'win' | 'loss' | 'tie';

export interface Reaction {
  mood: Mood;
  /** What happened, in a word or two. */
  title: string;
  /** What a friend on the sofa would say. */
  text: string;
}

/** The newest ball as a fan of `team` feels it, or null for an ordinary ball. */
export function reactionTo(ball: BallMessage, team: TeamName): Reaction | null {
  const isBatting = ball.battingTeam === team;
  if (endsInnings(ball)) {
    if (ball.target !== null) return { mood: outcomeOf(ball, team), title: situation(ball), text: '' };
    const { runs } = ball.score;
    return isBatting
      ? { mood: 'cheer', title: `${count(runs, 'run')} made`, text: 'Now let’s defend them.' }
      : { mood: 'cheer', title: `${runs + 1} to win`, text: 'Let’s go and chase it.' };
  }

  const title = momentOf(ball);
  if (!title) return null;
  // The seq picks the words, so every fan sees the same ones and they still change.
  const pick = (lines: string[]) => lines[ball.seq % lines.length];

  if (ball.wicket) {
    if (!isBatting) {
      const { player } = ball.wicket;
      return { mood: 'joy', title, text: pick([`${player} is gone!`, `Bye bye, ${player}!`]) };
    }
    const left = count(10 - ball.score.wickets, 'wicket');
    const text = pick([
      `Deep breath. ${left} still in hand.`,
      `It happens. We have ${left} left.`,
      `Chin up. ${left} to go.`,
    ]);
    return { mood: 'comfort', title, text };
  }
  if (!isBatting) {
    return { mood: 'comfort', title, text: pick(['Shake it off. Next ball.', 'We’ll get them back.']) };
  }
  return ball.runs === 6
    ? { mood: 'joy', title, text: pick([`What a hit, ${ball.batter}!`, `Take a bow, ${ball.batter}!`]) }
    : { mood: 'cheer', title, text: pick([`Lovely, ${ball.batter}!`, 'Keep them coming!']) };
}

/** How a match ended for one of its teams. `ball` is its last ball. */
function outcomeOf(ball: Delivery, team: TeamName): 'win' | 'loss' | 'tie' {
  const needed = ball.target! - ball.score.runs;
  if (needed === 1) return 'tie';
  const winner = needed <= 0 ? ball.battingTeam : ball.bowlingTeam;
  return winner === team ? 'win' : 'loss';
}

/** A result stays this many overs into the next match, for a fan who was on another tab. */
const RESULT_OVERS = 3;
/** A win stays longer, so there is time to share it. */
const WIN_OVERS = 10;

/** The last ball of the match that has just ended, or null when that is a while ago. */
export function justEnded(balls: BallMessage[], overs = RESULT_OVERS): BallMessage | null {
  const newest = balls.at(-1);
  if (!newest) return null;
  const isEarly = newest.innings === 1 && newest.over <= overs;
  const last = isEarly ? balls.findLast(({ run }) => run < newest.run) : newest;
  return last && last.target !== null && endsInnings(last) ? last : null;
}

/** The result to show to a fan with this choice of team, or null when there is none. */
export function resultToShow(balls: BallMessage[], choice: TeamChoice) {
  const last = justEnded(balls, WIN_OVERS);
  const team = cheeringFor(choice, last);
  if (!last || !team) return null;
  const isWin = outcomeOf(last, team) === 'win';
  return isWin || justEnded(balls) ? { last, team, isWin } : null;
}

export interface MatchResult {
  outcome: 'win' | 'loss' | 'tie';
  /** Such as "Harbour Kites won by 6 runs". */
  summary: string;
  /** The team's best batter and bowler. Null if we don't have every ball, or nobody stood out. */
  topScorer: { name: string; runs: number; balls: number } | null;
  bestBowler: { name: string; wickets: number; runs: number } | null;
}

/** The end of a match, for a fan of one of its teams. `last` is its last ball. */
export function resultFor(balls: BallMessage[], last: BallMessage, team: TeamName): MatchResult {
  const match = balls.filter(({ run }) => run === last.run);
  const batted = wholeInnings(match.filter((ball) => ball.battingTeam === team));
  const bowled = wholeInnings(match.filter((ball) => ball.bowlingTeam === team));

  const batters = namesIn(batted.map(({ batter }) => batter))
    .map((name) => ({ name, ...battingFigures(batted, name) }))
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const bowlers = namesIn(bowled.map(({ bowler }) => bowler))
    .map((name) => ({ name, ...bowlingFigures(bowled, name) }))
    .filter(({ wickets }) => wickets > 0)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
  return {
    outcome: outcomeOf(last, team),
    summary: situation(last),
    topScorer: batters[0] ?? null,
    bestBowler: bowlers[0] ?? null,
  };
}

/** Empty if a ball is missing, because "top scorer" would then be a guess. */
function wholeInnings(balls: BallMessage[]): BallMessage[] {
  return balls.length > 0 && totalRuns(balls) === balls.at(-1)!.score.runs ? balls : [];
}

function namesIn(names: string[]): string[] {
  return [...new Set(names)];
}
