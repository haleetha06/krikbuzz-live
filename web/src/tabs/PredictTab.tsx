import type { Prediction } from '../../../shared/api.ts';
import type { BallMessage } from '../../../shared/messages.ts';
import { BUCKETS, endsOver, nextOver } from '../../../shared/predictions.ts';
import { useSession } from '../account/session.tsx';
import { count, totalRuns } from '../match/scorecard.ts';
import { streakOf } from '../match/streak.ts';
import { isSameOver, type Predictions } from '../match/usePredictions.ts';

interface Props extends Predictions {
  lastBall: BallMessage;
  balls: BallMessage[];
  /** The live feed has dropped, so the over shown may already have started. */
  isLost: boolean;
}

export default function PredictTab({ lastBall, balls, isLost, predictions, problem, pick }: Props) {
  const { user, askToLogIn } = useSession();
  const next = nextOver(lastBall);
  const target = next && { run: lastBall.run, ...next };
  const picked = target && predictions.find((item) => isSameOver(item, target));

  return (
    <div className="predict">
      {target ? (
        <>
          <h2>
            How many runs in over {target.over}
            {target.innings !== lastBall.innings && ` of the ${target.innings === 1 ? '1st' : '2nd'} innings`}?
          </h2>
          <p>{isLost ? 'Waiting for the live score, so this may already be closed.' : closingText(lastBall)}</p>
          <div className="buckets">
            {BUCKETS.map((bucket) => (
              <button
                key={bucket}
                type="button"
                aria-pressed={picked?.bucket === bucket}
                disabled={Boolean(picked) || isLost}
                onClick={() => (user ? pick(target, bucket) : askToLogIn())}
              >
                <b>{bucket.replace('-', '–')}</b> runs
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <h2>This match is over</h2>
          <p>The next one starts in a few seconds. You can predict from its second over.</p>
        </>
      )}

      {/* Always on the page, so a screen reader says the pick as soon as it is made. */}
      <p className="sr-only" role="status">
        {picked && `Locked in: ${picked.bucket.replace('-', ' to ')} runs for over ${picked.over}.`}
      </p>
      <p role="alert" className="problem">{problem}</p>
      {!user && (
        <p>
          <button type="button" className="main-button" onClick={askToLogIn}>
            Log in to predict
          </button>
        </p>
      )}
      <p className="quiet">
        10 points for the right answer, 3 for the one next to it. Extras count as runs.
      </p>

      {user && (
        <>
          <h3>Your picks</h3>
          {predictions.length > 0 && <Streak length={streakOf(predictions)} />}
          {predictions.length === 0 ? (
            <p className="quiet">Nothing yet. Your first pick will show here.</p>
          ) : (
            <ul className="picks">
              {predictions.map((item) => (
                <li key={`${item.run}-${item.innings}-${item.over}`}>
                  <span>
                    Over {item.over}, {item.innings === 1 ? '1st' : '2nd'} innings
                  </span>
                  <span>{item.bucket.replace('-', '–')}</span>
                  <span>{resultText(item, lastBall, balls)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function Streak({ length }: { length: number }) {
  if (length === 0) return <p className="quiet">Get one exactly right to start a streak.</p>;
  return (
    <p className="streak">
      <b>{length}</b> exactly right in a row
    </p>
  );
}

/** Predictions close on the first ball of the over, so count down to it. */
function closingText(ball: BallMessage): string {
  if (endsOver(ball)) return 'Quick, it closes on the next ball.';
  const left = ball.isLegal ? 6 - ball.ball : 7 - ball.ball;
  return `Open for ${count(left, 'more ball')}.`;
}

function resultText(item: Prediction, lastBall: BallMessage, balls: BallMessage[]): string {
  if (item.status === 'void') return 'Not bowled';
  if (item.status === 'scored') return `${count(item.overRuns ?? 0, 'run')}, +${item.points}`;
  if (!isSameOver(item, lastBall)) return 'Locked in';
  const soFar = totalRuns(balls.filter((ball) => isSameOver(item, ball)));
  return `${count(soFar, 'run')} so far`;
}
