import { useState, type FormEvent } from 'react';
import type { Room, RoomResponse } from '../../../shared/api.ts';
import { useSession } from '../account/session.tsx';
import { errorText } from '../api.ts';
import { TeamFlag } from '../team/TeamFlag.tsx';
import { TeamButtons } from '../team/TeamPicker.tsx';
import { useTeam } from '../team/TeamProvider.tsx';
import { LoadProblem } from './LoadProblem.tsx';

interface Props {
  /** The rooms the fan is already in. Null until they have loaded. */
  rooms: Room[] | null;
  failed: boolean;
  onRetry(): void;
  onEnter(room: Room): void;
}

/** Join a room with its code, make one, or join the fans of the same team. */
export function FindRoom({ rooms, failed, onRetry, onEnter }: Props) {
  const { user, askToLogIn, callAsFan } = useSession();
  const { team } = useTeam().choice;
  const [isSending, setIsSending] = useState(false);
  /** What went wrong, and under which form to say so. */
  const [problem, setProblem] = useState<{ place: string; text: string } | null>(null);
  const problemOf = (place: string) => (problem?.place === place ? problem.text : '');

  if (!user) {
    return (
      <div className="empty find-room">
        <p>Chat with only your friends, or with fans of your team.</p>
        <button type="button" className="main-button" onClick={askToLogIn}>Log in</button>
      </div>
    );
  }
  if (failed && !rooms) return <LoadProblem what="your rooms" onRetry={onRetry} />;
  // Without the list, a room could be joined and then vanish when the list arrives.
  if (!rooms) return <p role="status" className="quiet">Loading your rooms…</p>;

  async function enter(place: string, path: string, body: object) {
    if (isSending) return;
    setIsSending(true);
    setProblem(null);
    try {
      onEnter((await callAsFan<RoomResponse>(path, body)).room);
    } catch (error) {
      setProblem({ place, text: errorText(error) });
      setIsSending(false);
    }
  }

  function submit(place: string, path: string) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void enter(place, path, Object.fromEntries(new FormData(event.currentTarget)));
    };
  }

  const teamRoom = rooms.find((room) => room.team !== null && room.team === team);
  return (
    <div className="find-room" tabIndex={0} role="region" aria-label="Find a room">
      <form className="composer" onSubmit={submit('code', '/api/rooms/join')}>
        <label htmlFor="room-code">Join your friends</label>
        <input
          id="room-code"
          name="code"
          required
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="Room code"
          aria-describedby="room-code-problem"
        />
        <button type="submit" className="main-button" disabled={isSending}>Join</button>
        <p id="room-code-problem" role="alert" className="problem">{problemOf('code')}</p>
      </form>

      <form className="composer" onSubmit={submit('name', '/api/rooms')}>
        <label htmlFor="room-name">Make a room and get a code</label>
        <input
          id="room-name"
          name="name"
          required
          maxLength={30}
          autoComplete="off"
          placeholder="Name of the room"
          aria-describedby="room-name-problem"
        />
        <button type="submit" className="main-button" disabled={isSending}>Make</button>
        <p id="room-name-problem" role="alert" className="problem">{problemOf('name')}</p>
      </form>

      <section className="composer" aria-labelledby="team-room">
        <p id="team-room">{team ? 'Fans of your team' : 'Pick your team to meet its fans'}</p>
        {team ? (
          <button
            type="button"
            className="team-room"
            data-team={team}
            disabled={isSending}
            onClick={() => (teamRoom ? onEnter(teamRoom) : enter('team', '/api/rooms/join', { team }))}
          >
            <TeamFlag />
            {teamRoom ? `Open ${teamRoom.name}` : `Join ${team} fans`}
          </button>
        ) : (
          <TeamButtons />
        )}
        <p role="alert" className="problem">{problemOf('team')}</p>
      </section>
    </div>
  );
}
