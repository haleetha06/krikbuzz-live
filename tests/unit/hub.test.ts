import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';
import { expect, it } from 'vitest';
import type { BallMessage, ServerMessage } from '../../shared/messages.ts';
import type { BallStore } from '../../server/src/db/balls.ts';
import { MatchHub } from '../../server/src/realtime/hub.ts';

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  readonly seqs: number[] = [];

  send(text: string) {
    const message = JSON.parse(text) as ServerMessage;
    if (message.type === 'ball') this.seqs.push(message.seq);
  }

  terminate() {
    this.readyState = 3;
    this.emit('close');
  }
}

const ball = (seq: number) => ({ type: 'ball', seq }) as BallMessage;

function hubWithBalls(count: number): MatchHub {
  const hub = new MatchHub({ id: 'demo', name: 'Demo' }, {} as BallStore);
  for (let seq = 1; seq <= count; seq++) hub.publish(ball(seq));
  return hub;
}

it('does not repeat a ball to a fan who is ahead of this copy of the server', async () => {
  const hub = hubWithBalls(10);
  const fan = new FakeSocket();
  await hub.connect(fan as unknown as WebSocket, 11); // They saw ball 11 on the old copy.
  hub.publish(ball(11));
  hub.publish(ball(12));
  expect(fan.seqs).toEqual([12]);
});

it('cuts off a fan whose phone has stopped taking messages, and keeps the others live', async () => {
  const hub = hubWithBalls(10);
  const slow = new FakeSocket();
  const quick = new FakeSocket();
  await hub.connect(slow as unknown as WebSocket, 10);
  await hub.connect(quick as unknown as WebSocket, 10);
  slow.bufferedAmount = 5_000_000;
  hub.publish(ball(11));
  hub.publish(ball(12));
  expect(slow.readyState).toBe(3);
  expect(quick.seqs).toEqual([11, 12]);
});
