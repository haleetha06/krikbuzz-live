// Which sounds fit a ball. Pure functions, so they are easy to test.
import type { BallMessage } from '../../../shared/messages.ts';
import { momentOf, sceneOf } from '../match/scorecard.ts';
import type { Mood, Reaction } from '../team/mood.ts';

/** Each one is a file in web/public/sounds. CREDITS.md there says who recorded it. */
export const CLIPS = ['bat', 'stumps', 'cheer', 'roar', 'groan', 'crowd', 'tea'] as const;
export type Clip = (typeof CLIPS)[number];

export interface BallSounds {
  /** The ball itself. */
  hit: 'bat' | 'stumps' | null;
  /** What the crowd does about it, and how loudly, from 0 to 1. */
  crowd: { clip: 'cheer' | 'roar' | 'groan'; volume: number } | null;
}

const CROWD: Record<Mood, BallSounds['crowd']> = {
  joy: { clip: 'cheer', volume: 1 },
  cheer: { clip: 'cheer', volume: 0.6 },
  comfort: { clip: 'groan', volume: 0.7 },
  win: { clip: 'roar', volume: 1 },
  loss: { clip: 'groan', volume: 0.8 },
  tie: { clip: 'cheer', volume: 0.8 },
};

/** `reaction` is how the fan's team feels. Without a team, the crowd enjoys every big moment. */
export function soundsFor(ball: BallMessage, reaction: Reaction | null): BallSounds {
  const scene = sceneOf(ball);
  const isBat = scene === 'six' || scene === 'four' || scene === 'hit' || scene === 'caught';
  const mood = reaction?.mood ?? (momentOf(ball) ? 'cheer' : null);
  return {
    hit: isBat ? 'bat' : scene === 'broken' ? 'stumps' : null,
    crowd: mood && CROWD[mood],
  };
}
