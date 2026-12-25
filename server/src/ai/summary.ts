// A summary and 3 highlights for each innings. Code works out the facts and writes them as
// plain sentences. The AI may only reword a sentence, and the rewording is checked against it.
import type { Delivery, InningsSummary } from '../../../shared/messages.ts';
import type { Scripts } from '../db/scripts.ts';
import type { BallId } from './commentary.ts';
import { battingFigures, bowlingFigures, highest, oversOf, runsIn } from './figures.ts';
import { rewordingProblem } from './lineCheck.ts';
import { resultLine } from './topics.ts';
import { formatOvers } from '../engine/score.ts';

interface Entry extends BallId {
  /** The sentences written by code: the summary, then the 3 highlights. */
  facts: string[];
  summary: InningsSummary;
  refused: number;
}

const MAX_REFUSED = 2;

export class SummaryBook {
  /** By script and by the number of the ball that ends the innings. */
  private readonly entries = new Map<string, Entry>();

  constructor(scripts: Scripts) {
    for (const [scriptId, balls] of scripts) {
      for (const innings of [1, 2] as const) {
        const ballNo = balls.findLastIndex((ball) => ball.innings === innings) + 1;
        const facts = inningsFacts(balls.slice(0, ballNo));
        this.entries.set(`${scriptId}:${ballNo}`, {
          scriptId, ballNo, facts, summary: toSummary(facts, 'template'), refused: 0,
        });
      }
    }
  }

  /** The summary, if this ball ends an innings. */
  after({ scriptId, ballNo }: BallId): InningsSummary | undefined {
    return this.entries.get(`${scriptId}:${ballNo}`)?.summary;
  }

  /**
   * The only way an AI summary gets in. One bad sentence refuses all of it.
   * Returns why it was refused, or null when it is now in use.
   */
  offer({ scriptId, ballNo }: BallId, sentences: string[]): string | null {
    const entry = this.entries.get(`${scriptId}:${ballNo}`);
    if (!entry) return 'no innings ends on this ball';
    const problem =
      sentences.length === entry.facts.length
        ? entry.facts.map((fact, index) => rewordingProblem(sentences[index], fact)).find(Boolean)
        : 'the wrong number of sentences';
    if (problem) {
      entry.refused += 1;
      return problem;
    }
    entry.summary = toSummary(sentences, 'ai');
    return null;
  }

  toWrite(): (BallId & { facts: string[] })[] {
    return [...this.entries.values()].filter(
      ({ summary, refused }) => summary.source === 'template' && refused < MAX_REFUSED,
    );
  }
}

function toSummary([text, ...highlights]: string[], source: InningsSummary['source']): InningsSummary {
  return { text, highlights, source };
}

/** `match` is every ball up to the end of the innings. */
export function inningsFacts(match: Delivery[]): string[] {
  const { innings, battingTeam, score } = match[match.length - 1];
  const balls = match.filter((ball) => ball.innings === innings);

  const [batter] = highest(battingFigures(balls), ({ runs }) => runs);
  const mostWickets = highest(bowlingFigures(balls), ({ wickets }) => wickets);
  const [bowler] = highest(mostWickets, ({ runs }) => -runs);
  const [over] = highest(oversOf(balls), runsIn);

  const made = `${battingTeam} made ${score.runs}/${score.wickets} in ${score.overs} overs.`;
  return [
    innings === 1 ? made : `${made} ${resultLine(match)}`,
    `${batter.name} top-scored with ${batter.runs} off ${batter.balls} balls.`,
    `${bowler.name} had the best bowling, ${bowler.wickets}/${bowler.runs} in ${formatOvers(bowler.legalBalls)} overs.`,
    `The biggest over was over ${over[0].over}, when ${over[0].bowler} gave away ${runsIn(over)} runs.`,
  ];
}
