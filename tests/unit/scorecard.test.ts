import { describe, expect, it } from 'vitest';
import type { BallMessage } from '../../shared/messages.ts';
import {
  battersInOrder,
  battingFigures,
  bowlingFigures,
  groupByOver,
  markerFor,
  missedSummary,
  momentOf,
  nextOnStrike,
  sceneOf,
  situation,
} from '../../web/src/match/scorecard.ts';

/** A dot ball from Bilal to Asha, with any changes on top. */
function ball(changes: Partial<BallMessage> = {}): BallMessage {
  return {
    type: 'ball', seq: 1, matchId: 'demo', run: 1, ts: '', innings: 1,
    battingTeam: 'Kites', bowlingTeam: 'Comets', over: 1, ball: 1,
    batter: 'Asha', nonStriker: 'Dev', bowler: 'Bilal',
    runs: 0, extras: 0, extraType: null, isLegal: true, isWicket: false, wicket: null,
    score: { runs: 0, wickets: 0, overs: '0.1', runRate: 0 }, target: null,
    commentary: { text: '', source: 'template' },
    ...changes,
  };
}

const wide = ball({ extras: 1, extraType: 'wide', isLegal: false });
const noBallFour = ball({ runs: 4, extras: 1, extraType: 'no-ball', isLegal: false });
const legBye = ball({ extras: 1, extraType: 'leg-bye' });
const four = ball({ runs: 4 });

function out(kind: 'bowled' | 'run out' | 'caught' | 'lbw') {
  return ball({ isWicket: true, wicket: { kind, player: 'Asha', fielder: null } });
}

describe('batting and bowling figures', () => {
  const innings = [wide, noBallFour, legBye, four, out('run out')];

  it('gives the batter runs off the bat, and does not count a wide as a ball faced', () => {
    expect(battingFigures(innings, 'Asha')).toEqual({ runs: 8, balls: 4 });
  });

  it('charges the bowler for wides and no-balls, but not leg-byes or a run out', () => {
    expect(bowlingFigures(innings, 'Bilal')).toEqual({ runs: 10, wickets: 0, overs: '0.3' });
    expect(bowlingFigures([out('bowled')], 'Bilal').wickets).toBe(1);
  });
});

describe('batters', () => {
  it('keeps the names in the same order when they swap ends', () => {
    const swapped = ball({ batter: 'Dev', nonStriker: 'Asha' });
    expect(battersInOrder([ball(), swapped], swapped)).toEqual(['Asha', 'Dev']);
  });

  it('knows who faces next', () => {
    expect(nextOnStrike(ball({ runs: 1 }))).toBe('Dev');
    expect(nextOnStrike(ball({ runs: 2 }))).toBe('Asha');
    expect(nextOnStrike(wide)).toBe('Asha');
    expect(nextOnStrike(ball({ ball: 6 }))).toBe('Dev');
    expect(nextOnStrike(ball({ ball: 6, runs: 1 }))).toBe('Asha');
  });
});

it('writes a ball the way a scorer does', () => {
  const texts = [ball(), four, wide, noBallFour, legBye, out('bowled')].map((b) => markerFor(b).text);
  expect(texts).toEqual(['•', '4', 'wd', '5nb', 'lb', 'W']);
});

describe('situation', () => {
  const chase = (runs: number, wickets: number, overs: string) =>
    situation(ball({ innings: 2, target: 101, score: { runs, wickets, overs, runRate: 0 } }));

  it('shows the run rate, then the target once the first innings ends', () => {
    expect(situation(ball({ score: { runs: 31, wickets: 1, overs: '3.2', runRate: 9.3 } }))).toBe('Run rate 9.30');
    expect(situation(ball({ score: { runs: 100, wickets: 10, overs: '18.0', runRate: 5.56 } }))).toBe('Comets need 101 to win');
  });

  it('counts down the chase', () => {
    expect(chase(80, 4, '16.3')).toBe('Need 21 off 21 balls');
    expect(chase(100, 4, '19.5')).toBe('Need 1 off 1 ball');
  });

  it('gives the result', () => {
    expect(chase(103, 4, '18.0')).toBe('Kites won by 6 wickets');
    expect(chase(90, 10, '17.0')).toBe('Comets won by 10 runs');
    expect(chase(100, 7, '20.0')).toBe('Match tied');
  });
});

it('adds up what a fan missed', () => {
  expect(missedSummary([four, wide, out('bowled')])).toBe('You missed 3 balls: 5 runs, 1 wicket');
});

it('groups balls into overs, and keeps the same over of two matches apart', () => {
  const overs = groupByOver([four, wide, ball({ over: 2, runs: 1 }), ball({ run: 2, over: 2 })]);
  expect(overs.map(({ balls, runs }) => [balls.length, runs])).toEqual([[2, 5], [1, 1], [1, 0]]);
});

it('names only the big moments', () => {
  expect([ball(), four, ball({ runs: 6 }), out('bowled')].map(momentOf)).toEqual([null, 'Four', 'Six', 'Wicket']);
});

it('picks an animation that fits the ball', () => {
  expect([ball(), ball({ runs: 2 }), four, noBallFour, ball({ runs: 6 })].map(sceneOf)).toEqual(
    ['stopped', 'hit', 'four', 'four', 'six'],
  );
  expect([wide, legBye].map(sceneOf)).toEqual(['past', 'past']);
  expect([out('bowled'), out('run out'), out('caught'), out('lbw')].map(sceneOf)).toEqual(
    ['broken', 'broken', 'caught', 'stopped'],
  );
});
