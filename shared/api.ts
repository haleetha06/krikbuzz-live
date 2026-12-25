// The shapes the API sends. The server and the web app both import these.

import type { BallMessage, ChatMessage } from './messages.ts';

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

/** GET /api/matches/:id/chat, which anyone can read. */
export interface ChatHistoryResponse {
  /** The newest 50 messages, oldest first. */
  messages: ChatMessage[];
}

/** POST /api/matches/:id/chat {text}, answered with 201. */
export interface ChatResponse {
  message: ChatMessage;
}

export interface ErrorResponse {
  error: string;
  /** What is wrong with each field of a form, by field name. */
  fields?: Record<string, string>;
}
