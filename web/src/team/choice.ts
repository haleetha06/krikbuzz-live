// Which team a fan cheers for. Pure functions, so they are easy to test.
import type { Delivery } from '../../../shared/messages.ts';

/** The invented teams of the simulator. A unit test checks that they are the same ones. */
export const TEAMS = ['Monsoon XI', 'Banyan Tigers', 'Desert Comets', 'Harbour Kites'] as const;
export type TeamName = (typeof TEAMS)[number];

export interface TeamChoice {
  /** The fan's own team. */
  team: TeamName | null;
  /** A team to cheer for in one match only, when the fan's own team is not playing. */
  guest: { team: TeamName; run: number } | null;
  /** The match in which the fan said "Not now", so we don't ask again until the next one. */
  skippedRun: number | null;
}

export const NO_CHOICE: TeamChoice = { team: null, guest: null, skippedRun: null };

type MatchBall = Pick<Delivery, 'battingTeam' | 'bowlingTeam'> & { run: number };

export function isTeam(name: unknown): name is TeamName {
  return TEAMS.includes(name as TeamName);
}

/** The two teams of a match, always in the same order, so they don't swap at the innings break. */
export function teamsOf(ball: MatchBall): TeamName[] {
  return TEAMS.filter((name) => name === ball.battingTeam || name === ball.bowlingTeam);
}

/** The team the fan wants to win this match, or null when they have no side in it. */
export function cheeringFor({ team, guest }: TeamChoice, ball: MatchBall | null): TeamName | null {
  if (!ball) return null;
  const side = team && teamsOf(ball).includes(team) ? team : guest?.run === ball.run && guest.team;
  return side || null;
}

/** Reads what was saved in the browser, and ignores anything that is damaged or no longer exists. */
export function parseChoice(saved: string | null): TeamChoice {
  try {
    const { team, guest, skippedRun } = JSON.parse(saved ?? '{}') as Partial<TeamChoice>;
    return {
      team: isTeam(team) ? team : null,
      guest: guest && isTeam(guest.team) ? { team: guest.team, run: Number(guest.run) } : null,
      skippedRun: typeof skippedRun === 'number' ? skippedRun : null,
    };
  } catch {
    return NO_CHOICE;
  }
}
