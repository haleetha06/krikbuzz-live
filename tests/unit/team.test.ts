import { describe, expect, it } from 'vitest';
import type { BallMessage } from '../../shared/messages.ts';
import { generateMatch } from '../../server/src/sim/generator.ts';
import { TEAMS as SIMULATED_TEAMS } from '../../server/src/sim/teams.ts';
import {
  cheeringFor,
  NO_CHOICE,
  parseChoice,
  TEAMS,
  teamsOf,
  type TeamName,
} from '../../web/src/team/choice.ts';
import { justEnded, reactionTo, resultFor, resultToShow } from '../../web/src/team/mood.ts';
import { describeCard, fileName, shareText, winCardFor } from '../../web/src/team/winCard.ts';

/** A whole simulated match, as the app receives it. */
function matchBalls(script: number, run = 1): BallMessage[] {
  return generateMatch(script).map((delivery, index) => ({
    ...delivery, type: 'ball', seq: run * 1000 + index, matchId: 'demo', run, ts: '',
    commentary: { text: '', source: 'template' },
  }));
}

const match = matchBalls(1); // Harbour Kites made 152 and beat Banyan Tigers by 6 runs.
const ordinary = match.find((ball) => ball.runs === 1)!;
const batting = ordinary.battingTeam as TeamName;
const bowling = ordinary.bowlingTeam as TeamName;
const last = match.at(-1)!;

describe('whose side a fan is on', () => {
  it('offers the teams that the simulator has', () => {
    expect([...TEAMS]).toEqual(SIMULATED_TEAMS.map(({ name }) => name));
  });

  it('keeps the two teams in the same order when the innings changes', () => {
    expect(teamsOf(last)).toEqual(teamsOf(match[0]));
  });

  it('is their own team when it plays, or else the one they picked for that match only', () => {
    expect(cheeringFor(NO_CHOICE, ordinary)).toBeNull();
    expect(cheeringFor({ ...NO_CHOICE, team: batting }, ordinary)).toBe(batting);

    const resting = { ...NO_CHOICE, team: 'Monsoon XI' as const };
    expect(cheeringFor(resting, ordinary)).toBeNull();
    const guest = { ...resting, guest: { team: bowling, run: 1 } };
    expect(cheeringFor(guest, ordinary)).toBe(bowling);
    expect(cheeringFor(guest, { ...ordinary, run: 2 })).toBeNull();
  });

  it('survives damaged or outdated storage', () => {
    for (const saved of [null, 'null', '{', '{"team":"Mars XI","guest":{"team":"?"}}']) {
      expect(parseChoice(saved)).toEqual(NO_CHOICE);
    }
    const saved = { team: batting, guest: { team: bowling, run: 3 }, skippedRun: 2 };
    expect(parseChoice(JSON.stringify(saved))).toEqual(saved);
  });
});

describe('reactions', () => {
  const six = match.find((ball) => ball.runs === 6 && !ball.isWicket)!;
  const wicket = match.find((ball) => ball.isWicket)!;

  it('says nothing about an ordinary ball', () => {
    expect(reactionTo(ordinary, batting)).toBeNull();
  });

  it('feels the same ball in opposite ways for the two teams', () => {
    expect(reactionTo(six, six.battingTeam as TeamName)?.mood).toBe('joy');
    expect(reactionTo(six, six.bowlingTeam as TeamName)?.mood).toBe('comfort');
    expect(reactionTo(wicket, wicket.bowlingTeam as TeamName)?.mood).toBe('joy');
    expect(reactionTo(wicket, wicket.battingTeam as TeamName)?.mood).toBe('comfort');
  });

  it('counts the wickets left from the score', () => {
    const team = wicket.battingTeam as TeamName;
    const nineDown = { ...wicket, score: { ...wicket.score, wickets: 9 } };
    for (const seq of [0, 1, 2]) expect(reactionTo({ ...nineDown, seq }, team)?.text).toContain('1 wicket ');
  });

  it('looks ahead when the first innings ends', () => {
    const end = match.findLast(({ innings }) => innings === 1)!;
    expect(reactionTo(end, 'Harbour Kites')?.title).toBe('152 runs made');
    expect(reactionTo(end, 'Banyan Tigers')?.title).toBe('153 to win');
  });

  it('knows a win, a loss and a tie', () => {
    expect(reactionTo(last, 'Harbour Kites')?.mood).toBe('win');
    expect(reactionTo(last, 'Banyan Tigers')?.mood).toBe('loss');
    const tied = { ...last, score: { ...last.score, runs: last.target! - 1 } };
    expect(reactionTo(tied, 'Banyan Tigers')?.mood).toBe('tie');
  });

  it('uses only names and numbers from the ball, in all 8 matches', () => {
    for (let script = 1; script <= 8; script++) {
      for (const ball of matchBalls(script)) {
        for (const team of teamsOf(ball)) {
          const reaction = reactionTo(ball, team);
          if (!reaction) continue;
          const { runs, wickets } = ball.score;
          const known = [runs, runs + 1, 10 - wickets, (ball.target ?? 0) - 1 - runs].map(String);
          const numbers = `${reaction.title} ${reaction.text}`.match(/\d+/g) ?? [];
          expect(known).toEqual(expect.arrayContaining(numbers));
        }
      }
    }
  });
});

describe('the end of a match', () => {
  const next = matchBalls(2, 2);
  const upTo = (over: number) => [...match, ...next.filter((ball) => ball.over <= over && ball.innings === 1)];

  it('is remembered for the first 3 overs of the next match', () => {
    expect(justEnded(match.slice(0, -1))).toBeNull();
    expect(justEnded(match)).toBe(last);
    expect(justEnded(upTo(3))).toBe(last);
    expect(justEnded(upTo(4))).toBeNull();
    expect(justEnded([])).toBeNull();
  });

  it('stays longer for a win, so there is time to share it', () => {
    const kites = { ...NO_CHOICE, team: 'Harbour Kites' as const };
    const tigers = { ...NO_CHOICE, team: 'Banyan Tigers' as const };
    expect(resultToShow(upTo(3), kites)).toEqual({ last, team: 'Harbour Kites', isWin: true });
    expect(resultToShow(upTo(3), tigers)).toEqual({ last, team: 'Banyan Tigers', isWin: false });
    expect(resultToShow(upTo(10), kites)?.last).toBe(last);
    expect(resultToShow(upTo(10), tigers)).toBeNull();
    expect(resultToShow(upTo(11), kites)).toBeNull();
    expect(resultToShow(match, NO_CHOICE)).toBeNull();
  });

  it('names the best players of the fan’s own team, from the balls alone', () => {
    const result = resultFor(upTo(1), last, 'Banyan Tigers');
    expect(result.outcome).toBe('loss');
    expect(result.summary).toBe('Harbour Kites won by 6 runs');

    const players = SIMULATED_TEAMS.find(({ name }) => name === 'Banyan Tigers')!.players;
    const runsBy = (name: string) =>
      match.filter(({ batter }) => batter === name).reduce((sum, { runs }) => sum + runs, 0);
    expect(result.topScorer!.runs).toBe(Math.max(...players.map(runsBy)));
    expect(result.topScorer!.runs).toBe(runsBy(result.topScorer!.name));
    expect(players).toContain(result.bestBowler!.name);
  });

  it('names nobody when some balls are missing', () => {
    const { topScorer, bestBowler } = resultFor(match.slice(30), last, 'Harbour Kites');
    expect(topScorer).toBeNull(); // Their batting is cut short.
    expect(bestBowler).not.toBeNull(); // Their bowling is all there.
  });
});

describe('the win card', () => {
  const cardOf = (balls: BallMessage[], end: BallMessage, team: TeamName) =>
    winCardFor(balls, end, team, resultFor(balls, end, team));

  it('has the real result, both scores and the heroes of a team that defended its total', () => {
    const card = cardOf(match, last, 'Harbour Kites');
    const first = match.findLast(({ innings }) => innings === 1)!;
    const { topScorer, bestBowler } = resultFor(match, last, 'Harbour Kites');
    expect(card).toEqual({
      team: 'Harbour Kites',
      margin: 'won by 6 runs',
      wonWith: 'ball',
      scores: [
        { team: 'Harbour Kites', score: `152/${first.score.wickets}`, overs: first.score.overs },
        { team: 'Banyan Tigers', score: `146/${last.score.wickets}`, overs: last.score.overs },
      ],
      heroes: [
        `${topScorer!.name} ${topScorer!.runs} (${topScorer!.balls})`,
        `${bestBowler!.name} ${bestBowler!.wickets}/${bestBowler!.runs}`,
      ],
    });
    expect(describeCard(card)).toContain('Hurray! Harbour Kites won by 6 runs. Harbour Kites 152/');
    expect(shareText(card, 'https://example.com')).toMatch(/^Hurray! Harbour Kites won by 6 runs.*simulated.*https:\/\/example\.com$/);
    expect(fileName(card)).toBe('harbour-kites-won.jpg');
  });

  it('knows a win with the bat', () => {
    const chased = Array.from({ length: 8 }, (_, index) => matchBalls(index + 1))
      .find((balls) => balls.at(-1)!.score.runs >= balls.at(-1)!.target!)!;
    const end = chased.at(-1)!;
    const card = cardOf(chased, end, end.battingTeam as TeamName);
    expect(card.wonWith).toBe('bat');
    expect(card.margin).toMatch(/^won by \d+ wickets?$/);
  });

  it('leaves out what it does not know when the first innings is missing', () => {
    const second = match.filter(({ innings }) => innings === 2);
    const card = cardOf(second, last, 'Harbour Kites');
    expect(card.scores[0]).toEqual({ team: 'Harbour Kites', score: '152', overs: '' });
    expect(card.heroes).toHaveLength(1); // The bowler. The batting is not there.
  });
});
