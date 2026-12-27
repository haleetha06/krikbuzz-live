import { describe, expect, it } from 'vitest';
import type { BallMessage } from '../../shared/messages.ts';
import { generateMatch } from '../../server/src/sim/generator.ts';
import { soundsFor } from '../../web/src/sound/choose.ts';
import type { TeamName } from '../../web/src/team/choice.ts';
import { reactionTo } from '../../web/src/team/mood.ts';

const match = generateMatch(1).map((delivery, index): BallMessage => ({
  ...delivery, type: 'ball', seq: index + 1, matchId: 'demo', run: 1, ts: '',
  commentary: { text: '', source: 'template' },
}));
const last = match.at(-1)!; // Harbour Kites beat Banyan Tigers.
const six = match.find((ball) => ball.runs === 6)!;
const bowled = match.find((ball) => ball.wicket?.kind === 'bowled')!;
const caught = match.find((ball) => ball.wicket?.kind === 'caught')!;
const dot = match.find((ball) => ball.runs + ball.extras === 0 && !ball.isWicket)!;

const heardBy = (team: string, ball: BallMessage) => soundsFor(ball, reactionTo(ball, team as TeamName));

describe('match sounds', () => {
  it('follow the ball: a bat when it is hit, stumps when they are broken', () => {
    expect(soundsFor(six, null).hit).toBe('bat');
    expect(soundsFor(caught, null).hit).toBe('bat');
    expect(soundsFor(bowled, null).hit).toBe('stumps');
    expect(soundsFor(dot, null)).toEqual({ hit: null, crowd: null });
  });

  it('take the side of the fan’s team', () => {
    expect(heardBy(six.battingTeam, six).crowd?.clip).toBe('cheer');
    expect(heardBy(six.bowlingTeam, six).crowd?.clip).toBe('groan');
    expect(heardBy(bowled.bowlingTeam, bowled).crowd?.clip).toBe('cheer');
    expect(heardBy(bowled.battingTeam, bowled).crowd?.clip).toBe('groan');
    expect(heardBy('Harbour Kites', last).crowd?.clip).toBe('roar');
    expect(heardBy('Banyan Tigers', last).crowd?.clip).toBe('groan');
  });

  it('cheer every big moment for a fan with no team', () => {
    for (const ball of [six, bowled, last]) expect(soundsFor(ball, null).crowd?.clip).toBe('cheer');
  });
});
