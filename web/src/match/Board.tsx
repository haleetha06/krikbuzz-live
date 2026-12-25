import { useEffect, useState } from 'react';
import type { BallMessage } from '../../../shared/messages.ts';
import { BallMarker } from './BallMarker.tsx';
import {
  battersInOrder,
  battingFigures,
  bowlingFigures,
  inningsOf,
  nextOnStrike,
  scoreSentence,
  situation,
} from './scorecard.ts';

interface Props {
  /** Null while loading. The board then hangs empty, at the same size. */
  ball: BallMessage | null;
  /** Null until the earlier balls have loaded. */
  balls: BallMessage[] | null;
  isLost: boolean;
}

/** The scoreboard. It stays on screen on every tab. */
export function Board({ ball, balls, isLost }: Props) {
  const innings = ball && balls ? inningsOf(balls, ball) : null;
  const isBoundary = ball?.runs === 4 || ball?.runs === 6;
  const [overs, ballsInOver] = ball?.score.overs.split('.') ?? ['', ''];

  return (
    <section className="board" aria-label="Scoreboard">
      {/* A new key starts the red flash again, even for two wickets in a row. */}
      {ball?.isWicket && <span key={ball.seq} className="wicket-flash" />}
      {ball && <p className="sr-only">{scoreSentence(ball)}</p>}

      <p className="teams">
        <strong>{ball?.battingTeam ?? 'Loading the match…'}</strong>
        {ball && (
          <span>
            v {ball.bowlingTeam}, {ball.innings === 1 ? '1st' : '2nd'} innings
          </span>
        )}
      </p>

      <div className="numbers" aria-hidden="true">
        <Plates
          key={isBoundary ? ball?.seq : 'still'}
          label="Total"
          value={ball?.score.runs}
          slots={3}
          flips={isBoundary}
        />
        <Plates label="Wickets" value={ball?.score.wickets} slots={2} />
        <div className="overs">
          <Plates label="Overs" value={overs} slots={2} />
          <span className="point">.</span>
          <Plates value={ballsInOver} slots={1} />
        </div>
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
        {isLost ? <LostNotice key={ball?.seq} /> : <p>{ball && situation(ball)}</p>}
      </div>
    </section>
  );
}

interface PlatesProps {
  label?: string;
  value: string | number | undefined;
  slots: number;
  flips?: boolean;
}

/** A number on hanging plates, one digit each. Unused hooks stay empty, so nothing ever moves. */
function Plates({ label, value, slots, flips = false }: PlatesProps) {
  const digits = String(value ?? '').padStart(slots, ' ').split('');
  return (
    <div className={flips ? 'plates flips' : 'plates'}>
      <div className="hooks">
        {digits.map((digit, place) => (
          <span key={place} className={digit === ' ' ? 'plate empty' : 'plate'}>{digit}</span>
        ))}
      </div>
      {label}
    </div>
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

/** Takes the place of the run rate, so the fan knows the score may be old. */
function LostNotice() {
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
