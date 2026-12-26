import { expect, it } from 'vitest';
import type { PredictionStore } from '../../server/src/db/predictions.ts';
import type { MatchHub } from '../../server/src/realtime/hub.ts';
import { LiveLeaderboard } from '../../server/src/realtime/liveLeaderboard.ts';

it('gives the best 500, and a logged-in fan their own row as well', async () => {
  const entries = Array.from({ length: 600 }, (_, index) => ({
    rank: index + 1, userId: `fan-${index + 1}`, name: 'Asha', points: 600 - index,
  }));
  const hub = { matchId: 'demo', onBall: () => undefined } as unknown as MatchHub;
  const store = { leaderboard: async () => entries } as unknown as PredictionStore;
  const leaderboard = new LiveLeaderboard(hub, store);
  await leaderboard.start();
  expect(leaderboard.topAnd(null)).toEqual(entries.slice(0, 500));
  expect(leaderboard.topAnd('fan-3')).toEqual(entries.slice(0, 500));
  expect(leaderboard.topAnd('fan-550')).toEqual([...entries.slice(0, 500), entries[549]]);
});
