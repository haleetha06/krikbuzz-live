import type { BallMessage } from '../../../shared/messages.ts';
import { groupByOver, momentOf } from './scorecard.ts';

const OVERS = Array.from({ length: 20 }, (_, index) => index + 1);
/** An over with this many runs or more fills the full height. */
const TALLEST = 20;

interface Props {
  ball: BallMessage | null;
  innings: BallMessage[];
}

/**
 * The lit board around the boundary rope. It shows the runs in each over of the innings, and
 * for a boundary, a wicket or a result it shows that instead, until the next ball.
 */
export function BoundaryBoard({ ball, innings }: Props) {
  const moment = ball && momentOf(ball);
  if (moment) {
    return (
      <p key={ball.seq} className="boundary-board moment" aria-hidden="true">
        <span>{moment}</span>
      </p>
    );
  }

  const runs = new Map(groupByOver(innings).map((over) => [over.balls[0].over, over.runs]));
  return (
    <div className="boundary-board" aria-hidden="true">
      <span>Runs by over</span>
      <ol>
        {OVERS.map((over) => (
          <li
            key={over}
            className={over === ball?.over ? 'now' : undefined}
            style={{ height: `${(Math.min(runs.get(over) ?? 0, TALLEST) / TALLEST) * 100}%` }}
          />
        ))}
      </ol>
    </div>
  );
}
