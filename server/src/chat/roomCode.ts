import { randomInt } from 'node:crypto';

/** No vowels, so a code never spells a word, and no letters or digits that look alike (I/1, O/0). */
const LETTERS = 'BCDFGHJKMNPQRSTVWXZ23456789';
const LENGTH = 6;

/** One of 387 million codes, from the secure random numbers, so the next one can't be guessed. */
export function newRoomCode(): string {
  return Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join('');
}

/** Accepts a code the way people type it: "bcd 234" and "BCD-234" are both BCD234. */
export function readRoomCode(typed: string): string {
  return typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
