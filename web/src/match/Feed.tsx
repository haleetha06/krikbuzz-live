import { useState } from 'react';
import type { BallMessage } from '../../../shared/messages.ts';
import { endsInnings, endsOver } from '../../../shared/predictions.ts';
import { BallMarker } from './BallMarker.tsx';
import { count, missedSummary, situation, totalRuns } from './scorecard.ts';

const PAGE = 30;
/** Drawing more rows than this at once would make a cheap phone stutter. */
const MOST_AT_ONCE = 300;

interface Props {
  /** Null while loading. */
  balls: BallMessage[] | null;
  missed: BallMessage[];
  onDismissMissed(): void;
}

/** Every ball, newest first. */
export function Feed({ balls, missed, onDismissMissed }: Props) {
  const [limit, setLimit] = useState(PAGE);
  if (!balls) return <p role="status" className="quiet">Loading the last few overs…</p>;

  // Show every ball the fan missed, without having to ask for older ones.
  const shown = balls.slice(-Math.max(limit, Math.min(missed.length, MOST_AT_ONCE))).reverse();
  const wasMissed = ({ seq }: BallMessage) =>
    missed.length > 0 && seq >= missed[0].seq && seq <= missed[missed.length - 1].seq;
  return (
    <>
      {missed.length > 0 && (
        <div className="missed">
          <p role="status">{missedSummary(missed)}</p>
          <button type="button" onClick={onDismissMissed}>Got it</button>
        </div>
      )}
      <ol className="feed" aria-label="Ball by ball, newest first">
        {shown.map((ball) => (
          <Ball key={ball.seq} ball={ball} balls={balls} wasMissed={wasMissed(ball)} />
        ))}
      </ol>
      {balls.length > shown.length && (
        <button type="button" className="text-button" onClick={() => setLimit(shown.length + PAGE)}>
          Show older balls
        </button>
      )}
    </>
  );
}

interface BallProps {
  ball: BallMessage;
  balls: BallMessage[];
  wasMissed: boolean;
}

function Ball({ ball, balls, wasMissed }: BallProps) {
  return (
    <li className={wasMissed ? 'was-missed' : undefined}>
      {endsOver(ball) && <OverEnd ball={ball} balls={balls} />}
      <div className={ball.isWicket ? 'ball is-wicket' : 'ball'}>
        <span className="ball-number">
          <span className="sr-only">Ball </span>
          {ball.over - 1}.{ball.ball}
        </span>
        <BallMarker ball={ball} />
        <p>{ball.commentary.text}</p>
      </div>
    </li>
  );
}

/** Sits above the last ball of an over, because the newest is on top. */
function OverEnd({ ball, balls }: { ball: BallMessage; balls: BallMessage[] }) {
  const over = balls.filter(
    (other) =>
      other.run === ball.run && other.innings === ball.innings && other.over === ball.over,
  );
  return (
    <p className="over-end">
      <strong>{endsInnings(ball) ? situation(ball) : `Over ${ball.over}`}</strong>
      <span>{count(totalRuns(over), 'run')}</span>
      <span>
        {ball.battingTeam} {ball.score.runs}/{ball.score.wickets}
      </span>
    </p>
  );
}
