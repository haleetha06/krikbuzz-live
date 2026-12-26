import type { BallMessage } from '../../../shared/messages.ts';
import { sceneOf } from './scorecard.ts';

/** The ball and the two fainter copies that follow it as a tail. */
const TAIL = [0, 1, 2];

/**
 * Acts out the newest ball behind the score: it is bowled from the left, and the batter plays it.
 * Only the drawing waits for the animation. The score and the feed are already up to date.
 */
export function BallScene({ ball }: { ball: BallMessage }) {
  // A new key starts again from the bowler, so a late ball never waits for the one before it.
  return (
    <svg key={ball.seq} className={`scene ${sceneOf(ball)}`} viewBox="0 0 340 130">
      <g className="stumps">
        <path d="M316 124 V90" />
        <path d="M322 124 V90" />
        <path d="M328 124 V90" />
        <path className="bail" d="M315 88 H321" />
        <path className="bail" d="M323 88 H329" />
      </g>

      <g className="batter">
        <circle cx="279" cy="71" r="5" />
        <path className="helmet" d="M280 70 H270" />
        <path className="back" d="M284 83 L290 97" />
        <path d="M290 99 L281 109 L282 121 M291 99 L300 109 L301 121 M283 83 L274 94" />
        {/* The style sheet swings this around the hands. */}
        <path className="bat" d="M274 94 L267 117" />
      </g>

      {/* The group carries the ball to the bat. The circles then carry it on from there. */}
      <g className="bowled-ball">
        {TAIL.map((place) => (
          <circle key={place} className={`white-ball tail-${place}`} cx="264" cy="110" r={4 - place} />
        ))}
      </g>
    </svg>
  );
}
