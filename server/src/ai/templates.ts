// Commentary with no AI: a sentence put together from the ball's own facts.
// Used until the AI has written a line for the ball, or for good when there is no AI.
import type { Delivery } from '../../../shared/messages.ts';

/** `turn` picks between wordings, so the same event does not always read the same. */
export function templateLine(ball: Delivery, turn: number): string {
  const wordings = wordingsFor(ball);
  return wordings[turn % wordings.length];
}

function wordingsFor(ball: Delivery): string[] {
  const { batter, bowler } = ball;
  if (ball.wicket) return wicketWordings(ball, ball.wicket);

  switch (ball.extraType) {
    case 'wide':
      return [`Wide from ${bowler}, and a free run for ${ball.battingTeam}.`, `${bowler} strays. Wide ball.`];
    case 'no-ball':
      return ball.runs > 0
        ? [`No-ball from ${bowler}, and ${batter} adds ${ball.runs} off the bat.`]
        : [`No-ball from ${bowler}. It will have to be bowled again.`];
    case 'bye':
      return [`${batter} misses it, but they steal a bye.`];
    case 'leg-bye':
      return [`Off the pads of ${batter}, and they take a leg-bye.`];
  }

  switch (ball.runs) {
    case 0:
      return [
        `${bowler} to ${batter}, no run.`,
        `Dot ball. ${bowler} keeps ${batter} quiet.`,
        `${batter} cannot score off ${bowler}.`,
      ];
    case 1:
      return [`${batter} takes a single off ${bowler}.`, `One run to ${batter}.`];
    case 4:
      return [`FOUR! ${batter} finds the boundary off ${bowler}.`, `${batter} hits ${bowler} for four.`];
    case 6:
      return [`SIX! ${batter} sends ${bowler} over the rope.`, `${batter} launches ${bowler} for six.`];
    default:
      return [`${batter} picks up ${ball.runs} runs off ${bowler}.`];
  }
}

function wicketWordings(ball: Delivery, wicket: NonNullable<Delivery['wicket']>): string[] {
  const { player, fielder } = wicket;
  switch (wicket.kind) {
    case 'bowled':
      return [`OUT! ${ball.bowler} bowls ${player}.`, `Bowled! ${player} is beaten by ${ball.bowler}.`];
    case 'caught':
      return [`OUT! ${player} is caught by ${fielder} off ${ball.bowler}.`];
    case 'lbw':
      return [`OUT! ${ball.bowler} traps ${player} lbw.`];
    case 'run out':
      return [`OUT! ${player} is run out by ${fielder}.`];
    case 'stumped':
      return [`OUT! ${fielder} stumps ${player} off ${ball.bowler}.`];
  }
}
