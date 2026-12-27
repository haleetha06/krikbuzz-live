import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthResponse, User } from '../../../shared/api.ts';
import { ApiError, callApi } from '../api.ts';
import { AuthDialog } from './AuthDialog.tsx';
import { confirmEmail, offerToConfirm } from './confirmEmail.ts';
import { confirmToken, resetToken } from './emailLink.ts';

const STORAGE_KEY = 'krikbuzz.session';

interface Session {
  user: User | null;
  /** Only for opening a chat room on the live connection. For the API, use callAsFan. */
  token: string | null;
  /** Opens the log-in window. */
  askToLogIn(): void;
  logOut(): void;
  /** Calls the API with the fan's token. If the token has expired, logs them out. */
  callAsFan<T>(path: string, body?: unknown, method?: 'DELETE'): Promise<T>;
}

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession only works inside SessionProvider');
  return session;
}

function readSaved(): AuthResponse | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as AuthResponse | null;
  } catch {
    return null; // Storage is blocked or damaged. The fan can still log in for this visit.
  }
}

function save(auth: AuthResponse | null): void {
  try {
    if (auth) localStorage.setItem(STORAGE_KEY, JSON.stringify(auth));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Same as above: without storage, the log-in lasts until the page closes.
  }
}

/** Remembers who is logged in. The server still checks the token and the role on every request. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState(readSaved);
  const [isAsking, setIsAsking] = useState(resetToken !== null);
  /** Only the first window is for the new password. Later ones are for logging in. */
  const [openedToReset, setOpenedToReset] = useState(resetToken !== null);
  /** True from when the server refuses the token until the next log-in. */
  const [hasExpired, setHasExpired] = useState(false);
  const token = auth?.token;

  const change = useCallback((next: AuthResponse | null) => {
    save(next);
    setAuth(next);
    setHasExpired(false);
  }, []);

  useEffect(() => {
    if (confirmToken) void confirmEmail(confirmToken);
  }, []);

  function finishLogIn(next: AuthResponse) {
    change(next);
    void offerToConfirm(next.token);
  }

  // Logging in or out in one tab does the same in the others. A null key means all was cleared.
  useEffect(() => {
    const follow = ({ key }: StorageEvent) => {
      if (key !== STORAGE_KEY && key !== null) return;
      const next = readSaved();
      setAuth(next);
      setHasExpired(false);
      // Nothing left to log in to. A window for a new password stays: its link works only once.
      if (next && !openedToReset) setIsAsking(false);
    };
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  }, [openedToReset]);

  const callAsFan = useCallback(
    async <T,>(path: string, body?: unknown, method?: 'DELETE'): Promise<T> => {
      try {
        return await callApi<T>(path, { body, method, token });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          change(null);
          setHasExpired(true);
          // Ask only when the fan has just tried to do something. A page that is still loading
          // must not cover the score with a log-in window.
          if (body !== undefined || method) setIsAsking(true);
        }
        throw error;
      }
    },
    [token, change],
  );

  const session = useMemo<Session>(
    () => ({
      user: auth?.user ?? null,
      token: auth?.token ?? null,
      askToLogIn: () => setIsAsking(true),
      logOut: () => change(null),
      callAsFan,
    }),
    [auth, change, callAsFan],
  );

  return (
    <SessionContext value={session}>
      {children}
      {isAsking && (
        <AuthDialog
          hasExpired={hasExpired}
          resetToken={openedToReset ? resetToken : null}
          onDone={finishLogIn}
          onClose={() => {
            setIsAsking(false);
            setOpenedToReset(false);
          }}
        />
      )}
    </SessionContext>
  );
}
