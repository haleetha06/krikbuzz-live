import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MatchConnection } from '../../web/src/match/connection.ts';

/** Stands in for the browser's WebSocket, so the test decides what arrives and when. */
class FakeSocket {
  static opened: FakeSocket[] = [];
  readonly url: string;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeSocket.opened.push(this);
  }

  close() {}

  receive(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  history(lastSeq: number) {
    this.receive({ type: 'history', lastSeq });
  }

  balls(...seqs: number[]) {
    seqs.forEach((seq) => this.receive({ type: 'ball', seq }));
  }
}

let batches: number[][];
let live: boolean[];
let connection: MatchConnection;
const newest = () => FakeSocket.opened.at(-1)!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('location', { protocol: 'https:', host: 'example.com' });
  FakeSocket.opened = [];
  batches = [];
  live = [];
  connection = new MatchConnection('demo', 10, {
    onBalls: (balls) => batches.push(balls.map(({ seq }) => seq)),
    onOther: () => undefined,
    onLive: (isLive) => live.push(isLive),
  });
  connection.start();
  newest().history(10);
});

afterEach(() => {
  connection.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('asks for the balls after the last one it has', () => {
  expect(newest().url).toBe('wss://example.com/ws?matchId=demo&since=10');
  expect(live).toEqual([true]);
});

it('reconnects from the last ball, and hands over the missed ones together', () => {
  newest().balls(11, 12);
  newest().onclose?.();
  vi.advanceTimersByTime(500);

  expect(FakeSocket.opened).toHaveLength(2);
  expect(newest().url).toContain('since=12');
  newest().history(15);
  newest().balls(13, 14);
  expect(live).toEqual([true, false]);
  newest().balls(15, 16);
  expect(batches).toEqual([[11], [12], [13, 14, 15], [16]]);
  expect(live).toEqual([true, false, true]);
});

it('starts the replay again if the connection drops in the middle of it', () => {
  newest().onclose?.();
  vi.advanceTimersByTime(500);
  newest().history(13);
  newest().balls(11, 12);
  newest().onclose?.();
  vi.advanceTimersByTime(1_000);
  expect(newest().url).toContain('since=10');
  newest().history(13);
  newest().balls(11, 12, 13);
  expect(batches).toEqual([[11, 12, 13]]);
});

it('ignores a repeated ball, and reconnects when one is missing', () => {
  newest().balls(11, 11, 13);
  expect(batches).toEqual([[11]]);
  vi.advanceTimersByTime(500);
  expect(newest().url).toContain('since=11');
});

it('reconnects when the feed goes silent, as it does when a phone loses signal', () => {
  vi.advanceTimersByTime(8_000);
  expect(live).toEqual([true, false]);
  vi.advanceTimersByTime(500);
  expect(FakeSocket.opened).toHaveLength(2);
});

it('waits longer after each failure', () => {
  for (let i = 0; i < 6; i++) {
    newest().onclose?.();
    vi.advanceTimersByTime(10_000);
  }
  const before = FakeSocket.opened.length;
  newest().onclose?.();
  vi.advanceTimersByTime(4_900);
  expect(FakeSocket.opened).toHaveLength(before);
});
