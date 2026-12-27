// The shapes the API sends. The server and the web app both import these.

import type { BallMessage, ChatMessage, RoomMessage } from './messages.ts';
import type { Bucket } from './predictions.ts';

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

/** GET /api/auth/email: what the app may offer. */
export interface AccountEmailResponse {
  /** False when no email service is set up, or when it has just failed. */
  canSend: boolean;
  /** Null when nobody is logged in. */
  isConfirmed: boolean | null;
}

/** POST /api/auth/forgot {email}, the same whether or not the account exists. */
export interface SentResponse {
  sent: true;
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

/** GET /api/matches/:id/chat, which anyone can read. */
export interface ChatHistoryResponse {
  /** The newest 50 messages, oldest first. */
  messages: ChatMessage[];
}

/** POST /api/matches/:id/chat {text}, answered with 201. */
export interface ChatResponse {
  message: ChatMessage;
}

/**
 * DELETE /api/matches/:id/chat/:messageId, for its writer or an admin, and
 * DELETE /api/rooms/:id/chat/:messageId, for its writer only.
 */
export interface ChatDeletedResponse {
  /** The id of the message that is gone. */
  deleted: number;
}

export interface Room {
  id: string;
  name: string;
  /** What friends type to join. Null for a team's room, which needs no code. */
  code: string | null;
  /** Set only for the room of a team's fans. */
  team: string | null;
  members: number;
}

/** GET /api/rooms: the rooms the fan is in. */
export interface RoomsResponse {
  rooms: Room[];
}

/** POST /api/rooms {name} and POST /api/rooms/join {code} or {team}. */
export interface RoomResponse {
  room: Room;
}

/** GET /api/rooms/:id/chat, for members only. */
export interface RoomHistoryResponse {
  /** The newest 50 messages, oldest first. */
  messages: RoomMessage[];
}

/** POST /api/rooms/:id/chat {text}, answered with 201. For members only. */
export interface RoomChatResponse {
  message: RoomMessage;
}

export interface Prediction {
  matchId: string;
  /** The same number as `run` on a ball: which of the demo's matches this was for. */
  run: number;
  innings: 1 | 2;
  over: number;
  bucket: Bucket;
  /** void means the innings ended before the over began, so it earns nothing. */
  status: 'pending' | 'scored' | 'void';
  /** The runs that came in the over, and the points won. Both are null until it is scored. */
  overRuns: number | null;
  points: number | null;
}

export interface PredictionResponse {
  prediction: Prediction;
}

/** A fan's own predictions, newest first. */
export interface PredictionsResponse {
  predictions: Prediction[];
}

export interface LeaderboardEntry {
  /** Fans who reached the same points in the same over share a rank. */
  rank: number;
  userId: string;
  name: string;
  points: number;
}

/** The best 500 fans, best first. A logged-in fan further down gets their own row at the end. */
export interface LeaderboardResponse {
  leaderboard: LeaderboardEntry[];
}

export interface ErrorResponse {
  error: string;
  /** What is wrong with each field of a form, by field name. */
  fields?: Record<string, string>;
}
