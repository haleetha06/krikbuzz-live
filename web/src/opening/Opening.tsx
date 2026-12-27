import { useEffect, useRef, useState } from 'react';
import { confirmToken, resetToken } from '../account/emailLink.ts';
import { CRACKS, JOINS, PIECES } from './cracks.ts';
import './opening.css';
import { FLIGHT_SECONDS, Signature } from './signature.ts';

/** When the bat meets the ball, in ms. opening.css has the same times. */
const HIT_AT = 250;
const GLASS_AT = HIT_AT + FLIGHT_SECONDS * 1000;
/** From the cracked glass to nothing left of it. */
const CLEAR_MS = 750;

const SEEN_KEY = 'krikbuzz.opening';

/** Once per visit, and never for a fan who asked for less motion or came from an email link. */
function shouldPlay(): boolean {
  if (document.hidden || resetToken || confirmToken) return false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    return sessionStorage.getItem(SEEN_KEY) === null;
  } catch {
    return false; // Storage is blocked, so it would play again on every reload.
  }
}

/**
 * The app opens with a bat hitting the ball at the screen, which cracks. It is only a drawing on
 * top: the match loads and goes live under it, and the score stays in front of the dark part.
 * From the crack on, taps go through to the app.
 */
export function Opening() {
  const [step, setStep] = useState<'flight' | 'cracked' | 'over'>(() =>
    shouldPlay() ? 'flight' : 'over',
  );
  const signature = useRef<Signature | null>(null);

  useEffect(() => {
    if (step === 'over') return;
    try {
      sessionStorage.setItem(SEEN_KEY, 'seen');
    } catch {
      // It was readable a moment ago. At worst the opening plays again.
    }
    const sound = new Signature();
    signature.current = sound;
    return () => sound.close();
  }, [step === 'over']);

  useEffect(() => {
    if (step === 'over') return;
    if (step === 'cracked') {
      const timer = setTimeout(() => setStep('over'), CLEAR_MS);
      return () => clearTimeout(timer);
    }
    const hit = setTimeout(() => signature.current?.playAll(), HIT_AT);
    const glass = setTimeout(() => setStep('cracked'), GLASS_AT);
    window.addEventListener('keydown', skip);
    return () => {
      clearTimeout(hit);
      clearTimeout(glass);
      window.removeEventListener('keydown', skip);
    };
  }, [step]);

  function skip() {
    signature.current?.playGlass();
    setStep('cracked');
  }

  if (step === 'over') return null;
  return (
    <>
      <div className={`opening-dark ${step}`} aria-hidden="true" onClick={skip} />
      <svg className={`opening ${step}`} viewBox="-200 -200 400 400" aria-hidden="true">
        {step === 'cracked' && (
          <g className="glass">
            {CRACKS.map((path) => <path key={path} d={path} pathLength="1" />)}
            {JOINS.map((path) => <path key={path} className="join" d={path} />)}
            {PIECES.map((path) => <path key={path} className="piece" d={path} />)}
          </g>
        )}
        <g className="opening-bat">
          <path className="handle" d="M0 0V-66" />
          <path className="blade" d="M-6 -60Q-17 -66 -17 -78V-176Q-17 -186 -7 -186H7Q17 -186 17 -176V-78Q17 -66 6 -60Z" />
        </g>
        <circle className="spark" r="26" />
        <g className="opening-ball">
          <g className="spin">
            <circle r="16" />
            <path d="M-2.2 -15.8V15.8M2.2 -15.8V15.8" />
            <path className="stitches" d="M-5.4 -14.6V14.6M5.4 -14.6V14.6" />
          </g>
        </g>
      </svg>
    </>
  );
}
