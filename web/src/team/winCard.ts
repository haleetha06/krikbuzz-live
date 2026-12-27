// What a win card says. Pure functions of the stored balls, like mood.ts: no AI is involved.
import type { BallMessage } from '../../../shared/messages.ts';
import type { TeamName } from './choice.ts';
import type { MatchResult } from './mood.ts';

export interface WinCard {
  team: TeamName;
  /** Such as "won by 6 runs". It follows the name of the team. */
  margin: string;
  /** Whether the team won with the bat, by reaching the target, or with the ball. */
  wonWith: 'bat' | 'ball';
  /** Both teams in the order they batted. The score is "152/7", or "152" if we don't know the wickets. */
  scores: { team: string; score: string; overs: string }[];
  /** Such as "Neel Samudra 61 (38)" and "Ravi Teak 3/24". Empty if we don't have every ball. */
  heroes: string[];
}

/** The card for `team`, which won. `last` is the last ball of the match. */
export function winCardFor(balls: BallMessage[], last: BallMessage, team: TeamName, result: MatchResult): WinCard {
  const { topScorer, bestBowler } = result;
  const firstInnings = balls.findLast(({ run, innings }) => run === last.run && innings === 1);
  const heroes = [];
  if (topScorer) heroes.push(`${topScorer.name} ${topScorer.runs} (${topScorer.balls})`);
  if (bestBowler) heroes.push(`${bestBowler.name} ${bestBowler.wickets}/${bestBowler.runs}`);
  return {
    team,
    margin: result.summary.slice(team.length + 1),
    wonWith: last.battingTeam === team ? 'bat' : 'ball',
    scores: [
      {
        team: last.bowlingTeam,
        // The target is always known, and it is one more than the first innings made.
        score: firstInnings ? scoreOf(firstInnings) : String(last.target! - 1),
        overs: firstInnings?.score.overs ?? '',
      },
      { team: last.battingTeam, score: scoreOf(last), overs: last.score.overs },
    ],
    heroes,
  };
}

function scoreOf({ score }: BallMessage): string {
  return `${score.runs}/${score.wickets}`;
}

/** The whole card in words, for screen readers. */
export function describeCard({ team, margin, scores, heroes }: WinCard): string {
  const totals = scores.map(({ team: name, score }) => `${name} ${score}`);
  return `Win card: Hurray! ${team} ${margin}. ${[...totals, ...heroes].join(', ')}.`;
}

/** What goes with the picture in a chat or a post. */
export function shareText({ team, margin }: WinCard, link: string): string {
  return `Hurray! ${team} ${margin} on Krikbuzz Live, the simulated cricket league. ${link}`;
}

export function fileName({ team }: WinCard): string {
  return `${team.toLowerCase().replaceAll(' ', '-')}-won.jpg`;
}

/** The size of the picture. 4:5 is the tallest a photo can be in most feeds. */
export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

