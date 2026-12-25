// Holds the commentary line for every ball, in memory, so a ball never waits for its line.
import type { Commentary } from '../../../shared/messages.ts';
import type { Scripts } from '../db/scripts.ts';
import { templateLine } from './templates.ts';

/** Which ball of which simulated match. The same ball is played many times, so its line is reused. */
export interface BallId {
  scriptId: number;
  ballNo: number;
}

export class CommentaryBook {
  private readonly lines = new Map<string, Commentary>();

  constructor(scripts: Scripts) {
    for (const [scriptId, balls] of scripts) {
      balls.forEach((ball, index) => {
        const ballNo = index + 1;
        const text = templateLine(ball, ballNo);
        this.lines.set(keyOf({ scriptId, ballNo }), { text, source: 'template' });
      });
    }
  }

  lineFor(ball: BallId): Commentary {
    const line = this.lines.get(keyOf(ball));
    if (!line) throw new Error(`There is no ball ${ball.ballNo} in script ${ball.scriptId}`);
    return line;
  }
}

function keyOf({ scriptId, ballNo }: BallId): string {
  return `${scriptId}:${ballNo}`;
}
