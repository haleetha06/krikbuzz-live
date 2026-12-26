// A summary and 3 highlights for each innings. Code works out the facts and writes them as
// plain sentences. The AI may only reword a sentence, and the rewording is checked against it.
import type { Delivery, InningsSummary } from '../../../shared/messages.ts';
import type { Scripts } from '../db/scripts.ts';
import type { BallId } from './commentary.ts';
import { battingFigures, bowlingFigures, highest, oversOf, runsIn } from './figures.ts';
import { rewordingProblem } from './lineCheck.ts';
import { list, resultLine } from './topics.ts';
import { formatOvers } from '../engine/score.ts';

interface Entry extends BallId {
  /** The sentences written by code that the AI may reword: the score, then the 3 highlights. */
  facts: string[];
  /** Who won, after the second innings. The AI never touches this, so it cannot swap the teams. */
  result: string;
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
        const match = balls.slice(0, ballNo);
        const facts = inningsFacts(match);
        const result = innings === 2 ? resultLine(match) : '';
        const summary = toSummary(facts, result, 'template');
        this.entries.set(`${scriptId}:${ballNo}`, { scriptId, ballNo, facts, result, summary, refused: 0 });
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
    entry.summary = toSummary(sentences, entry.result, 'ai');
    return null;
  }

  toWrite(): (BallId & { facts: string[] })[] {
    return [...this.entries.values()].filter(
      ({ summary, refused }) => summary.source === 'template' && refused < MAX_REFUSED,
    );
  }
}

function toSummary(
  [score, ...highlights]: string[],
  result: string,
  source: InningsSummary['source'],
): InningsSummary {
  return { text: `${score} ${result}`.trim(), highlights, source };
}

/** `match` is every ball up to the end of the innings. A tie names everyone who shares it. */
export function inningsFacts(match: Delivery[]): string[] {
  const { innings, battingTeam, score } = match[match.length - 1];
  const balls = match.filter((ball) => ball.innings === innings);

  const batters = highest(battingFigures(balls), ({ runs }) => runs);
  const mostWickets = highest(bowlingFigures(balls), ({ wickets }) => wickets);
  const bowlers = highest(mostWickets, ({ runs }) => -runs);
  const overs = highest(oversOf(balls), runsIn);

  const [batter] = batters;
  const [bowler] = bowlers;
  const names = (people: { name: string }[]) => list(people.map(({ name }) => name));
  return [
    `${battingTeam} made ${score.runs}/${score.wickets} in ${score.overs} overs.`,
    batters.length === 1
      ? `${batter.name} top-scored with ${batter.runs} off ${batter.balls} balls.`
      : `${names(batters)} top-scored with ${batter.runs} runs each.`,
    bowlers.length === 1
      ? `${bowler.name} had the best bowling, ${bowler.wickets}/${bowler.runs} in ${formatOvers(bowler.legalBalls)} overs.`
      : `${names(bowlers)} had the best bowling, ${bowler.wickets}/${bowler.runs} each.`,
    overs.length === 1
      ? `The biggest over was over ${overs[0][0].over}, when ${overs[0][0].bowler} gave away ${runsIn(overs[0])} runs.`
      : `The biggest overs were ${list(overs.map(([ball]) => `over ${ball.over} from ${ball.bowler}`))}, with ${runsIn(overs[0])} runs in each.`,
  ];
}
