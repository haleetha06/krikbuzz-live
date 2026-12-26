import type { BallMessage } from '../../../shared/messages.ts';
import { teamsOf } from './choice.ts';
import { TeamFlag } from './TeamFlag.tsx';
import { useTeam } from './TeamProvider.tsx';

/**
 * Asks a fan with no side in this match to pick one. A fan whose own team is not playing keeps
 * that team, and cheers for the other one until this match ends.
 */
export function TeamPrompt({ ball }: { ball: BallMessage }) {
  const { choice, setTeam, setGuest, skip } = useTeam();
  if (choice.skippedRun === ball.run) return null;
  return (
    <section className="team-prompt card" aria-label="Pick a side">
      <p>
        {choice.team
          ? `${choice.team} aren’t playing now. Pick a side?`
          : 'Who are you cheering for?'}
      </p>
      <button type="button" className="text-button" onClick={() => skip(ball.run)}>Not now</button>
      <div>
        {teamsOf(ball).map((name) => (
          <button
            key={name}
            type="button"
            data-team={name}
            onClick={() => (choice.team ? setGuest(name, ball.run) : setTeam(name))}
          >
            <TeamFlag />
            {name}
          </button>
        ))}
      </div>
    </section>
  );
}
