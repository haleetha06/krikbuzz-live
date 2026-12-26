// Holds the commentary line for every ball, in memory, so a ball never waits for its line.
import type { Commentary, Delivery } from '../../../shared/messages.ts';
import type { Scripts } from '../db/scripts.ts';
import { scriptForRun, type Position } from '../sim/schedule.ts';
import { clumsiness, COMMENTARY_VERSION } from './commentaryPrompt.ts';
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
  /** Which version of our instructions the AI line was written with, or 0 for a template line. */
  version: number;
  /** How many AI lines were refused. */
  refused: number;
}

/** After this many refused lines, a ball keeps the line it has. */
const MAX_REFUSED = 2;

export class CommentaryBook {
  private readonly entries = new Map<number, Entry[]>();

  /** Every ball starts with a template line. */
  constructor(scripts: Scripts) {
    for (const [scriptId, balls] of scripts) {
      const entries = balls.map((ball, index): Entry => {
        const ballNo = index + 1;
        const text = templateLine(ball, ballNo);
        return { scriptId, ballNo, ball, commentary: { text, source: 'template' }, version: 0, refused: 0 };
      });
      this.entries.set(scriptId, entries);
    }
  }

  lineFor(id: BallId): Commentary {
    return this.entry(id).commentary;
  }

  /**
   * The only way an AI line gets in, whether it is new or comes from the database.
   * Returns why it was refused, or null when it is now in use. A refused line changes nothing,
   * so the ball keeps the line it had. The facts are checked in every line, old or new.
   */
  offer(id: BallId, text: string, version = COMMENTARY_VERSION): string | null {
    const entry = this.entry(id);
    const isNew = version === COMMENTARY_VERSION;
    const problem = problemWith(text, entry.ball) ?? (isNew ? clumsiness(text) : null);
    if (problem) {
      entry.refused += 1;
      return problem;
    }
    entry.commentary = { text, source: 'ai' };
    entry.version = version;
    return null;
  }

  /** The next balls that need a new AI line, in the order fans will see them. */
  nextToWrite(position: Position, count: number): (BallId & { ball: Delivery })[] {
    const scriptIds = [...this.entries.keys()];
    const found = new Set<Entry>();
    // Every script comes up at least once in this many runs.
    const lastRun = position.run + 2 * scriptIds.length;
    for (let run = Math.max(1, position.run); run <= lastRun; run++) {
      const alreadyPlayed = run === position.run ? position.ballNo : 0;
      for (const entry of this.entries.get(scriptForRun(run, scriptIds))!.slice(alreadyPlayed)) {
        if (entry.version === COMMENTARY_VERSION || entry.refused >= MAX_REFUSED) continue;
        found.add(entry);
        if (found.size === count) return [...found];
      }
    }
    return [...found];
  }

  /** How far the writing has got. */
  progress(): string {
    const entries = [...this.entries.values()].flat();
    const waiting = entries.filter(({ version }) => version !== COMMENTARY_VERSION);
    const older = waiting.filter(({ version }) => version > 0).length;
    const givenUp = waiting.filter(({ refused }) => refused >= MAX_REFUSED).length;
    return `${entries.length - waiting.length} of ${entries.length} balls have a new AI line, ${older} have an older one, ${waiting.length - older} have a template line, and ${givenUp} will not be asked for again`;
  }

  private entry({ scriptId, ballNo }: BallId): Entry {
    const entry = this.entries.get(scriptId)?.[ballNo - 1];
    if (!entry) throw new Error(`There is no ball ${ballNo} in script ${scriptId}`);
    return entry;
  }
}
