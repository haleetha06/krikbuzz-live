import { expect, it } from 'vitest';
import { parseSince } from '../../server/src/engine/since.ts';

it('reads since as a whole number, with 0 when it is missing', () => {
  expect(parseSince(undefined)).toBe(0);
  expect(parseSince('0')).toBe(0);
  expect(parseSince('1042')).toBe(1042);
});

it('refuses anything else', () => {
  for (const value of ['', '-1', '1.5', 'abc', '1e3', '99999999999999999999', ['1', '2']]) {
    expect(parseSince(value)).toBeNull();
  }
});
