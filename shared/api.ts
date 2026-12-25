// The shapes the API sends. The server and the web app both import these.

import type { BallMessage } from './messages.ts';

export interface Match {
  id: string;
  name: string;
  /** The team that bats first comes first. */
  teams: [string, string];
  /** Every match is simulated, and the app must say so. */
  label: 'Live simulation';
  /** The seq of the newest ball, or 0 before the first ball. */
  lastSeq: number;
  /** The newest ball, which carries the current score. */
  lastBall: BallMessage | null;
}

export interface MatchesResponse {
  matches: Match[];
}

export interface BallsResponse {
  /** The oldest seq included, or null when there are no balls. */
  firstSeq: number | null;
  /** True when since=0 asked for more history than one reply can carry. */
  truncated: boolean;
  balls: BallMessage[];
}

export interface ErrorResponse {
  error: string;
}
