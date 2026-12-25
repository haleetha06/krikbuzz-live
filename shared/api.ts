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
  /** Every ball after the seq that was asked for, oldest first. */
  balls: BallMessage[];
}

export type Role = 'fan' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface AuthResponse {
  token: string;
  user: User;
}

/** What an admin gets back after asking for balls to be played at once. */
export interface SimulateResponse {
  matchId: string;
  lastSeq: number;
  balls: BallMessage[];
}

/** The answer to POST /api/matches/:id/ask. */
export interface AskResponse {
  answer: string;
  /** False when the match data cannot answer the question. `answer` then says so. */
  answered: boolean;
  /** The newest ball the answer counts, because the match goes on while a fan reads it. */
  ballSeq: number;
}

export interface ErrorResponse {
  error: string;
  /** What is wrong with each field of a form, by field name. */
  fields?: Record<string, string>;
}
