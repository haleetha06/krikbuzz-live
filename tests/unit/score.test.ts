import { describe, expect, it } from 'vitest';
import {
  addDelivery,
  emptyInnings,
  formatOvers,
  runRate,
  runsRan,
  toScore,
  type ScoringFacts,
} from '../../server/src/engine/score.ts';

const dot: ScoringFacts = { runs: 0, extras: 0, extraType: null, isWicket: false };

describe('scoring rules', () => {
  it('counts an over as 6 legal balls', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(20)).toBe('3.2');
  });

  it('adds runs for wides and no-balls but not balls', () => {
    let innings = addDelivery(emptyInnings(), { ...dot, extras: 1, extraType: 'wide' });
    innings = addDelivery(innings, { ...dot, runs: 4, extras: 1, extraType: 'no-ball' });
    expect(innings).toEqual({ runs: 6, wickets: 0, legalBalls: 0 });
  });

  it('counts byes and leg-byes as legal balls', () => {
    let innings = addDelivery(emptyInnings(), { ...dot, extras: 2, extraType: 'bye' });
    innings = addDelivery(innings, { ...dot, extras: 1, extraType: 'leg-bye' });
    expect(innings).toEqual({ runs: 3, wickets: 0, legalBalls: 2 });
  });

  it('counts wickets', () => {
    const innings = addDelivery(emptyInnings(), { ...dot, isWicket: true });
    expect(innings).toEqual({ runs: 0, wickets: 1, legalBalls: 1 });
  });

  it('works out the run rate from balls, not from the overs decimal', () => {
    // 31 runs in 3.2 overs is 31 / 3.333 = 9.3. Dividing by 3.2 would give 9.69.
    expect(runRate(31, 20)).toBe(9.3);
    expect(toScore({ runs: 31, wickets: 1, legalBalls: 20 })).toEqual({
      runs: 31,
      wickets: 1,
      overs: '3.2',
      runRate: 9.3,
    });
  });

  it('has a run rate of 0 before the first legal ball', () => {
    expect(runRate(5, 0)).toBe(0);
  });

  it('does not count the penalty run as a run the batters ran', () => {
    expect(runsRan({ ...dot, extras: 1, extraType: 'wide' })).toBe(0);
    expect(runsRan({ ...dot, runs: 1, extras: 1, extraType: 'no-ball' })).toBe(1);
    expect(runsRan({ ...dot, extras: 1, extraType: 'leg-bye' })).toBe(1);
  });
});
