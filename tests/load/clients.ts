// The speed test: 50 fans watch the demo match at once.
// It fails if any ball is missed, repeated, out of order, or takes more than 1 second.
//
//   npm run test:clients                              starts its own server
//   LIVE_URL=https://... npm run test:clients         tests the live link
//
// SECONDS sets how long to watch. The default is 30.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { WebSocket } from 'ws';
import type { MatchesResponse } from '../../shared/api.ts';
import type { ServerMessage } from '../../shared/messages.ts';

const FANS = 50;
const FANS_WHO_DROP = 10;
const SECONDS_AWAY = 6;
const MAX_DELAY_MS = 1_000;
const MAX_BALL_GAP_MS = 3_000;
const LOCAL_PORT = 3100;
const watchMs = Number(process.env.SECONDS ?? 30) * 1_000;

class Fan {
  /** Added to this computer's clock to get the server's clock. */
  clockOffset = 0;
  readonly seqs: number[] = [];
  /** How long each live ball took to arrive, in milliseconds. */
  readonly delays: number[] = [];
  readonly ballTimes: number[] = [];
  private socket: WebSocket | null = null;
  private historyEndsAt = 0;
  private readonly startSeq: number;

  constructor(startSeq: number) {
    this.startSeq = startSeq;
  }

  get lastSeq(): number {
    return this.seqs.at(-1) ?? this.startSeq;
  }

  async connect(): Promise<void> {
    const address = `${url.replace('http', 'ws')}/ws?matchId=demo&since=${this.lastSeq}`;
    this.socket = new WebSocket(address);
    this.socket.on('message', (data) => this.receive(JSON.parse(data.toString())));
    await once(this.socket, 'open');
  }

  async leave(): Promise<void> {
    this.socket!.close();
    await once(this.socket!, 'close');
  }

  private receive(message: ServerMessage): void {
    if (message.type === 'history') this.historyEndsAt = message.lastSeq;
    if (message.type !== 'ball') return;
    this.seqs.push(message.seq);
    // Balls missed while away are late on purpose, so only live balls are timed.
    if (message.seq <= this.historyEndsAt) return;
    const bowledAt = Date.parse(message.ts);
    this.ballTimes.push(bowledAt);
    this.delays.push(Date.now() + this.clockOffset - bowledAt);
  }

  /** Compares clocks 10 times and trusts the quickest answer, like network time does. */
  async measureClock(): Promise<number> {
    let quickest = Infinity;
    for (let i = 0; i < 10; i++) {
      const sentAt = Date.now();
      const answer = new Promise<number>((resolve) => {
        const listen = (data: Buffer) => {
          const message = JSON.parse(data.toString()) as ServerMessage;
          if (message.type !== 'pong') return;
          this.socket!.off('message', listen);
          resolve(message.serverTime);
        };
        this.socket!.on('message', listen);
      });
      this.socket!.send('{"type":"ping"}');
      const serverTime = await answer;
      const roundTrip = Date.now() - sentAt;
      if (roundTrip < quickest) {
        quickest = roundTrip;
        this.clockOffset = serverTime - (sentAt + roundTrip / 2);
      }
    }
    return quickest;
  }
}

async function waitForFirstBall(): Promise<number> {
  for (let attempt = 0; attempt < 90; attempt++) {
    const matches = await fetch(`${url}/api/matches`)
      .then((response) => response.json() as Promise<MatchesResponse>)
      .catch(() => null);
    const demo = matches?.matches.find((match) => match.id === 'demo');
    if (demo) return demo.lastSeq;
    await wait(1_000);
  }
  throw new Error(`No demo match at ${url}`);
}

const percentile = (sorted: number[], percent: number) =>
  Math.round(sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * percent) / 100))]);

const url = process.env.LIVE_URL?.replace(/\/$/, '') ?? `http://localhost:${LOCAL_PORT}`;
// The server gets its own process, as in real life, so the fans do not slow it down.
const localServer = process.env.LIVE_URL
  ? null
  : spawn(process.execPath, ['server/src/index.ts'], {
      env: { JWT_SECRET: randomBytes(32).toString('hex'), ...process.env, PORT: String(LOCAL_PORT) },
      stdio: 'inherit',
    });
const problems: string[] = [];

try {
  const startSeq = await waitForFirstBall();
  const fans = Array.from({ length: FANS }, () => new Fan(startSeq));

  // One fan compares clocks first, and the rest use the answer.
  await fans[0].connect();
  const roundTrip = await fans[0].measureClock();
  for (const fan of fans) fan.clockOffset = fans[0].clockOffset;

  await Promise.all(fans.slice(1).map((fan) => fan.connect()));
  console.log(`${FANS} fans connected to ${url} (network round trip ${roundTrip} ms)`);

  // A third of the way in, some fans lose their network and come back.
  await wait(watchMs / 3);
  const dropped = fans.slice(0, FANS_WHO_DROP);
  await Promise.all(dropped.map((fan) => fan.leave()));
  await wait(SECONDS_AWAY * 1_000);
  await Promise.all(dropped.map((fan) => fan.connect()));
  await wait(Math.max(0, (watchMs * 2) / 3 - SECONDS_AWAY * 1_000));

  const lastSeq = Math.min(...fans.map((fan) => fan.lastSeq));
  const newest = Math.max(...fans.map((fan) => fan.lastSeq));
  await Promise.all(fans.map((fan) => fan.leave()));

  // One ball can be on its way when we stop, but no fan may be further behind.
  if (newest - lastSeq > 1) problems.push(`A fan was ${newest - lastSeq} balls behind at the end`);
  const expectedBalls = Math.floor(watchMs / MAX_BALL_GAP_MS);
  if (lastSeq - startSeq < expectedBalls) {
    problems.push(`Only ${lastSeq - startSeq} balls were bowled, expected at least ${expectedBalls}`);
  }

  fans.forEach((fan, number) => {
    const wrong = fan.seqs.findIndex((seq, index) => seq !== startSeq + 1 + index);
    if (wrong !== -1) {
      problems.push(`Fan ${number} got ball ${fan.seqs[wrong]} instead of ${startSeq + 1 + wrong}`);
    }
  });

  const delays = fans.flatMap((fan) => fan.delays).sort((a, b) => a - b);
  const late = delays.filter((delay) => delay > MAX_DELAY_MS).length;
  if (late > 0) problems.push(`${late} balls took more than ${MAX_DELAY_MS} ms`);

  const times = fans.at(-1)!.ballTimes;
  const longestGap = Math.max(...times.slice(1).map((time, index) => time - times[index]));
  if (longestGap > MAX_BALL_GAP_MS) problems.push(`${longestGap} ms passed between two balls`);

  console.log(`Balls bowled: ${lastSeq - startSeq}, longest gap ${longestGap} ms`);
  console.log(
    `Delay over ${delays.length} deliveries: middle ${percentile(delays, 50)} ms, ` +
      `95th percentile ${percentile(delays, 95)} ms, slowest ${percentile(delays, 100)} ms`,
  );
  console.log(`${FANS_WHO_DROP} fans dropped for ${SECONDS_AWAY} s and came back`);
} finally {
  localServer?.kill('SIGTERM');
}

if (problems.length > 0) {
  problems.forEach((problem) => console.error(`FAILED: ${problem}`));
  process.exit(1);
}
console.log('PASSED: every fan got every ball, in order, within 1 second');
