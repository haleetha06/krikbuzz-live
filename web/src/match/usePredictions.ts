import { useCallback, useEffect, useRef, useState } from 'react';
import type { Prediction, PredictionResponse, PredictionsResponse } from '../../../shared/api.ts';
import type { Bucket } from '../../../shared/predictions.ts';
import { useSession } from '../account/session.tsx';
import { afterAd } from '../ad/afterAd.ts';
import { errorText } from '../api.ts';
import { announcePick } from './announcePick.tsx';
import type { LiveMatch } from './useMatch.ts';

/** The over a pick is for. The run keeps the same over of two different matches apart. */
type OverId = Pick<Prediction, 'run' | 'innings' | 'over'>;

export function isSameOver(a: OverId, b: OverId): boolean {
  return a.run === b.run && a.innings === b.innings && a.over === b.over;
}

/** The fan's own picks. Lives above the tabs, so the result shows on whichever tab is open. */
export function usePredictions(matchId: string, live: LiveMatch, onPickAgain: (() => void) | null) {
  const { subscribe, liveCount, lastBall } = live;
  const { user, callAsFan } = useSession();
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [problem, setProblem] = useState('');
  const path = `/api/matches/${matchId}/predictions`;

  // What is on screen now, for the code below that runs when a message arrives.
  const latest = useRef({ predictions, lastBall, onPickAgain });
  useEffect(() => {
    latest.current = { predictions, lastBall, onPickAgain };
  });

  // Two loads can overlap, and both then find the same new result. Only the first may tell the fan.
  const announced = useRef<OverId[]>([]);

  const load = useCallback(async () => {
    const answer = await callAsFan<PredictionsResponse>(path);
    const shown = latest.current.predictions;
    for (const now of answer.predictions) {
      const before = shown.find((old) => isSameOver(old, now));
      if (before?.status !== 'pending' || now.status !== 'scored') continue;
      if (announced.current.some((over) => isSameOver(over, now))) continue;
      announced.current.push(now);
      afterAd(() => {
        const { lastBall: newestBall, onPickAgain } = latest.current;
        announcePick(now, { predictions: answer.predictions, newestBall, onPickAgain });
      });
    }
    setPredictions(answer.predictions);
  }, [callAsFan, path]);

  // "Please log in" is out of date once the fan has, and "No connection" once the feed is back.
  useEffect(() => setProblem(''), [user, liveCount]);

  // Loads after logging in and after every reconnect, and clears after logging out.
  useEffect(() => {
    if (user) load().catch((error: unknown) => setProblem(errorText(error)));
    else {
      setPredictions([]);
      announced.current = []; // The next fan to log in here may have picked the same over.
    }
  }, [user, load, liveCount]);

  // The server sends the leaderboard once an over is scored, so that is when points are ready.
  useEffect(
    () =>
      subscribe((message) => {
        const isWaiting = latest.current.predictions.some(({ status }) => status === 'pending');
        if (message.type === 'leaderboard' && isWaiting) load().catch(() => undefined);
      }),
    [subscribe, load],
  );

  /** Shows the pick at once, and takes it back if the server says no. */
  async function pick(over: OverId, bucket: Bucket) {
    const guess: Prediction = {
      matchId, ...over, bucket, status: 'pending', overRuns: null, points: null,
    };
    setProblem('');
    setPredictions((old) => [guess, ...old]);
    try {
      const { innings, over: number } = over;
      await callAsFan<PredictionResponse>(path, { innings, over: number, bucket });
    } catch (error) {
      setPredictions((old) => old.filter((item) => item !== guess));
      setProblem(errorText(error));
      // Perhaps the pick was already made on another phone. The server knows.
      load().catch(() => undefined);
    }
  }

  return { predictions, problem, pick };
}

export type Predictions = ReturnType<typeof usePredictions>;
