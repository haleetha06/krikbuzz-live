import { useEffect, useRef, useState } from 'react';
import type { BallMessage } from '../../../shared/messages.ts';
import type { SoundPlayer } from '../sound/player.ts';
import type { Reaction } from '../team/mood.ts';
import './ad.css';
import { holdMessages } from './afterAd.ts';
import { DemoAd } from './DemoAd.tsx';
import { MiniScore } from './MiniScore.tsx';

const AD_SECONDS = 15;

interface Props {
  ball: BallMessage;
  /** Null until the earlier balls have loaded. */
  balls: BallMessage[] | null;
  isLost: boolean;
  reaction: Reaction | null;
  /** What a screen reader reads out after a big moment. */
  spoken: string;
  /** Null while the fan has the sound off. Then the ad is silent too. */
  player: SoundPlayer | null;
  onClose(): void;
}

/**
 * An ad with the live score under it. It only draws on top of the match, which goes on
 * receiving every ball behind it, so there is nothing to catch up on when the ad ends.
 */
export function AdBreak({ spoken, player, onClose, ...score }: Props) {
  const [secondsLeft, setSecondsLeft] = useState(AD_SECONDS);
  const dialog = useRef<HTMLDialogElement>(null);

  // The browser's own dialog keeps the keyboard inside it and closes on Escape.
  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => holdMessages(), []);
  // From here and not from MatchScreen, so the crowd comes back even if the ad breaks.
  useEffect(() => {
    if (!player) return;
    player.startAd();
    return () => player.endAd();
  }, [player]);
  useEffect(() => {
    if (secondsLeft === 0) return dialog.current?.close();
    const timer = setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  return (
    <dialog
      ref={dialog}
      className="ad-break"
      // The countdown is only for the eye. Read out, it would talk over the score.
      aria-label={`Demo ad, ends by itself in ${AD_SECONDS} seconds`}
      onClose={onClose}
    >
      <div className="ad-bar">
        <p>
          <b>Demo ad</b> <span aria-hidden="true">ends in {secondsLeft} s</span>
        </p>
        <button type="button" onClick={() => dialog.current?.close()}>Close ad</button>
      </div>
      <DemoAd />
      <MiniScore {...score} />
      {/* The page behind the dialog is silent, so the big moments are read out from here. */}
      <p className="sr-only" aria-live="polite">{spoken}</p>
    </dialog>
  );
}
