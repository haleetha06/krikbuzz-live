import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { BallMessage } from '../../../shared/messages.ts';
import { endsOver } from '../../../shared/predictions.ts';
import { markerFor, scoreSentence } from './scorecard.ts';

/**
 * Shows a short message for a wicket. Returns text for screen readers to read out after a
 * boundary or an over. Reading out every ball would never let them finish.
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

    const { score, wicket } = lastBall;
    if (wicket) {
      toast(`Wicket! ${wicket.player} is out`, {
        description: `${lastBall.battingTeam} ${score.runs}/${score.wickets}`,
      });
    } else if (endsOver(lastBall) || markerFor(lastBall).tone === 'boundary') {
      setSpoken(`${markerFor(lastBall).label}. ${scoreSentence(lastBall)}`);
    }
  }, [lastBall]);

  return spoken;
}
