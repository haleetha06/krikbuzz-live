import type { BrowserContext, Page, WebSocketRoute } from '@playwright/test';
import type { BallMessage, Delivery, ServerMessage } from '../../shared/messages.ts';
import { generateMatch } from '../../server/src/sim/generator.ts';

/** Two simulated matches, one after the other, as the server would send them. */
export function twoMatches(first: number, second: number): BallMessage[] {
  const toBalls = (script: Delivery[], run: number, before: number) =>
    script.map((delivery, index): BallMessage => ({
      ...delivery,
      type: 'ball',
      seq: before + index + 1,
      matchId: 'demo',
      run,
      ts: new Date().toISOString(),
      commentary: { text: `${delivery.bowler} to ${delivery.batter}`, source: 'template' },
    }));
  const one = toBalls(generateMatch(first), 1, 0);
  return [...one, ...toBalls(generateMatch(second), 2, one.length)];
}

/** Opens the app as for a fan who has already seen the opening in this visit. */
export function skipOpening(target: Page | BrowserContext) {
  return target.addInitScript(() => {
    if (location.protocol.startsWith('http')) sessionStorage.setItem('krikbuzz.opening', 'seen');
  });
}

/** Opens the app on a match that stands still at `ball`, so a test can choose what comes next. */
export async function openAt(page: Page, balls: BallMessage[], ball: BallMessage, { opening = false } = {}) {
  if (!opening) await skipOpening(page);
  let socket: WebSocketRoute | undefined;
  const soFar = balls.filter(({ seq }) => seq <= ball.seq);
  const teams = [balls[0].battingTeam, balls[0].bowlingTeam];
  const match = {
    id: 'demo', name: teams.join(' v '), teams, label: 'Live simulation', lastSeq: ball.seq, lastBall: ball,
  };
  await page.route('**/api/matches', (route) => route.fulfill({ json: { matches: [match] } }));
  await page.route('**/api/matches/demo/balls**', (route) => route.fulfill({ json: { balls: soFar } }));
  await page.routeWebSocket('**/ws**', (opened) => {
    socket = opened;
    send({ type: 'history', matchId: 'demo', lastSeq: ball.seq, firstSeq: null, truncated: false });
  });
  const send = (message: ServerMessage) => socket?.send(JSON.stringify(message));
  await page.goto('/');
  await page.locator('.ball').first().waitFor();
  return { send };
}
