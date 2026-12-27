// The shapes that the server sends and the app (and tests) receive.
import type { LeaderboardEntry } from './api.ts';

export type ExtraType = 'wide' | 'no-ball' | 'bye' | 'leg-bye';
export type WicketKind = 'bowled' | 'caught' | 'lbw' | 'run out' | 'stumped';

export interface Score {
  runs: number;
  wickets: number;
  /** Cricket notation: "3.2" is 3 full overs and 2 legal balls. */
  overs: string;
  runRate: number;
}

/** What happened on one delivery, before it is placed in a live match. */
export interface Delivery {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  /** Starts at 1. Predictions use the same number. */
  over: number;
  /** 1 to 6. A wide or no-ball does not use up the number. */
  ball: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  /** Runs off the bat. */
  runs: number;
  /** Runs not off the bat: wides, no-balls, byes and leg-byes. */
  extras: number;
  extraType: ExtraType | null;
  isLegal: boolean;
  isWicket: boolean;
  wicket: { kind: WicketKind; player: string; fielder: string | null } | null;
  /** The score after this delivery. */
  score: Score;
  /** Runs needed to win, set in the second innings only. */
  target: number | null;
}

export interface Commentary {
  text: string;
  /** 'ai' was written by Gemini and passed our checks. 'template' was put together by code. */
  source: 'ai' | 'template';
}

/** What happened in a whole innings. */
export interface InningsSummary {
  text: string;
  /** Always 3. */
  highlights: string[];
  source: 'ai' | 'template';
}

export interface BallMessage extends Delivery {
  type: 'ball';
  /** Goes up by 1 for every ball of a match id and never resets. */
  seq: number;
  matchId: string;
  /** How many matches the demo has started, counting from 1. */
  run: number;
  /** When the ball was bowled, by the server's clock, just before it was saved. */
  ts: string;
  /** Always there. The lines are written ahead of time, so a ball never waits for the AI. */
  commentary: Commentary;
  /** Only on the ball that ends an innings. */
  inningsSummary?: InningsSummary;
}

/** Sent once when a fan connects, before any ball. */
export interface HistoryMessage {
  type: 'history';
  matchId: string;
  /** The newest seq at the moment of connecting. */
  lastSeq: number;
  /** The oldest seq that will be replayed, or null when nothing was missed. */
  firstSeq: number | null;
  /** True when some requested balls were too old to replay. */
  truncated: boolean;
}

/** The answer to a client's {"type":"ping"}. Used to compare clocks. */
export interface PongMessage {
  type: 'pong';
  serverTime: number;
}

/** One chat message that passed moderation. */
export interface ChatMessage {
  /** Goes up over time. Sort by it, and use it to skip a message you already have. */
  id: number;
  matchId: string;
  user: { id: string; name: string };
  /** Plain text. Never show it as HTML. */
  text: string;
  createdAt: string;
}

/** Sent to every connected fan of the match, including the one who wrote it. */
export interface ChatEvent {
  type: 'chat';
  message: ChatMessage;
}

/**
 * Its writer or an admin deleted a message from the match chat. Sent to every connected fan, to
 * take it off the screen.
 */
export interface ChatDeletedEvent {
  type: 'chat-deleted';
  matchId: string;
  /** The id of the message. */
  id: number;
}

/** One message in a chat room. It passed the same moderation as the public chat. */
export interface RoomMessage extends Omit<ChatMessage, 'matchId'> {
  roomId: string;
  /** Set when this is not something a fan wrote, but the note that they left. `text` says so too. */
  kind?: 'left';
}

/** Sent only to members who have that room open. */
export interface RoomChatEvent {
  type: 'room-chat';
  message: RoomMessage;
  /** How many members are still there. Only sent when someone leaves. */
  members?: number;
}

/** A fan deleted their own message. Sent only to members who have that room open. */
export interface RoomChatDeletedEvent {
  type: 'room-chat-deleted';
  roomId: string;
  /** The id of the message. */
  id: number;
}

/** The answer to "watch-room". From now on this connection gets the room's new messages. */
export interface RoomReadyEvent {
  type: 'room-ready';
  roomId: string;
}

/**
 * What a client can send. Neither is needed to follow a match.
 * "watch-room" opens one room at a time, and null closes it.
 */
export type ClientMessage =
  | { type: 'ping' }
  | { type: 'watch-room'; roomId: string; token: string }
  | { type: 'watch-room'; roomId: null };

/** Sent after an over is scored. */
export interface LeaderboardMessage {
  type: 'leaderboard';
  matchId: string;
  /** The ball that ended the over. */
  ballSeq: number;
  /** The best 50 fans. GET /api/matches/:id/leaderboard has more. */
  leaderboard: LeaderboardEntry[];
}

export type ServerMessage =
  | BallMessage
  | HistoryMessage
  | PongMessage
  | ChatEvent
  | ChatDeletedEvent
  | RoomChatEvent
  | RoomChatDeletedEvent
  | RoomReadyEvent
  | LeaderboardMessage;
