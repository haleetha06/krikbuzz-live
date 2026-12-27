import type { BallMessage } from '../../../shared/messages.ts';
import { endsInnings } from '../../../shared/predictions.ts';

/**
 * True when `ball` has just ended the first innings. A fan who opens the app or reconnects gets
 * several balls at once, so for them the break is old news.
 */
export function isInningsBreak(previous: BallMessage | null, ball: BallMessage): boolean {
  return previous?.seq === ball.seq - 1 && ball.innings === 1 && endsInnings(ball);
}
