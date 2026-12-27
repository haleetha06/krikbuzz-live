import { useEffect, useState } from 'react';
import type { BallMessage } from '../../../shared/messages.ts';
import { ErrorBoundary } from '../ErrorBoundary.tsx';
import { Confetti } from '../team/Confetti.tsx';
import type { Reaction } from '../team/mood.ts';
import { BallMarker } from './BallMarker.tsx';
import { BallScene } from './BallScene.tsx';
import { BoundaryBoard } from './BoundaryBoard.tsx';
import {
  battersInOrder,
  battingFigures,
  bowlingFigures,
  inningsOf,
  momentOf,
  nextOnStrike,
  scoreSentence,
  situation,
} from './scorecard.ts';
import { Stadium } from './Stadium.tsx';

interface Props {
  /** Null while loading. The board is then empty, at the same size. */
  ball: BallMessage | null;
  /** Null until the earlier balls have loaded. */
  balls: BallMessage[] | null;
  isLost: boolean;
  /** True when this is the scorecard saved on the phone, not the live one. */
  isSaved: boolean;
  /** How a fan of one team feels about the newest ball. */
  reaction: Reaction | null;
}

/** The scoreboard. It stays on screen on every tab. */
export function Board({ ball, balls, isLost, isSaved, reaction }: Props) {
  const innings = ball && balls ? inningsOf(balls, ball) : null;
  const moment = ball?.isWicket ? 'wicket' : ball && momentOf(ball) ? 'big' : undefined;

  return (
    <section className="board" aria-label="Scoreboard" data-moment={moment} data-mood={reaction?.mood}>
      <Stadium />
      {(reaction?.mood === 'joy' || reaction?.mood === 'win') && <Confetti key={ball?.seq} />}
      {ball && <p className="sr-only">{scoreSentence(ball)}</p>}

      <div className="score" aria-hidden="true">
        {/* The score stays even if one of the drawings around it breaks. */}
        <ErrorBoundary fallback={null}>{ball && <BallScene ball={ball} />}</ErrorBoundary>
        <p className="team">{ball?.battingTeam ?? 'Loading the match…'}</p>
        {/* A new key plays the pop again, even for two boundaries in a row. */}
        <p key={moment ? ball?.seq : 'still'} className="total">
          {ball ? ball.score.runs : '–'}
          <span>/{ball ? ball.score.wickets : '–'}</span>
        </p>
        <p className="overs">
          {ball && (
            <>
              <b>{ball.score.overs}</b> overs, {ball.innings === 1 ? '1st' : '2nd'} innings
              <br />v {ball.bowlingTeam}
            </>
          )}
        </p>
      </div>

      <div className="players">
        <ul aria-label="Batters">
          {ball &&
            battersInOrder(innings ?? [], ball).map((name) => (
              <Batter key={name} name={name} ball={ball} innings={innings} />
            ))}
        </ul>
        {ball && <Bowler name={ball.bowler} innings={innings} />}
      </div>

      <div className="latest">
        <ol aria-label="Last six balls, oldest first">
          {innings?.slice(-6).map((item) => (
            <li key={item.seq}>
              <BallMarker ball={item} />
            </li>
          ))}
        </ol>
        {ball && isSaved ? (
          <OfflineNotice ball={ball} />
        ) : isLost ? (
          <LostNotice key={ball?.seq} />
        ) : (
          <p>{ball && situation(ball)}</p>
        )}
      </div>

      <ErrorBoundary fallback={null}>
        <BoundaryBoard ball={ball} innings={innings ?? []} reaction={reaction} />
      </ErrorBoundary>
    </section>
  );
}

interface BatterProps {
  name: string;
  ball: BallMessage;
  innings: BallMessage[] | null;
}

function Batter({ name, ball, innings }: BatterProps) {
  const figures = innings && battingFigures(innings, name);
  const isOut = ball.wicket?.player === name;
  const isNext = !isOut && nextOnStrike(ball) === name;
  return (
    <li>
      <span className="name">
        {name}
        {/* The star is how scoreboards mark the batter who faces the next ball. */}
        {isNext && <span aria-hidden="true"> *</span>}
        {isNext && <span className="sr-only">, on strike,</span>}
        {isOut && <b> out</b>}
      </span>
      {figures && (
        <span>
          <b>{figures.runs}</b> <small>({figures.balls})</small>
          <span className="sr-only"> balls</span>
        </span>
      )}
    </li>
  );
}

function Bowler({ name, innings }: { name: string; innings: BallMessage[] | null }) {
  const figures = innings && bowlingFigures(innings, name);
  return (
    <p className="bowler">
      <span className="sr-only">Bowler: </span>
      <span className="name">{name}</span>
      {figures && (
        <span>
          <b>{figures.wickets}/{figures.runs}</b> <small>({figures.overs})</small>
          <span className="sr-only"> overs</span>
        </span>
      )}
    </p>
  );
}

/** Says how old a saved score is, by the time of its last ball. */
function OfflineNotice({ ball }: { ball: BallMessage }) {
  const time = new Date(ball.ts).toLocaleString(undefined, {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  });
  return (
    <p className="lost" role="status">
      <span className="offline">Offline</span> Score at {time}
    </p>
  );
}

/** Takes the place of the run rate, so the fan knows the score may be old. */
export function LostNotice() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const since = Date.now();
    const timer = setInterval(() => setSeconds(Math.round((Date.now() - since) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className="lost">
      <span role="status">Reconnecting…</span>
      {seconds > 0 && <span aria-hidden="true"> {seconds} s</span>}
    </p>
  );
}
