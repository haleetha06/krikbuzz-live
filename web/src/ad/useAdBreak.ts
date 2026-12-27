import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { BallMessage } from '../../../shared/messages.ts';
import { isInningsBreak } from './inningsBreak.ts';

/** Leaves the last ball of the innings on the big scoreboard for a moment before the ad. */
const AFTER_MS = 2_000;

/**
 * Says when to show the demo ad: once in a match, between the innings. `isFree` is false when an
 * ad would interrupt the fan, who then gets no ad in this break. Adding ?ad to the address shows
 * it straight away.
 */
export function useAdBreak(lastBall: BallMessage | null, isFree: boolean) {
  const [isOn, setIsOn] = useState(() => new URLSearchParams(location.search).has('ad'));
  const previous = useRef<BallMessage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const startIfFree = useEffectEvent(() => {
    const isBusy = document.hidden || document.querySelector('dialog[open]');
    if (isFree && !isBusy) setIsOn(true);
  });

  useEffect(() => {
    // The next ball does not stop the timer, because balls keep coming in the break.
    if (lastBall && isInningsBreak(previous.current, lastBall)) {
      timer.current = setTimeout(() => startIfFree(), AFTER_MS);
    }
    previous.current = lastBall;
  }, [lastBall]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function stop() {
    setIsOn(false);
    // Without this, a reload would play the ad again.
    const address = new URL(location.href);
    if (!address.searchParams.has('ad')) return;
    address.searchParams.delete('ad');
    history.replaceState(history.state, '', address);
  }

  return { isOn, start: () => setIsOn(true), stop };
}
