import type { BallMessage } from '../../../shared/messages.ts';
import { BallMarker } from '../match/BallMarker.tsx';
import { LostNotice } from '../match/Board.tsx';
import { BoundaryBoard } from '../match/BoundaryBoard.tsx';
import { inningsOf, momentOf, situation } from '../match/scorecard.ts';
import type { Reaction } from '../team/mood.ts';

interface Props {
  ball: BallMessage;
  balls: BallMessage[] | null;
  isLost: boolean;
  reaction: Reaction | null;
}

/** The live score in a small space. It changes with every ball, as the big scoreboard does. */
export function MiniScore({ ball, balls, isLost, reaction }: Props) {
  const innings = inningsOf(balls ?? [], ball);
  const moment = ball.isWicket ? 'wicket' : momentOf(ball) ? 'big' : undefined;
  return (
    <section className="mini-score" aria-label="Live score" data-moment={moment}>
      <BoundaryBoard ball={ball} innings={innings} reaction={reaction} />
      <div className="mini-line">
        <p>
          <span className="mini-team">{ball.battingTeam}</span>
          <span className="mini-total">
            {ball.score.runs}<span>/{ball.score.wickets}</span>
          </span>
        </p>
        <div>
          <p><b>{ball.score.overs}</b> overs</p>
          {isLost ? <LostNotice key={ball.seq} /> : <p>{situation(ball)}</p>}
        </div>
      </div>
      <ol aria-label="Last six balls, oldest first">
        {innings.slice(-6).map((item) => (
          <li key={item.seq}><BallMarker ball={item} /></li>
        ))}
      </ol>
      <p className="mini-commentary">{ball.commentary.text}</p>
    </section>
  );
}
