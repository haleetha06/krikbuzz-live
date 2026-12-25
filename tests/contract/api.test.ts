// Checks the API from the outside, over real HTTP, against a migrated database.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MatchesResponse } from '../../shared/api.ts';
import { createApp } from '../../server/src/app.ts';
import { createPool } from '../../server/src/db/pool.ts';

const pool = createPool();
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  // Port 0 asks the computer for any free port.
  server = createApp(pool).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

describe('GET /api/health', () => {
  it('returns exactly {"status":"ok"}', async () => {
    const response = await fetch(`${baseUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });
});

describe('GET /api/matches', () => {
  it('lists the demo match, labelled as a simulation', async () => {
    const response = await fetch(`${baseUrl}/api/matches`);
    expect(response.status).toBe(200);
    const { matches } = (await response.json()) as MatchesResponse;
    const demo = matches.find((match) => match.id === 'demo');
    expect(demo?.label).toBe('Live simulation');
    expect(demo?.lastSeq).toBeTypeOf('number');
  });
});

describe('unknown API paths', () => {
  it('answer 404 with a JSON error', async () => {
    const response = await fetch(`${baseUrl}/api/nope`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
  });
});
