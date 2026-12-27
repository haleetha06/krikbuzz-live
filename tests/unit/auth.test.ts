import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { LoginLimit } from '../../server/src/auth/loginLimit.ts';
import { hashPassword, passwordMatches } from '../../server/src/auth/passwords.ts';
import { Tokens } from '../../server/src/auth/tokens.ts';

const SECRET = 'only-for-tests-not-a-real-secret-0000';

describe('passwords', () => {
  it('match only the right password', async () => {
    const stored = await hashPassword('cover-drive');
    expect(stored).not.toContain('cover-drive');
    expect(await passwordMatches('cover-drive', stored)).toBe(true);
    expect(await passwordMatches('square-cut', stored)).toBe(false);
  });

  it('get a different hash each time', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
  });

  it('never match for an unknown account', async () => {
    expect(await passwordMatches('anything', undefined)).toBe(false);
  });
});

describe('tokens', () => {
  const tokens = new Tokens(SECRET);

  it('give back the user they were made for', () => {
    expect(tokens.read(tokens.create('user-1'))).toEqual({
      userId: 'user-1', version: 0, expiresAt: expect.any(Number),
    });
  });

  it('last 7 days', () => {
    const week = 7 * 24 * 60 * 60 * 1_000;
    const { expiresAt } = tokens.read(tokens.create('user-1'))!;
    expect(Math.abs(expiresAt - Date.now() - week)).toBeLessThan(2_000);
  });

  it('are refused when fake, unsigned or expired', () => {
    const other = new Tokens('another-secret-that-is-long-enough-00');
    const unsigned = jwt.sign({}, '', { algorithm: 'none', subject: 'user-1' });
    const expired = jwt.sign({}, SECRET, { subject: 'user-1', expiresIn: -1 });
    for (const bad of [other.create('user-1'), unsigned, expired, 'nonsense', '']) {
      expect(tokens.read(bad)).toBeNull();
    }
  });

  it('need a long secret', () => {
    expect(() => new Tokens('short')).toThrow('JWT_SECRET');
  });
});

describe('login limit', () => {
  const wrongPasswords = (limit: LoginLimit, count: number) => {
    for (let i = 0; i < count; i++) limit.recordWrong('a@example.com', 0);
  };

  it('blocks one email after 10 wrong passwords, and forgets after 15 minutes', () => {
    const limit = new LoginLimit();
    wrongPasswords(limit, 9);
    expect(limit.isBlocked('a@example.com', 0)).toBe(false);
    wrongPasswords(limit, 1);
    expect(limit.isBlocked('a@example.com', 0)).toBe(true);
    expect(limit.isBlocked('b@example.com', 0)).toBe(false);
    expect(limit.isBlocked('a@example.com', 15 * 60 * 1_000)).toBe(false);
  });

  it('starts again after a correct password', () => {
    const limit = new LoginLimit();
    wrongPasswords(limit, 9);
    limit.clear('a@example.com');
    wrongPasswords(limit, 9);
    expect(limit.isBlocked('a@example.com', 0)).toBe(false);
  });
});
