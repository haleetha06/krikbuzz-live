// Decides which ball comes next. The demo loops forever, so there is always one.
import { seededRandom, shuffle } from './random.ts';

export interface Position {
  /** Which simulated match this is, counting from 1. */
  run: number;
  /** The last ball played in it, counting from 1. */
  ballNo: number;
}

/** Plays every script once in shuffled order, then shuffles again. */
export function scriptForRun(run: number, scriptIds: readonly number[]): number {
  const round = Math.floor((run - 1) / scriptIds.length);
  const place = (run - 1) % scriptIds.length;
  return shuffle(seededRandom(round), scriptIds)[place];
}

export function nextPosition(current: Position, ballsInCurrentScript: number): Position {
  if (current.ballNo < ballsInCurrentScript) {
    return { run: current.run, ballNo: current.ballNo + 1 };
  }
  return { run: current.run + 1, ballNo: 1 };
}
