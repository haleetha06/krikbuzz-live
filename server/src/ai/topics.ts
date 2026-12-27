// Every question that "Ask the match" can answer. The AI only picks one of these topics.
// The code below then reads the figures from the stored balls and writes the answer,
// so a number in an answer can never come from the AI.
import type { Delivery } from '../../../shared/messages.ts';
import { BALLS_PER_OVER, formatOvers, runRate } from '../engine/score.ts';
import {
  battingFigures, bowlingFigures, highest, oversOf, runsIn, type Batting, type Bowling,
} from './figures.ts';
import { inningsIn, overIn, playersIn, recentOversIn, teamIn } from './question.ts';
import { templateLine } from './templates.ts';

export interface Answer {
  answer: string;
  answered: boolean;
}

interface Topic {
  /** Tells the AI when to pick this topic. */
  when: string;
  /** Picks this topic when there is no AI. */
  keywords: RegExp;
  answer: (question: string, balls: Delivery[]) => Answer;
}

const BALLS_PER_INNINGS = 20 * BALLS_PER_OVER;

const found = (answer: string): Answer => ({ answer, answered: true });
const notFound = (answer: string): Answer => ({ answer, answered: false });

export const CANNOT_ANSWER = notFound(
  "The match data can't answer that. Try the score, the top scorer, a player, an over or the last wicket.",
);

/** In order: with no AI, the first topic whose keywords match is used. */
export const TOPICS = {
  result: {
    when: 'Who won this match, or who is winning now. Not who will win.',
    keywords: /\b(who|which team) (has |have )?(won|is winning)\b|\bresult\b/i,
    answer: (_question, balls) => found(resultLine(balls)),
  },
  chase: {
    when: 'The target, or how many runs, balls or runs per over are left or still needed to win.',
    keywords: /\b(target|chas\w+|needs?|needed|required?|left|remaining)\b/i,
    answer: (_question, balls) => found(chaseLine(balls)),
  },
  last_wicket: {
    when: 'The most recent wicket: who got out last, and how.',
    keywords: /\b(last|latest|recent) (wicket|dismissal|batter out|man out)\b|\b(out|dismissed) (last|most recently)\b|\b(last|just) (got |to get )?out\b/i,
    answer: lastWicket,
  },
  recent_overs: {
    when: 'Runs, wickets and the run rate over the last few overs, such as the last 5 overs.',
    keywords: /\b(last|past|previous|latest|final) (\d{1,2}|[a-z]+) overs\b/i,
    answer: recentOvers,
  },
  best_over: {
    when: 'Which over had the most runs, or was the most expensive.',
    keywords: /\b(most expensive|biggest|best|highest\W?scoring|costliest) over\b|\bwhich over\b/i,
    answer: mostExpensiveOver,
  },
  over: {
    when: 'What happened in one over, such as over 5, the last over or this over: its runs and wickets.',
    keywords: /\bover \d|\d(st|nd|rd|th) over\b|\b(this|last|previous|latest|current|\w+(st|nd|rd|th)) over\b/i,
    answer: oneOver,
  },
  top_scorer: {
    when: 'Which batter has the most runs in this match: the top scorer, the best batter.',
    keywords: /\btop.?scor\w+|\b(most|highest) (runs|score|scorer|run.?scorer|individual)\b|\b(best|leading|top) (batter|batsman|batsmen|run)/i,
    answer: topScorer,
  },
  top_bowler: {
    when: 'Which bowler has the most wickets in this match, or the best bowling figures.',
    keywords: /\bmost wickets\b|\b(best|leading|top) (bowler|bowling|wicket)/i,
    answer: topBowler,
  },
  boundaries: {
    when: 'How many fours, sixes or boundaries have been hit, or who has hit the most.',
    keywords: /\b(fours|sixes|boundar\w+)\b/i,
    answer: boundaries,
  },
  extras: {
    when: 'How many extras, wides, no-balls, byes or leg-byes there have been.',
    keywords: /\b(extras|wides|no.?balls|byes)\b/i,
    answer: extras,
  },
  at_crease: {
    when: 'Who is batting or bowling at the moment.',
    keywords: /\b(who|who's|whos) (is |are )?(currently |now )?(batting|bowling|at the crease|on strike)\b|\bcrease\b/i,
    answer: (_question, balls) => found(atTheCrease(balls)),
  },
  last_ball: {
    when: 'What happened on the most recent ball.',
    keywords: /\b(last|latest|previous) (ball|delivery)\b/i,
    answer: (_question, balls) => {
      const ball = balls[balls.length - 1];
      return found(`The last ball, in over ${ball.over}: ${templateLine(ball, 0)}`);
    },
  },
  teams: {
    when: 'Which teams are playing, or which team batted first.',
    keywords: /\b(who is playing|who's playing|which teams|what teams|batt(ed|ing) first)\b/i,
    answer: (_question, balls) =>
      found(`${balls[0].battingTeam} are playing ${balls[0].bowlingTeam}. ${balls[0].battingTeam} batted first.`),
  },
  player: {
    when: 'How one named player is doing in this match: runs, balls, strike rate, wickets, economy, or how they got out.',
    keywords: /\bhow many (runs|balls|wickets|fours|sixes) (did|has|have) (?!been|they|there|fallen|each|both|the)\w+|\b(strike rate|economy)\b/i,
    answer: aboutPlayers,
  },
  wickets: {
    when: 'How many wickets have fallen, or who is out.',
    keywords: /\b(wickets?|who (is|was|got) out|dismissals?)\b/i,
    answer: wickets,
  },
  score: {
    when: 'The score of either team in this match, the run rate, how many overs have been bowled, or the score after a number of overs.',
    keywords: /\b(score|scores|scored|total|runs|run rate|overs|what's happening)\b/i,
    answer: score,
  },
} satisfies Record<string, Topic>;

export type TopicName = keyof typeof TOPICS;

// Small helpers for the sentences.
const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
export const list = (items: string[]) => items.join(', ').replace(/, ([^,]*)$/, ' and $1');
const last = <T>(items: T[]) => items[items.length - 1];
const batterScore = (batter: Batting) => `${batter.runs} off ${count(batter.balls, 'ball')}`;
const bowlerScore = (bowler: Bowling) =>
  `${count(bowler.wickets, 'wicket')} for ${count(bowler.runs, 'run')} in ${formatOvers(bowler.legalBalls)} overs`;
const inInnings = (balls: Delivery[], innings: 1 | 2) => balls.filter((ball) => ball.innings === innings);

/** The balls that count for a question which may name an innings or a team, and how to say so. */
function scopeOf(question: string, balls: Delivery[], side: 'battingTeam' | 'bowlingTeam') {
  const innings = inningsIn(question);
  const team = teamIn(question, balls);
  if (innings) {
    return { balls: inInnings(balls, innings), where: `in the ${innings === 1 ? 'first' : 'second'} innings` };
  }
  if (team) return { balls: balls.filter((ball) => ball[side] === team), where: `for ${team}` };
  return { balls, where: 'in this match' };
}

const nothingYet = (where: string) => found(`Nothing has happened ${where} yet.`);

function inningsLine(balls: Delivery[]): string {
  const { battingTeam, score } = last(balls);
  const ballsLeft = BALLS_PER_INNINGS - balls.filter((ball) => ball.isLegal).length;
  return `${battingTeam} are ${score.runs}/${score.wickets} after ${score.overs} overs, scoring ${score.runRate} an over, with ${count(ballsLeft, 'ball')} left.`;
}

function score(question: string, all: Delivery[]): Answer {
  const oversAsked = question.match(/\bafter (\d{1,3}) overs?\b/i)?.[1];
  if (!oversAsked) return found(scoreLine(all));
  const innings = inningsIn(question);
  const isAsked = innings || teamIn(question, all);
  const balls = isAsked ? scopeOf(question, all, 'battingTeam').balls : inInnings(all, last(all).innings);
  // The legal ball that finished that over. A wide straight after it belongs to the next one.
  const then = balls.find((ball) => ball.isLegal && ball.score.overs === `${oversAsked}.0`);
  if (!then) return notFound(`The innings has not reached ${count(Number(oversAsked), 'over')}.`);
  return found(`${then.battingTeam} were ${then.score.runs}/${then.score.wickets} after ${count(Number(oversAsked), 'over')}.`);
}

function scoreLine(balls: Delivery[]): string {
  const first = last(inInnings(balls, 1));
  const second = inInnings(balls, 2);
  if (second.length === 0) return inningsLine(balls);
  return `${inningsLine(second)} ${first.battingTeam} made ${first.score.runs}/${first.score.wickets}.`;
}

/** What the team batting second still needs, or null in the first innings. */
function chaseOf(balls: Delivery[]) {
  const { target, score, battingTeam, bowlingTeam } = last(balls);
  if (target === null) return null;
  const legalBalls = balls.filter((ball) => ball.innings === 2 && ball.isLegal).length;
  const ballsLeft = BALLS_PER_INNINGS - legalBalls;
  const needed = target - score.runs;
  const isOver = needed <= 0 || ballsLeft === 0 || score.wickets === 10;
  return { target, needed, ballsLeft, isOver, wicketsLeft: 10 - score.wickets, battingTeam, bowlingTeam };
}

function chaseLine(balls: Delivery[]): string {
  const chase = chaseOf(balls);
  if (!chase) return `There is no target yet, because the first innings is still going. ${inningsLine(balls)}`;
  if (chase.isOver) return resultLine(balls);
  const { battingTeam, needed, ballsLeft, target } = chase;
  return `${battingTeam} need ${count(needed, 'run')} from ${count(ballsLeft, 'ball')} to reach the target of ${target}. That is ${runRate(needed, ballsLeft)} an over.`;
}

export function resultLine(balls: Delivery[]): string {
  const chase = chaseOf(balls);
  if (!chase?.isOver) return `The match is not over yet. ${scoreLine(balls)}`;
  if (chase.needed <= 0) return `${chase.battingTeam} won by ${count(chase.wicketsLeft, 'wicket')}.`;
  // The target is one more than the first team's score, so needing 1 run means a tie.
  if (chase.needed === 1) return 'The match was a tie.';
  return `${chase.bowlingTeam} won by ${count(chase.needed - 1, 'run')}.`;
}

function lastWicket(question: string, all: Delivery[]): Answer {
  const { balls, where } = scopeOf(question, all, 'battingTeam');
  const ball = balls.findLast((each) => each.isWicket);
  if (!ball?.wicket) return found(`No wicket has fallen ${where} yet.`);
  const batter = battingFigures(all).find(({ name }) => name === ball.wicket!.player)!;
  return found(
    `${batter.name} was the last wicket ${where}, ${howOut(ball)} for ${batter.runs}, in over ${ball.over}. That made it ${ball.score.runs}/${ball.score.wickets}.`,
  );
}

function howOut({ wicket, bowler }: Delivery): string {
  switch (wicket!.kind) {
    case 'caught': return `caught by ${wicket!.fielder} off ${bowler}`;
    case 'stumped': return `stumped by ${wicket!.fielder} off ${bowler}`;
    case 'run out': return `run out by ${wicket!.fielder}`;
    case 'lbw': return `lbw to ${bowler}`;
    case 'bowled': return `bowled by ${bowler}`;
  }
}

function overLine(over: Delivery[]): string {
  const [{ battingTeam, bowler, over: number }] = over;
  const wicketsInOver = over.filter((ball) => ball.isWicket).length;
  return `over ${number} of the ${battingTeam} innings, bowled by ${bowler}: ${count(runsIn(over), 'run')} and ${count(wicketsInOver, 'wicket')}`;
}

function mostExpensiveOver(question: string, all: Delivery[]): Answer {
  const { balls, where } = scopeOf(question, all, 'battingTeam');
  if (balls.length === 0) return nothingYet(where);
  const best = highest(oversOf(balls), runsIn);
  return found(`The most runs in an over ${where} came in ${best.map(overLine).join('; and ')}.`);
}

function oneOver(question: string, all: Delivery[]): Answer {
  const asked = overIn(question);
  if (asked === undefined) return notFound('Which over do you mean? Ask, for example, "How many runs came in over 5?"');
  const innings = inningsIn(question);
  const team = teamIn(question, all);
  const balls = innings || team ? scopeOf(question, all, 'battingTeam').balls : inInnings(all, last(all).innings);
  const overs = oversOf(balls);
  const isRunning = (over: Delivery[]) =>
    last(over) === last(all) &&
    !(last(over).isLegal && last(over).ball === BALLS_PER_OVER) &&
    !chaseOf(all)?.isOver;

  let over: Delivery[] | undefined;
  if (asked === 'current') over = last(overs);
  else if (asked === 'last') over = overs.findLast((each) => !isRunning(each)) ?? last(overs);
  else over = overs.find(([ball]) => ball.over === asked);

  if (!over) return notFound('That over has not been bowled in this innings.');
  return found(`In ${overLine(over)}${isRunning(over) ? ' so far' : ''}.`);
}

function recentOvers(question: string, all: Delivery[]): Answer {
  const asked = recentOversIn(question);
  if (asked === undefined) return notFound('How many overs do you mean? Ask, for example, "How many runs in the last 5 overs?"');
  const innings = inningsIn(question);
  const team = teamIn(question, all);
  const balls = innings || team ? scopeOf(question, all, 'battingTeam').balls : inInnings(all, last(all).innings);
  if (balls.length === 0) return notFound('That innings has not started yet.');
  const overs = oversOf(balls).slice(-asked);
  const recent = overs.flat();
  const wicketsIn = recent.filter((ball) => ball.isWicket).length;
  const lastBall = last(recent);
  const isRunning = lastBall === last(all) && !(lastBall.isLegal && lastBall.ball === BALLS_PER_OVER) && !chaseOf(all)?.isOver;
  const first = overs[0][0].over;
  const range = first === lastBall.over ? `over ${first}` : `overs ${first} to ${lastBall.over}`;
  const where = `${lastBall.battingTeam} innings (${range}${isRunning ? ', the last one still going' : ''})`;
  const legalBalls = recent.filter((ball) => ball.isLegal).length;
  const rate = legalBalls > 0 ? `, ${runRate(runsIn(recent), legalBalls)} an over` : '';
  const figures = `${count(runsIn(recent), 'run')} and ${count(wicketsIn, 'wicket')}${rate}`;
  if (overs.length < asked) {
    return found(`Only ${count(overs.length, 'over')} of the ${where} so far: ${figures}.`);
  }
  return found(`In the last ${count(overs.length, 'over')} of the ${where}: ${figures}.`);
}

function topScorer(question: string, all: Delivery[]): Answer {
  const { balls, where } = scopeOf(question, all, 'battingTeam');
  if (balls.length === 0) return nothingYet(where);
  const best = highest(battingFigures(balls), (batter) => batter.runs);
  if (best[0].runs === 0) return found(`Nobody has scored a run off the bat ${where} yet.`);
  const names = list(best.map((batter) => `${batter.name} with ${batterScore(batter)}`));
  return found(`Top scorer ${where}: ${names}.`);
}

function topBowler(question: string, all: Delivery[]): Answer {
  const { balls, where } = scopeOf(question, all, 'bowlingTeam');
  if (balls.length === 0) return nothingYet(where);
  const mostWickets = highest(bowlingFigures(balls), (bowler) => bowler.wickets);
  if (mostWickets[0].wickets === 0) return found(`No bowler has a wicket ${where} yet.`);
  // With equal wickets, the bowler who gave away fewer runs is ahead.
  const best = highest(mostWickets, (bowler) => -bowler.runs);
  return found(
    `Best bowling ${where}: ${list(best.map((bowler) => `${bowler.name} with ${bowlerScore(bowler)}`))}.`,
  );
}

function boundaries(question: string, all: Delivery[]): Answer {
  if (playersIn(question, all).length > 0) return aboutPlayers(question, all);
  const { balls, where } = scopeOf(question, all, 'battingTeam');
  const batters = battingFigures(balls);
  const describe = (kind: 'fours' | 'sixes', one: string) => {
    const total = batters.reduce((sum, batter) => sum + batter[kind], 0);
    if (total === 0) return `No ${kind}`;
    const most = highest(batters, (batter) => batter[kind]);
    return `${count(total, one, kind)} (most: ${list(most.map((batter) => `${batter.name} with ${batter[kind]}`))})`;
  };
  return found(`${describe('fours', 'four')} and ${describe('sixes', 'six')} hit ${where}.`);
}

function extras(question: string, all: Delivery[]): Answer {
  const { balls, where } = scopeOf(question, all, 'battingTeam');
  const of = (type: Delivery['extraType']) =>
    balls.filter((ball) => ball.extraType === type).reduce((sum, ball) => sum + ball.extras, 0);
  const total = balls.reduce((sum, ball) => sum + ball.extras, 0);
  return found(
    `${count(total, 'extra')} ${where}: ${count(of('wide'), 'wide')}, ${count(of('no-ball'), 'no-ball')}, ${count(of('bye'), 'bye')} and ${count(of('leg-bye'), 'leg-bye')}.`,
  );
}

function atTheCrease(balls: Delivery[]): string {
  const ball = last(balls);
  const batters = battingFigures(balls)
    .filter(({ name, wicket }) => [ball.batter, ball.nonStriker].includes(name) && !wicket)
    .map((batter) => `${batter.name} (${batterScore(batter)})`);
  const next = ball.isWicket ? ' A wicket has just fallen.' : '';
  return `Batting for ${ball.battingTeam}: ${list(batters)}. ${ball.bowler} bowled the last ball.${next}`;
}

function aboutPlayers(question: string, balls: Delivery[]): Answer {
  const names = playersIn(question, balls);
  if (names.length === 0) {
    return notFound("I can't find that player in this match so far. Ask with a name from the scorecard.");
  }
  return found(names.map((name) => playerLine(name, balls)).join(' '));
}

function playerLine(name: string, balls: Delivery[]): string {
  const batting = battingFigures(balls).find((batter) => batter.name === name);
  const bowling = bowlingFigures(balls).find((bowler) => bowler.name === name);
  const parts: string[] = [];
  if (batting) {
    const dismissal = balls.find((ball) => ball.wicket?.player === name);
    const strikeRate = batting.balls > 0 ? Math.round((batting.runs * 1_000) / batting.balls) / 10 : 0;
    parts.push(
      `scored ${batterScore(batting)}, with ${count(batting.fours, 'four')} and ${count(batting.sixes, 'six', 'sixes')}, a strike rate of ${strikeRate}, ${dismissal ? howOut(dismissal) : 'not out'}`,
    );
  }
  if (bowling) {
    parts.push(`took ${bowlerScore(bowling)}, an economy of ${runRate(bowling.runs, bowling.legalBalls)}`);
  }
  return `${name} ${parts.join(', and ')}.`;
}

function wickets(question: string, all: Delivery[]): Answer {
  if (playersIn(question, all).length > 0) return aboutPlayers(question, all);
  const { balls, where } = scopeOf(question, all, 'battingTeam');
  const out = battingFigures(balls).filter((batter) => batter.wicket);
  if (out.length === 0) return found(`No wicket has fallen ${where} yet.`);
  const names = list(out.map((batter) => `${batter.name} (${batter.runs})`));
  return found(`${count(out.length, 'wicket')} ${where}: ${names}.`);
}
