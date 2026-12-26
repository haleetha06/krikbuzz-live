// Passwords are never stored. We store a scrypt hash, which cannot be turned back into one.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { HttpError } from '../httpError.ts';

const HASH_BYTES = 32;
const MAX_WAITING = 200;

/** Checked when an email is unknown, so that takes as long as a wrong password does. */
const NOBODY = `scrypt$${'00'.repeat(16)}$${'00'.repeat(HASH_BYTES)}`;

let waiting = 0;
let lastJob: Promise<unknown> = Promise.resolve();

/**
 * scrypt is slow on purpose. Hashing one password at a time means many people logging in
 * together wait for each other, instead of taking the processor away from the live feed.
 */
function hash(password: string, salt: Buffer): Promise<Buffer> {
  if (waiting >= MAX_WAITING) throw new HttpError(503, 'Too many people are logging in. Try again.');
  waiting += 1;
  const result = lastJob.then(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        scrypt(password, salt, HASH_BYTES, (error, key) => (error ? reject(error) : resolve(key)));
      }),
  );
  lastJob = result.catch(() => undefined).finally(() => (waiting -= 1));
  return result;
}

export async function hashPassword(password: string): Promise<string> {
  // A random salt gives two people with the same password different hashes.
  const salt = randomBytes(16);
  const key = await hash(password, salt);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function passwordMatches(
  password: string,
  stored: string | undefined,
): Promise<boolean> {
  const [, salt, expected] = (stored ?? NOBODY).split('$');
  const key = await hash(password, Buffer.from(salt, 'hex'));
  // An ordinary comparison stops at the first difference, and its timing gives hints.
  return timingSafeEqual(key, Buffer.from(expected, 'hex')) && stored !== undefined;
}
