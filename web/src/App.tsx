import { useEffect, useState } from 'react';
import type { Match, MatchesResponse } from '../../shared/api.ts';

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; matches: Match[] };

async function fetchMatches(): Promise<Match[]> {
  const response = await fetch('/api/matches');
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  const body = (await response.json()) as MatchesResponse;
  return body.matches;
}

export function App() {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(1);

  // Runs when the page opens, and again each time "Try again" raises the attempt number.
  useEffect(() => {
    let cancelled = false;
    fetchMatches().then(
      (matches) => !cancelled && setState({ status: 'ready', matches }),
      () => !cancelled && setState({ status: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt(attempt + 1);
  }

  return (
    <main>
      <h1>Krikbuzz Live</h1>
      <h2>Matches</h2>

      {state.status === 'loading' && <p role="status">Loading matches…</p>}

      {state.status === 'error' && (
        <div role="alert">
          <p>We couldn’t load the matches.</p>
          <button type="button" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {state.status === 'ready' && state.matches.length === 0 && <p>No matches right now.</p>}

      {state.status === 'ready' && state.matches.length > 0 && (
        <ul>
          {state.matches.map((match) => (
            <li key={match.id}>
              <strong>{match.name}</strong>
              <span>{match.label}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
