import { Fragment, useState } from 'react';
import type { BallMessage } from '../../../shared/messages.ts';
import { endsInnings, endsOver } from '../../../shared/predictions.ts';
import { BallMarker } from './BallMarker.tsx';
import { count, groupByOver, missedSummary, situation, type Over } from './scorecard.ts';

/** How many overs to show at first, and to add each time. */
const PAGE = 5;
/** Drawing more than this at once would make a cheap phone stutter. */
const MOST_AT_ONCE = 50;

interface Props {
  /** Null while loading. */
  balls: BallMessage[] | null;
  missed: BallMessage[];
  onDismissMissed(): void;
  /** Null when there is no live score to show under an ad. */
  onPlayAd: (() => void) | null;
}

/** Every ball, newest first. */
export function Feed({ balls, missed, onDismissMissed, onPlayAd }: Props) {
  const [limit, setLimit] = useState(PAGE);
  if (!balls) return <p role="status" className="quiet">Loading the last few overs…</p>;

  // The first over we loaded may be cut in half, so leave it out unless it starts at ball 1.
  const overs = groupByOver(balls).filter((over, place) => place > 0 || over.balls[0].ball === 1);
  const firstMissed = missed[0]?.seq ?? Infinity;
  const lastMissed = missed.at(-1)?.seq ?? 0;
  // Show every over the fan missed, without having to ask for older ones.
  const missedOvers = overs.filter((over) => over.balls.at(-1)!.seq >= firstMissed).length;
  const shown = overs.slice(-Math.max(limit, Math.min(missedOvers, MOST_AT_ONCE))).reverse();
  return (
    <>
      {missed.length > 0 && (
        <div className="missed">
          <p role="status">{missedSummary(missed)}</p>
          <button type="button" onClick={onDismissMissed}>Got it</button>
        </div>
      )}
      <ol className="feed" aria-label="Ball by ball, newest first">
        {shown.map((over, place) => (
          <Fragment key={over.balls[0].seq}>
            <OverCard
              over={over}
              wasMissed={({ seq }) => seq >= firstMissed && seq <= lastMissed}
            />
            {place === 0 && onPlayAd && (
              <li className="card ad-offer">
                <p>An ad should never cost you a ball.</p>
                <button type="button" onClick={onPlayAd}>See a demo ad</button>
              </li>
            )}
          </Fragment>
        ))}
      </ol>
      {overs.length > shown.length && (
        <button type="button" className="text-button" onClick={() => setLimit(shown.length + PAGE)}>
          Show older overs
        </button>
      )}
    </>
  );
}

interface OverCardProps {
  over: Over;
  wasMissed: (ball: BallMessage) => boolean;
}

function OverCard({ over: { balls, runs }, wasMissed }: OverCardProps) {
  const newest = balls[balls.length - 1];
  return (
    <li className="card">
      <p className="over-title">
        <strong>{endsInnings(newest) ? situation(newest) : `Over ${newest.over}`}</strong>
        <span>
          {count(runs, 'run')}
          {!endsOver(newest) && ' so far'}
        </span>
        <span>
          {newest.score.runs}/{newest.score.wickets}
        </span>
      </p>
      <ol>
        {balls.toReversed().map((ball) => (
          <li key={ball.seq} className={wasMissed(ball) ? 'ball was-missed' : 'ball'}>
            <span className="ball-number">
              <span className="sr-only">Ball </span>
              {ball.over - 1}.{ball.ball}
            </span>
            <BallMarker ball={ball} />
            <p className={ball.isWicket ? 'is-wicket' : undefined}>{ball.commentary.text}</p>
          </li>
        ))}
      </ol>
      {newest.inningsSummary && (
        <div className="innings-summary">
          <p><strong>Innings summary</strong></p>
          <p>{newest.inningsSummary.text}</p>
          <ul>
            {newest.inningsSummary.highlights.map((highlight, place) => <li key={place}>{highlight}</li>)}
          </ul>
        </div>
      )}
    </li>
  );
}
