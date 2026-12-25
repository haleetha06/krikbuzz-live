// Puts the parts together: database, match loop, WebSocket hub and API.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import type pg from 'pg';
import { createApp } from './app.ts';
import { BallStore } from './db/balls.ts';
import { loadScripts } from './db/scripts.ts';
import { MatchHub } from './realtime/hub.ts';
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
}): Promise<RunningServer> {
  const { pool, port, ballIntervalMs } = options;
  const store = new BallStore(pool, await loadScripts(pool));

  const { rows } = await pool.query<{ id: string; name: string }>(
    'SELECT id, name FROM matches ORDER BY created_at, id',
  );
  const hubs = new Map(rows.map((match) => [match.id, new MatchHub(match, store)]));
  for (const hub of hubs.values()) await hub.catchUpWithDatabase();

  const server = createServer(createApp({ store, hubs }));
  const sockets = attachSocketServer(server, hubs);
  const stopLoops = [...hubs.values()].map((hub) =>
    startMatchLoop({ pool, store, hub, ballIntervalMs }),
  );

  // With a new database, wait for the first ball, so nobody ever sees an empty match list.
  for (const hub of hubs.values()) while (!hub.recent.newest) await wait(50);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, resolve);
  });

  return {
    port: (server.address() as AddressInfo).port,
    async stop() {
      // Stop playing first, so the next copy of the server can take over at once.
      await Promise.all(stopLoops.map((stopLoop) => stopLoop()));
      sockets.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
