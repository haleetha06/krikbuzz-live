import { useEffect, useRef, useState } from 'react';
import type { BallMessage } from '../../../shared/messages.ts';
import { endsOver } from '../../../shared/predictions.ts';
import { markerFor, momentOf, scoreSentence } from './scorecard.ts';

/**
 * Returns text for screen readers to read out after a boundary, a wicket or an over. Everyone
 * else sees these on the lit board. Reading out every ball would never let them finish.
 */
export function useAlerts(lastBall: BallMessage | null): string {
  const [spoken, setSpoken] = useState('');
  const previousSeq = useRef<number | null>(null);

  useEffect(() => {
    if (!lastBall) return;
    // After a replay or on opening the page, the last ball is old news.
    const isNew = previousSeq.current === lastBall.seq - 1;
    previousSeq.current = lastBall.seq;
    if (!isNew) return;

    if (endsOver(lastBall) || momentOf(lastBall)) {
      const { wicket } = lastBall;
      const what = wicket ? `Wicket! ${wicket.player} is out` : markerFor(lastBall).label;
      setSpoken(`${what}. ${scoreSentence(lastBall)}`);
    }
  }, [lastBall]);

  return spoken;
}
