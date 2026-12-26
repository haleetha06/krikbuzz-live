import type { LeaderboardEntry } from '../../../shared/api.ts';
import type { BallMessage } from '../../../shared/messages.ts';
import { endsOver } from '../../../shared/predictions.ts';
import type { PredictionStore } from '../db/predictions.ts';
import type { MatchHub } from './hub.ts';

/** Everyone gets this after every over, so it holds only the top of the leaderboard. */
const SENT_TO_EVERYONE = 50;

/** Keeps the leaderboard in memory and sends it to every fan after each over. */
export class LiveLeaderboard {
  entries: LeaderboardEntry[] = [];
  private readonly hub: MatchHub;
  private readonly predictions: PredictionStore;
  /** The ball that `entries` is up to date with. */
  private ballSeq = 0;

  constructor(hub: MatchHub, predictions: PredictionStore) {
    this.hub = hub;
    this.predictions = predictions;
  }

  async start(): Promise<void> {
    this.hub.onBall((ball) => {
      if (!endsOver(ball)) return;
      // Nothing waits for this, so a slow leaderboard can never hold up the next ball.
      this.refresh(ball).catch((error) => console.error('Leaderboard not updated:', error));
    });
    this.entries = await this.predictions.leaderboard(this.hub.matchId);
  }

  private async refresh({ matchId, seq }: BallMessage): Promise<void> {
    const entries = await this.predictions.leaderboard(matchId);
    if (seq < this.ballSeq) return; // A later over was quicker to load.
    this.ballSeq = seq;
    this.entries = entries;
    this.hub.send({
      type: 'leaderboard',
      matchId,
      ballSeq: seq,
      leaderboard: entries.slice(0, SENT_TO_EVERYONE),
    });
  }
}
