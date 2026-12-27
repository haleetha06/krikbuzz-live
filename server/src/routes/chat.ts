import { Router, type RequestHandler } from 'express';
import type { ChatHistoryResponse, ChatResponse } from '../../../shared/api.ts';
import { currentUser } from '../auth/middleware.ts';
import type { MessageCheck } from '../chat/messageCheck.ts';
import type { ChatStore } from '../db/chat.ts';
import { HttpError } from '../httpError.ts';
import type { MatchHub } from '../realtime/hub.ts';

const HISTORY = 50;

interface ChatRoutesOptions {
  chat: ChatStore;
  hubs: Map<string, MatchHub>;
  loggedIn: RequestHandler;
  check: MessageCheck;
}

export function chatRoutes({ chat, hubs, loggedIn, check }: ChatRoutesOptions): Router {
  // mergeParams passes on the :id from the address this router is mounted at.
  const router = Router({ mergeParams: true });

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
    const text = await check.read(req.body, res);
    const message = await chat.add(hub.matchId, currentUser(res), text);
    hub.send({ type: 'chat', message });
    const body: ChatResponse = { message };
    res.status(201).json(body);
  });

  return router;
}
