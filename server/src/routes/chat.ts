import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { ChatHistoryResponse, ChatResponse } from '../../../shared/api.ts';
import type { Gemini } from '../ai/gemini.ts';
import { currentUser } from '../auth/middleware.ts';
import { ChatLimit } from '../chat/chatLimit.ts';
import { aiFindsAbuse } from '../chat/moderation.ts';
import { hasAbusiveWords } from '../chat/wordCheck.ts';
import type { ChatStore } from '../db/chat.ts';
import { HttpError } from '../httpError.ts';
import type { MatchHub } from '../realtime/hub.ts';
import { validate } from '../validate.ts';

const HISTORY = 50;
const BLOCKED = 'This message was blocked because it looks abusive. Please keep the chat friendly.';

const chatSchema = z.object({
  text: z
    .string('Write a message')
    // Line breaks and other control characters become spaces.
    .transform((text) => text.replace(/\p{Cc}+/gu, ' ').trim())
    .pipe(
      z
        .string()
        .regex(/[\p{L}\p{N}\p{P}\p{S}]/u, 'Write a message') // Something that can be seen.
        .max(300, 'Use at most 300 characters'),
    ),
});

interface ChatRoutesOptions {
  chat: ChatStore;
  hubs: Map<string, MatchHub>;
  loggedIn: RequestHandler;
  /** Left out when there is no AI key. The word list then works alone. */
  gemini?: Gemini;
}

export function chatRoutes({ chat, hubs, loggedIn, gemini }: ChatRoutesOptions): Router {
  // mergeParams passes on the :id from the address this router is mounted at.
  const router = Router({ mergeParams: true });
  const chatLimit = new ChatLimit();

  const hubFor = (matchId: string): MatchHub => {
    const hub = hubs.get(matchId);
    if (!hub) throw new HttpError(404, 'No such match');
    return hub;
  };

  // Guests can read the chat, so this needs no login.
  router.get<{ id: string }>('/', async (req, res) => {
    const { matchId } = hubFor(req.params.id);
    const body: ChatHistoryResponse = { messages: await chat.newest(matchId, HISTORY) };
    res.json(body);
  });

  router.post('/', loggedIn);
  router.post<{ id: string }>('/', async (req, res) => {
    const hub = hubFor(req.params.id);
    const { text } = validate(chatSchema, req.body);
    const user = currentUser(res);

    if (hasAbusiveWords(text)) throw new HttpError(422, BLOCKED);

    // Before the AI check, so one fan cannot use up the free AI quota.
    const waitMs = chatLimit.waitMs(user.id);
    if (waitMs > 0) {
      const seconds = Math.ceil(waitMs / 1_000);
      res.set('Retry-After', String(seconds));
      throw new HttpError(429, `You can send 5 messages in 10 seconds. Try again in ${seconds} s.`);
    }

    if (await aiFindsAbuse(gemini, text)) throw new HttpError(422, BLOCKED);

    const message = await chat.add(hub.matchId, user, text);
    hub.send({ type: 'chat', message });
    const body: ChatResponse = { message };
    res.status(201).json(body);
  });

  return router;
}
