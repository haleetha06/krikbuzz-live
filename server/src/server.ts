// Puts the parts together: database, match loop, WebSocket hub and API.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import type pg from 'pg';
import { CommentaryBook } from './ai/commentary.ts';
import { loadCommentary, startWriter } from './ai/commentaryWriter.ts';
import { SummaryBook } from './ai/summary.ts';
import { loadSummaries } from './ai/summaryWriter.ts';
import type { Gemini } from './ai/gemini.ts';
import { createApp } from './app.ts';
import type { Mailer } from './auth/mailer.ts';
import { Tokens } from './auth/tokens.ts';
import { BallStore } from './db/balls.ts';
import { PredictionStore } from './db/predictions.ts';
import { RoomStore } from './db/rooms.ts';
import { loadScripts } from './db/scripts.ts';
import { UserStore } from './db/users.ts';
import { MatchHub } from './realtime/hub.ts';
import { LiveLeaderboard } from './realtime/liveLeaderboard.ts';
import { RoomHub } from './realtime/roomHub.ts';
import { attachSocketServer } from './realtime/socketServer.ts';
import { startMatchLoop } from './sim/loop.ts';

export interface RunningServer {
  port: number;
  stop(): Promise<void>;
}

export async function startServer(options: {
  pool: pg.Pool;
  port: number;
  ballIntervalMs: number;
  jwtSecret: string;
  /** Left out when there is no API key. Everything still works without it. */
  gemini?: Gemini;
  /** Left out when no email script is set up. */
  mailer?: Mailer;
  /** For the links in emails. */
  appUrl?: string;
  commentaryPauseMs?: number;
}): Promise<RunningServer> {
  const { pool, port, ballIntervalMs, jwtSecret, gemini, commentaryPauseMs } = options;
  const { mailer, appUrl = `http://localhost:${port}` } = options;
  const scripts = await loadScripts(pool);
  const commentary = new CommentaryBook(scripts);
  await loadCommentary(pool, commentary);
  const summaries = new SummaryBook(scripts);
  await loadSummaries(pool, summaries);
  const store = new BallStore(pool, scripts, commentary, summaries);

  const users = new UserStore(pool);

  const { rows } = await pool.query<{ id: string; name: string }>(
    'SELECT id, name FROM matches ORDER BY created_at, id',
  );
  const hubs = new Map(rows.map((match) => [match.id, new MatchHub(match, store)]));
  for (const hub of hubs.values()) await hub.catchUpWithDatabase();

  const predictions = new PredictionStore(pool, store);
  const leaderboards = new Map<string, LiveLeaderboard>();
  for (const [matchId, hub] of hubs) {
    const leaderboard = new LiveLeaderboard(hub, predictions);
    await leaderboard.start();
    leaderboards.set(matchId, leaderboard);
  }

  const tokens = new Tokens(jwtSecret);
  const rooms = new RoomStore(pool);
  const roomHub = new RoomHub(rooms, tokens, users);
  const server = createServer(
    createApp({
      pool, store, hubs, users, tokens, gemini, predictions, leaderboards, rooms, roomHub,
      mailer, appUrl,
    }),
  );
  const sockets = attachSocketServer(server, hubs, roomHub);
  const stopLoops = [...hubs.values()].map((hub) =>
    startMatchLoop({ pool, hub, ballIntervalMs }),
  );

  // With a new database, wait for the first ball, so nobody ever sees an empty match list.
  for (const hub of hubs.values()) while (!hub.recent.newest) await wait(50);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, resolve);
  });

  const [firstMatch] = hubs.keys();
  const stopWriter =
    gemini &&
    startWriter({
      pool,
      gemini,
      book: commentary,
      summaries,
      position: () => store.position(firstMatch),
      pauseMs: commentaryPauseMs,
    });

  return {
    port: (server.address() as AddressInfo).port,
    async stop() {
      stopWriter?.();
      // Stop playing first, so the next copy of the server can take over at once.
      await Promise.all(stopLoops.map((stopLoop) => stopLoop()));
      sockets.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
