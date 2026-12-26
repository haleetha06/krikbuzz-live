import { useEffect, useState } from 'react';
import type { LeaderboardEntry, LeaderboardResponse } from '../../../shared/api.ts';
import { useSession } from '../account/session.tsx';
import type { LiveMatch } from '../match/useMatch.ts';
import { LoadProblem } from './LoadProblem.tsx';

const ROWS = 50;

interface Props {
  matchId: string;
  live: LiveMatch;
}

export default function LeadersTab({ matchId, live }: Props) {
  const { user, callAsFan } = useSession();
  const { subscribe, liveCount } = live;
  const [leaders, setLeaders] = useState<LeaderboardEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(1);

  useEffect(() => {
    let cancelled = false;
    // With a token, the answer includes this fan's own row even when they are not near the top.
    callAsFan<LeaderboardResponse>(`/api/matches/${matchId}/leaderboard`).then(
      ({ leaderboard }) => !cancelled && setLeaders(leaderboard),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [callAsFan, matchId, liveCount, attempt]);

  // A live update holds the best 50. A fan further down keeps their row until the next load.
  useEffect(
    () =>
      subscribe((message) => {
        if (message.type !== 'leaderboard') return;
        setLeaders((old) => {
          const mine = old?.find(({ userId }) => userId === user?.id);
          const isListed = message.leaderboard.some(({ userId }) => userId === mine?.userId);
          return mine && !isListed ? [...message.leaderboard, mine] : message.leaderboard;
        });
      }),
    [subscribe, user],
  );

  if (!leaders && failed) {
    return (
      <LoadProblem
        what="the leaderboard"
        onRetry={() => {
          setFailed(false);
          setAttempt(attempt + 1);
        }}
      />
    );
  }
  if (!leaders) return <p role="status" className="quiet">Loading the leaderboard…</p>;
  if (leaders.length === 0) {
    return (
      <div className="empty">
        <h2>No points yet</h2>
        <p>Predict the next over and be the first name on the board.</p>
      </div>
    );
  }

  const shown = leaders.filter((row, place) => place < ROWS || row.userId === user?.id);
  return (
    <table className="leaders">
      <caption>Points from every over predicted</caption>
      <thead>
        <tr>
          <th scope="col">Rank</th>
          <th scope="col">Fan</th>
          <th scope="col">Points</th>
        </tr>
      </thead>
      <tbody>
        {shown.map((row) => (
          <tr key={row.userId} className={row.userId === user?.id ? 'mine' : undefined}>
            <td>{row.rank}</td>
            <td>
              {row.name}
              {row.userId === user?.id && ' (you)'}
            </td>
            <td>{row.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
