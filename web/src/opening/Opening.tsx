import { useEffect, useRef, useState } from 'react';
import { confirmToken, resetToken } from '../account/emailLink.ts';
import { useSession } from '../account/session.tsx';
import { CRACKS, JOINS, PIECES } from './cracks.ts';
import './opening.css';
import { Signature } from './signature.ts';

/** How long each step lasts, in ms. opening.css has the same times. */
const STEPS = {
  /** Nobody has to tap. After this it plays without its sound, so the match is never locked away. */
  waiting: { lasts: 4000, next: 'flight' },
  flight: { lasts: 800, next: 'cracked' },
  cracked: { lasts: 600, next: 'over' },
} as const;
type Step = keyof typeof STEPS | 'over';

const SEEN_KEY = 'krikbuzz.opening';

/** Once per visit. Never with less motion, from an email link, or on ?ad, which shows the ad at once. */
function shouldPlay(): boolean {
  if (resetToken || confirmToken || new URLSearchParams(location.search).has('ad')) return false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    return sessionStorage.getItem(SEEN_KEY) === null;
  } catch {
    return false; // Storage is blocked, so it would play again on every reload.
  }
}

/**
 * A full screen before the app. The fan taps, and far away a bat hits the ball, which flies at
 * them and cracks the screen. Then comes the log-in window, or the match for a fan who is logged
 * in. The match loads and goes live under it all, so the score is ready when it ends.
 */
export function Opening() {
  const { user, askToLogIn } = useSession();
  const [step, setStep] = useState<Step>(() => (shouldPlay() ? 'waiting' : 'over'));
  const signature = useRef<Signature | null>(null);

  useEffect(() => {
    if (step === 'waiting') signature.current = new Signature();
  }, []);

  function goTo(next: Step) {
    setStep(next);
    if (next !== 'over') return;
    try {
      sessionStorage.setItem(SEEN_KEY, 'seen');
    } catch {
      // It was readable a moment ago. At worst the opening plays again.
    }
    // Closing the window shows the match, which needs no log-in. Offline, nobody can log in. An ad
    // may have started meanwhile, and nothing may cover the score under it.
    const isBusy = document.querySelector('dialog[open]') !== null;
    if (!user && navigator.onLine && !isBusy) askToLogIn();
  }

  useEffect(() => {
    if (step === 'over') return;
    const { lasts, next } = STEPS[step];
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A page that opens in the background waits until the fan looks at it.
    const run = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => goTo(next), lasts);
    };
    run();
    document.addEventListener('visibilitychange', run);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, [step]);

  function handleTap() {
    if (step === 'waiting') {
      signature.current?.play();
      goTo('flight');
    } else {
      signature.current?.stop();
      goTo('over'); // A second tap skips the rest.
    }
  }

  if (step === 'over') return null;
  return (
    // The whole screen is the button, so a tap anywhere starts it.
    <button type="button" className={`opening ${step}`} autoFocus onClick={handleTap}>
      <svg viewBox="-200 -200 400 400" aria-hidden="true">
        <g className="far">
          <path className="pitch" d="M-26 34H26L330 900H-330Z" />
          <path className="crease" d="M-40 52H40" />
          <g className="opening-bat">
            <path className="handle" d="M0 0V-66" />
            <path className="blade" d="M-6 -60Q-17 -66 -17 -78V-176Q-17 -186 -7 -186H7Q17 -186 17 -176V-78Q17 -66 6 -60Z" />
          </g>
          <circle className="spark" r="26" />
        </g>
        <g className="opening-ball">
          <g className="spin">
            <circle r="16" />
            <path d="M-2.2 -15.8V15.8M2.2 -15.8V15.8" />
            <path className="stitches" d="M-5.4 -14.6V14.6M5.4 -14.6V14.6" />
          </g>
        </g>
        {step === 'cracked' && (
          <g className="glass">
            {PIECES.map((path) => <path key={path} className="piece" d={path} />)}
            {JOINS.map((path) => <path key={path} className="join" d={path} />)}
            {CRACKS.map((path) => <path key={path} d={path} pathLength="1" />)}
          </g>
        )}
      </svg>
      <span className="opening-name" aria-hidden="true">Krikbuzz Live</span>
      <span className="opening-start">{step === 'waiting' ? 'Tap to start' : 'Skip'}</span>
    </button>
  );
}
