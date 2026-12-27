// The checks every chat message goes through, in the public chat and in rooms alike.
import type { Response } from 'express';
import { z } from 'zod';
import type { Gemini } from '../ai/gemini.ts';
import { currentUser } from '../auth/middleware.ts';
import { HttpError } from '../httpError.ts';
import { validate } from '../validate.ts';
import { ChatLimit } from './chatLimit.ts';
import { aiFindsAbuse } from './moderation.ts';
import { hasAbusiveWords } from './wordCheck.ts';

const BLOCKED = 'This message was blocked because it looks abusive. Please keep the chat friendly.';

/** Text a fan typed, on one line. `what` names it in the error, such as "a message". */
export function typedText(what: string, max: number) {
  return z
    .string(`Write ${what}`)
    // Line breaks and other control characters become spaces.
    .transform((text) => text.replace(/\p{Cc}+/gu, ' ').trim())
    .pipe(
      z
        .string()
        .regex(/[\p{L}\p{N}\p{P}\p{S}]/u, `Write ${what}`) // Something that can be seen.
        .max(max, `Use at most ${max} characters`),
    );
}

const chatSchema = z.object({ text: typedText('a message', 300) });

/** One for the whole server, so a fan's 5 messages count across the public chat and every room. */
export class MessageCheck {
  private readonly limit = new ChatLimit();
  private readonly gemini: Gemini | undefined;

  /** Without an AI key, the word list works alone. */
  constructor(gemini?: Gemini) {
    this.gemini = gemini;
  }

  /** Returns the text to save, or answers 400, 422 or 429. */
  async read(body: unknown, res: Response): Promise<string> {
    const { text } = validate(chatSchema, body);
    if (hasAbusiveWords(text)) throw new HttpError(422, BLOCKED);
    // Before the AI check, so one fan cannot use up the free AI quota.
    refuseIfTooFast(this.limit, res, 'You can send 5 messages in 10 seconds.');
    if (await aiFindsAbuse(this.gemini, text)) throw new HttpError(422, BLOCKED);
    return text;
  }
}

/** Answers 429 when this fan has reached the limit. */
export function refuseIfTooFast(limit: ChatLimit, res: Response, rule: string): void {
  const waitMs = limit.waitMs(currentUser(res).id);
  if (waitMs === 0) return;
  const seconds = Math.ceil(waitMs / 1_000);
  res.set('Retry-After', String(seconds));
  throw new HttpError(429, `${rule} Try again in ${seconds} s.`);
}
