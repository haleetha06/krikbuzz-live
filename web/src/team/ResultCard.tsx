import { useState } from 'react';
import type { BallMessage } from '../../../shared/messages.ts';
import { count } from '../match/scorecard.ts';
import type { TeamName } from './choice.ts';
import { Confetti } from './Confetti.tsx';
import { resultFor, type MatchResult } from './mood.ts';
import { winCardFor } from './winCard.ts';
import { WinShare } from './WinShare.tsx';

const WORDS = {
  win: { title: 'Hurray!', text: 'Our heroes:' },
  loss: { title: 'Not our day', text: 'But be proud of:' },
  tie: { title: 'So close!', text: 'Who stood out:' },
};

interface Props {
  balls: BallMessage[];
  /** The last ball of the match. */
  last: BallMessage;
  team: TeamName;
  onClose(): void;
}

/**
 * The end of the match, for a fan of one of its teams. It sits above the feed and pushes it
 * down instead of covering it, because the next match starts within seconds. It is small enough
 * for the newest ball to show below it on a small phone. A win also gets a picture to share.
 */
export function ResultCard({ balls, last, team, onClose }: Props) {
  const result = resultFor(balls, last, team);
  const { title, text } = WORDS[result.outcome];
  // Made once, so that the picture is not drawn again on every ball.
  const [card] = useState(() => result.outcome === 'win' && winCardFor(balls, last, team, result));
  return (
    <section className="result-card" data-team={team} data-outcome={result.outcome} aria-label="Match result">
      {result.outcome === 'win' && <Confetti />}
      <button type="button" aria-label="Close the result" onClick={onClose}>✕</button>
      <h2>{title}</h2>
      <p className="summary">{result.summary}</p>
      <BestPlayers {...result} text={text} />
      {card && <WinShare card={card} />}
    </section>
  );
}

function BestPlayers({ text, topScorer, bestBowler }: MatchResult & { text: string }) {
  if (!topScorer && !bestBowler) return null;
  return (
    <ul aria-label={text}>
      <li aria-hidden="true">{text}</li>
      {topScorer && (
        <li>
          <b>{topScorer.name}</b> {count(topScorer.runs, 'run')} off {count(topScorer.balls, 'ball')}
        </li>
      )}
      {bestBowler && (
        <li>
          <b>{bestBowler.name}</b> {count(bestBowler.wickets, 'wicket')} for {count(bestBowler.runs, 'run')}
        </li>
      )}
    </ul>
  );
}
