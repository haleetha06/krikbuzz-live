// Holds the commentary line for every ball, in memory, so a ball never waits for its line.
import type { Commentary, Delivery } from '../../../shared/messages.ts';
import type { Scripts } from '../db/scripts.ts';
import { scriptForRun, type Position } from '../sim/schedule.ts';
import { problemWith } from './lineCheck.ts';
import { templateLine } from './templates.ts';

/** Which ball of which simulated match. The same ball is played many times, so its line is reused. */
export interface BallId {
  scriptId: number;
  ballNo: number;
}

interface Entry extends BallId {
  ball: Delivery;
  commentary: Commentary;
  /** How many AI lines were refused. */
  refused: number;
}

/** After this many refused lines, a ball keeps its template line. */
const MAX_REFUSED = 2;

export class CommentaryBook {
  private readonly entries = new Map<number, Entry[]>();

  /** Every ball starts with a template line. */
  constructor(scripts: Scripts) {
    for (const [scriptId, balls] of scripts) {
      const entries = balls.map((ball, index): Entry => {
        const ballNo = index + 1;
        const text = templateLine(ball, ballNo);
        return { scriptId, ballNo, ball, commentary: { text, source: 'template' }, refused: 0 };
      });
      this.entries.set(scriptId, entries);
    }
  }

  lineFor(id: BallId): Commentary {
    return this.entry(id).commentary;
  }

  /**
   * The only way an AI line gets in, whether it is new or comes from the database.
   * Returns why it was refused, or null when it is now in use.
   */
  offer(id: BallId, text: string): string | null {
    const entry = this.entry(id);
    const problem = problemWith(text, entry.ball);
    if (problem) entry.refused += 1;
    else entry.commentary = { text, source: 'ai' };
    return problem;
  }

  /** The next balls that need an AI line, in the order fans will see them. */
  nextToWrite(position: Position, count: number): (BallId & { ball: Delivery })[] {
    const scriptIds = [...this.entries.keys()];
    const found = new Set<Entry>();
    // Every script comes up at least once in this many runs.
    const lastRun = position.run + 2 * scriptIds.length;
    for (let run = Math.max(1, position.run); run <= lastRun; run++) {
      const alreadyPlayed = run === position.run ? position.ballNo : 0;
      for (const entry of this.entries.get(scriptForRun(run, scriptIds))!.slice(alreadyPlayed)) {
        if (entry.commentary.source === 'ai' || entry.refused >= MAX_REFUSED) continue;
        found.add(entry);
        if (found.size === count) return [...found];
      }
    }
    return [...found];
  }

  /** How many balls have an AI line, and how many will keep their template line. */
  progress(): string {
    const entries = [...this.entries.values()].flat();
    const written = entries.filter(({ commentary }) => commentary.source === 'ai').length;
    const givenUp = entries.filter(
      ({ commentary, refused }) => commentary.source !== 'ai' && refused >= MAX_REFUSED,
    ).length;
    return `${written} of ${entries.length} balls have an AI line, ${givenUp} keep their template line`;
  }

  private entry({ scriptId, ballNo }: BallId): Entry {
    const entry = this.entries.get(scriptId)?.[ballNo - 1];
    if (!entry) throw new Error(`There is no ball ${ballNo} in script ${scriptId}`);
    return entry;
  }
}
