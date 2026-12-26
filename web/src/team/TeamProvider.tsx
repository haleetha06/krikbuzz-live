import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { parseChoice, type TeamChoice, type TeamName } from './choice.ts';

const STORAGE_KEY = 'krikbuzz.team';

interface Team {
  choice: TeamChoice;
  setTeam(team: TeamName | null): void;
  /** Cheers for this team until the match `run` ends. */
  setGuest(team: TeamName, run: number): void;
  /** Stops asking about teams until the match `run` ends. */
  skip(run: number): void;
}

const TeamContext = createContext<Team | null>(null);

export function useTeam(): Team {
  const team = useContext(TeamContext);
  if (!team) throw new Error('useTeam only works inside TeamProvider');
  return team;
}

function read(): TeamChoice {
  try {
    return parseChoice(localStorage.getItem(STORAGE_KEY));
  } catch {
    return parseChoice(null); // Storage is blocked. The choice still works for this visit.
  }
}

/** Remembers the fan's team in this browser, so a guest can have one without an account. */
export function TeamProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState(read);

  const change = useCallback((changes: Partial<TeamChoice>) => {
    setChoice((old) => {
      const next = { ...old, ...changes };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Same as above.
      }
      return next;
    });
  }, []);

  const team = useMemo<Team>(
    () => ({
      choice,
      setTeam: (name) => change({ team: name, guest: null, skippedRun: null }),
      setGuest: (name, run) => change({ guest: { team: name, run } }),
      skip: (run) => change({ skippedRun: run }),
    }),
    [choice, change],
  );
  return <TeamContext value={team}>{children}</TeamContext>;
}
