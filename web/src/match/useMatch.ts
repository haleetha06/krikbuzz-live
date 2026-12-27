import { useCallback, useEffect, useRef, useState } from 'react';
import type { BallsResponse, Match, MatchesResponse } from '../../../shared/api.ts';
import type { BallMessage, ClientMessage } from '../../../shared/messages.ts';
import { callApi } from '../api.ts';
import { MatchConnection, type OtherMessage } from './connection.ts';
import { readScorecard, saveScorecard } from './savedScorecard.ts';

/** Enough for the whole current match, which is at most about 280 balls. */
const BALLS_TO_LOAD = 300;
/** Enough for an hour away, which is as long as we catch up for. */
const BALLS_TO_KEEP = 1_500;
/** A hidden tab lets go of its connection after this long, to save battery and data. */
const HIDDEN_MS = 2 * 60_000;
/** After longer than this, a fan wants the match on now, not thousands of old balls. */
const TOO_LONG_MS = 60 * 60_000;
/** How often to look for the live match while showing a saved scorecard. */
const OFFLINE_RETRY_MS = 5_000;

export interface MatchState {
  match: Match | null;
  /** Oldest first. Null until the earlier balls have loaded. */
  balls: BallMessage[] | null;
  /** The newest ball. It is known before the earlier ones, so the score can show first. */
  lastBall: BallMessage | null;
  failed: boolean;
  /** True while showing the scorecard saved on this phone, because the match did not load. */
  isSaved: boolean;
  isLive: boolean;
  /** How many times we have gone live. Chat and the leaderboard load again when it changes. */
  liveCount: number;
  /** The balls that came in while the fan was away. */
  missed: BallMessage[];
}

const EMPTY: MatchState = {
  match: null, balls: null, lastBall: null, failed: false, isSaved: false, isLive: false,
  liveCount: 0, missed: [],
};

/** Loads a match, keeps it live, and passes on messages that are not balls. */
export function useMatch(matchId: string) {
  const [state, setState] = useState(EMPTY);
  const [attempt, setAttempt] = useState(1);
  const listeners = useRef(new Set<(message: OtherMessage) => void>());
  const current = useRef<MatchConnection | null>(null);

  // Runs when the page opens, and again after "Try again".
  useEffect(() => {
    let connection: MatchConnection | null = null;
    let stopped = false;
    let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
    let offlineTimer: ReturnType<typeof setTimeout> | undefined;
    let hiddenAt = Date.now();
    const update = (change: (old: MatchState) => Partial<MatchState>) => {
      if (!stopped) setState((old) => ({ ...old, ...change(old) }));
    };

    async function load() {
      const { matches } = await callApi<MatchesResponse>('/api/matches');
      const match = matches.find(({ id }) => id === matchId);
      if (!match) throw new Error(`There is no match called ${matchId}`);
      // Clears the saved balls, if there were any. They may be from another match.
      update(() => ({ match, lastBall: match.lastBall, balls: null, isSaved: false }));

      const since = Math.max(0, match.lastSeq - BALLS_TO_LOAD);
      const { balls } = await callApi<BallsResponse>(`/api/matches/${matchId}/balls?since=${since}`);
      if (stopped) return;
      const lastBall = balls.at(-1) ?? match.lastBall;
      update(() => ({ balls, lastBall }));

      connection = new MatchConnection(matchId, lastBall?.seq ?? 0, {
        onBalls: (newBalls) =>
          update((old) => ({
            balls: [...(old.balls ?? []), ...newBalls].slice(-BALLS_TO_KEEP),
            lastBall: newBalls.at(-1),
            // The very first connection is not a return, so nothing was missed.
            missed: !old.isLive && old.liveCount > 0 ? newBalls : old.missed,
          })),
        onOther: (message) => listeners.current.forEach((listener) => listener(message)),
        onLive: (isLive) =>
          update((old) => ({ isLive, liveCount: old.liveCount + (isLive ? 1 : 0) })),
      });
      current.current = connection;
      connection.start();
    }

    const loadAgain = () => setAttempt((old) => old + 1); // Runs this effect again, from the start.

    /** Shows the saved scorecard, if there is one, and keeps looking for the live match. */
    function showSaved() {
      const saved = readScorecard(matchId);
      if (!saved) return update(() => ({ failed: true }));
      update(() => ({ ...saved, lastBall: saved.balls.at(-1), isSaved: true }));
      // The random part stops thousands of fans from all asking at the same moment.
      if (!stopped) offlineTimer = setTimeout(loadAgain, OFFLINE_RETRY_MS * (1 + Math.random()));
    }

    function handleVisibility() {
      clearTimeout(hiddenTimer);
      if (document.hidden) {
        hiddenAt = Date.now();
        hiddenTimer = setTimeout(() => connection?.stop(), HIDDEN_MS);
      } else if (Date.now() - hiddenAt > TOO_LONG_MS) {
        setState(EMPTY);
        loadAgain();
      } else {
        connection?.start();
      }
    }
    // The phone knows when it has a network again, so there is no need to wait for the retry.
    const handleOnline = () => connection?.start();

    load().catch(showSaved);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      stopped = true;
      clearTimeout(hiddenTimer);
      clearTimeout(offlineTimer);
      connection?.stop();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [matchId, attempt]);

  // Saves the scorecard when the fan leaves: closes the page, reloads it or opens another app.
  // Not on every ball, so saving never competes with the live score.
  const { match, balls } = state;
  useEffect(() => {
    const save = () => {
      if (document.hidden && match && balls?.length) saveScorecard(match, balls);
    };
    save(); // For balls that arrive while the page is hidden.
    document.addEventListener('visibilitychange', save);
    return () => document.removeEventListener('visibilitychange', save);
  }, [match, balls]);

  const retry = useCallback(() => {
    setState((old) => ({ ...old, failed: false }));
    setAttempt((old) => old + 1);
  }, []);

  const dismissMissed = useCallback(() => setState((old) => ({ ...old, missed: [] })), []);

  /** Calls `listener` for every message that is not a ball. Returns how to stop. */
  const subscribe = useCallback((listener: (message: OtherMessage) => void) => {
    listeners.current.add(listener);
    return () => void listeners.current.delete(listener);
  }, []);

  /** Sends to the server on the same connection as the balls, if we are connected. */
  const send = useCallback((message: ClientMessage) => current.current?.send(message), []);

  return { ...state, retry, dismissMissed, subscribe, send };
}

export type LiveMatch = ReturnType<typeof useMatch>;
