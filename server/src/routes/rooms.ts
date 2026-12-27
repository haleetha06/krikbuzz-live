// Chat rooms: make one, join with its code or with a team, leave, and chat with its members.
import { Router } from 'express';
import { z } from 'zod';
import type {
  ChatDeletedResponse,
  RoomChatResponse,
  RoomHistoryResponse,
  RoomResponse,
  RoomsResponse,
} from '../../../shared/api.ts';
import { currentUser } from '../auth/middleware.ts';
import { ChatLimit } from '../chat/chatLimit.ts';
import { refuseIfTooFast, typedText, type MessageCheck } from '../chat/messageCheck.ts';
import { readRoomCode } from '../chat/roomCode.ts';
import { hasAbusiveWords } from '../chat/wordCheck.ts';
import { isRoomId, type RoomStore } from '../db/rooms.ts';
import { HttpError } from '../httpError.ts';
import type { RoomHub } from '../realtime/roomHub.ts';
import { TEAMS } from '../sim/teams.ts';
import { validate } from '../validate.ts';
import { messageParams } from './chat.ts';

const HISTORY = 50;
/** Keeps the list of rooms short enough to use on a phone. */
const MAX_ROOMS = 20;
/** The same answer whether the room exists or not, so ids can't be tried out. */
const NOT_A_MEMBER = 'You are not in this room';

const createSchema = z.object({ name: typedText('a name for the room', 30) });
const joinSchema = z.union(
  [
    z.object({ code: z.string().max(30).transform(readRoomCode).pipe(z.string().min(1)) }),
    z.object({ team: z.enum(TEAMS.map(({ name }) => name)) }),
  ],
  'Type the code of the room',
);

interface RoomRoutesOptions {
  rooms: RoomStore;
  roomHub: RoomHub;
  check: MessageCheck;
}

/** Everything here needs a login, which app.ts has already checked. */
export function roomRoutes({ rooms, roomHub, check }: RoomRoutesOptions): Router {
  const router = Router();
  const createLimit = new ChatLimit(5, 10 * 60_000);
  /** Slows down guessing codes. */
  const joinLimit = new ChatLimit(10, 60_000);

  router.get('/', async (_req, res) => {
    const body: RoomsResponse = { rooms: await rooms.forUser(currentUser(res).id) };
    res.json(body);
  });

  router.post('/', async (req, res) => {
    const { name } = validate(createSchema, req.body);
    // Sign-up names get the same check. The AI is kept for messages, to save its free quota.
    if (hasAbusiveWords(name)) throw new HttpError(422, 'Choose a different name for the room');
    const { id } = currentUser(res);
    await refuseIfFull(id);
    refuseIfTooFast(createLimit, res, 'You can make 5 rooms in 10 minutes.');
    const body: RoomResponse = { room: await rooms.create(name, id) };
    res.status(201).json(body);
  });

  router.post('/join', async (req, res) => {
    const by = validate(joinSchema, req.body);
    const { id } = currentUser(res);
    // First, so that a flood of tries does not reach the database.
    refuseIfTooFast(joinLimit, res, 'You can try 10 codes in a minute.');
    await refuseIfFull(id);
    const room = await rooms.join(by, id);
    if (!room) throw new HttpError(404, 'No room has this code. Check it and try again.');
    const body: RoomResponse = { room };
    res.json(body);
  });

  router.post('/:id/leave', async (req, res) => {
    const roomId = readRoomId(req.params.id);
    const user = currentUser(res);
    const left = await rooms.leave(roomId, user);
    roomHub.remove(roomId, user.id);
    if (left) roomHub.send({ type: 'room-chat', message: left.note, members: left.members });
    res.json({ left: true });
  });

  router.get('/:id/chat', async (req, res) => {
    const roomId = await requireMember(req.params.id, currentUser(res).id);
    const body: RoomHistoryResponse = { messages: await rooms.newest(roomId, HISTORY) };
    res.json(body);
  });

  router.post('/:id/chat', async (req, res) => {
    const user = currentUser(res);
    // Before the message check, so a stranger's text never reaches the AI.
    const roomId = await requireMember(req.params.id, user.id);
    const text = await check.read(req.body, res);
    // Checks again while saving, because the fan may have left during the AI check.
    const message = await rooms.addMessage(roomId, user, text);
    if (!message) throw new HttpError(403, NOT_A_MEMBER);
    roomHub.send({ type: 'room-chat', message });
    const body: RoomChatResponse = { message };
    res.status(201).json(body);
  });

  // Only the writer. Rooms are private, so the admin has no way in here.
  router.delete('/:id/chat/:messageId', async (req, res) => {
    const { id } = currentUser(res);
    const roomId = await requireMember(req.params.id, id);
    const { messageId } = validate(messageParams, req.params);
    if (!(await rooms.deleteMessage(roomId, id, messageId))) {
      throw new HttpError(404, 'You have no such message in this room');
    }
    roomHub.send({ type: 'room-chat-deleted', roomId, id: messageId });
    const body: ChatDeletedResponse = { deleted: messageId };
    res.json(body);
  });

  async function requireMember(id: string, userId: string): Promise<string> {
    const roomId = readRoomId(id);
    if (!(await rooms.isMember(roomId, userId))) throw new HttpError(403, NOT_A_MEMBER);
    return roomId;
  }

  async function refuseIfFull(userId: string): Promise<void> {
    if ((await rooms.forUser(userId)).length < MAX_ROOMS) return;
    throw new HttpError(409, `You are in ${MAX_ROOMS} rooms. Leave one first.`);
  }

  return router;
}

function readRoomId(id: string): string {
  if (!isRoomId(id)) throw new HttpError(403, NOT_A_MEMBER);
  return id;
}
