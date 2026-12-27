import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { BallMessage } from '../../../shared/messages.ts';
import type { Reaction } from '../team/mood.ts';
import { isIPhone } from '../isIPhone.ts';
import { soundsFor } from './choose.ts';
import { rememberMuted } from './muted.ts';
import { SoundPlayer } from './player.ts';

const HINT_KEY = 'krikbuzz.sound-hint';

/** Silent mode on an iPhone also silences web pages, and nothing on the screen says so. */
function hintOnce() {
  try {
    if (!isIPhone() || localStorage.getItem(HINT_KEY)) return;
    localStorage.setItem(HINT_KEY, 'shown');
  } catch {
    return; // Storage is blocked, so the hint would come back on every visit.
  }
  toast('Can’t hear the crowd? Turn off silent mode.');
}

/**
 * The match sounds. They are off on every visit until the fan taps the button. A browser needs
 * that tap anyway, and nobody wants a crowd to roar in class.
 */
export function useSound(lastBall: BallMessage | null, reaction: Reaction | null) {
  const [player, setPlayer] = useState<SoundPlayer | null>(null);
  const previousSeq = useRef<number | null>(null);

  function toggle() {
    rememberMuted(player !== null);
    if (player) return setPlayer(null);
    const started = new SoundPlayer();
    setPlayer(started);
    void started.start().then((hasSound) => {
      if (hasSound) return hintOnce();
      setPlayer((current) => (current === started ? null : current));
      toast.error('The sound didn’t load. Try again.');
    });
  }

  useEffect(() => {
    if (!player) return;
    const handleVisibility = () => player.setHidden(document.hidden);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      player.stop();
    };
  }, [player]);

  useEffect(() => {
    if (!lastBall) return;
    // After a replay, or when only the fan's team changes, the last ball is old news.
    const isNew = previousSeq.current === lastBall.seq - 1;
    previousSeq.current = lastBall.seq;
    if (!isNew) return;
    try {
      player?.playBall(soundsFor(lastBall, reaction));
    } catch (error) {
      console.warn(error); // A ball without its sound is fine. A page without its score is not.
    }
  }, [lastBall, reaction, player]);

  return { isOn: player !== null, player, toggle };
}
