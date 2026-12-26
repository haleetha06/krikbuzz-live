import type { Request } from 'express';
import { expect, it } from 'vitest';
import { addressKey } from '../../server/src/clientAddress.ts';

const request = (ip: string, cloudflare?: string) =>
  ({ ip, get: () => cloudflare }) as unknown as Request;

it('tells apart two fans who come through the same proxy', () => {
  expect(addressKey(request('10.0.0.1', '203.0.113.7'))).toBe('203.0.113.7');
  expect(addressKey(request('10.0.0.1', '203.0.113.8'))).toBe('203.0.113.8');
});

it('uses the address of the connection when the header is missing or is not an address', () => {
  expect(addressKey(request('10.0.0.1'))).toBe('10.0.0.1');
  expect(addressKey(request('10.0.0.1', 'anything'))).toBe('10.0.0.1');
});

it('counts one home with many IPv6 addresses as one', () => {
  const [one, two] = ['2001:db8:1:1::1', '2001:db8:1:1::2'].map((ip) => addressKey(request('10.0.0.1', ip)));
  expect(one).toBe(two);
});
