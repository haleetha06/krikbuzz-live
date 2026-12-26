import { toast } from 'sonner';
import type { Prediction } from '../../../shared/api.ts';
import type { BallMessage } from '../../../shared/messages.ts';
import { Confetti } from '../team/Confetti.tsx';
import { count } from './scorecard.ts';
import { nextChance, streakOf } from './streak.ts';

interface Context {
  /** All the fan's picks, newest first. */
  predictions: Prediction[];
  newestBall: BallMessage | null;
  onPickAgain(): void;
}

/** Tells the fan how a pick did, and what they can do next. */
export function announcePick(pick: Prediction, { predictions, newestBall, onPickAgain }: Context) {
  const isRight = pick.points === 10;
  const streak = streakOf(predictions);
  const waiting = predictions.find((item) => item.status === 'pending' && item.run === pick.run);
  const chance = newestBall && nextChance(newestBall);

  const lines = [
    `${count(pick.overRuns ?? 0, 'run')} came in over ${pick.over}. You picked ${bucketText(pick)}.`,
  ];
  if (isRight && streak > 1) lines.push(`${streak} right in a row!`);
  if (waiting) lines.push(`You are in for over ${waiting.over} with ${bucketText(waiting)}.`);
  else if (chance) lines.push(`Your next chance is over ${chance.over}.`);

  toast(
    <>
      {isRight && <Confetti />}
      {isRight ? 'Spot on! +10 points' : pick.points ? `So close! +${pick.points} points` : 'Not this time'}
    </>,
    {
      className: isRight ? 'right-pick' : undefined,
      description: lines.join(' '),
      duration: 5000,
      action: !waiting && chance ? { label: 'Pick', onClick: onPickAgain } : undefined,
    },
  );
}

function bucketText({ bucket }: Prediction): string {
  return bucket.replace('-', '–');
}
