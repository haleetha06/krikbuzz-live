import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import type { ChatDeletedResponse } from '../../../shared/api.ts';
import type { ChatMessage, RoomMessage } from '../../../shared/messages.ts';
import { useSession } from '../account/session.tsx';
import { ApiError, errorText } from '../api.ts';
import type { LiveMatch } from '../match/useMatch.ts';
import { DeleteMessage } from './DeleteMessage.tsx';
import { LoadProblem } from './LoadProblem.tsx';

const MAX_LENGTH = 300;
const MESSAGES_TO_KEEP = 200;

type Message = ChatMessage | RoomMessage;

interface Props {
  /** Where to read and send messages. */
  path: string;
  /** Null for the chat that everyone can read. */
  roomId: string | null;
  label: string;
  live: LiveMatch;
  /** The server says this fan is not in the room any more. */
  onRemoved?: () => void;
  /** Someone left the room, and this many members are still there. */
  onLeft?: (members: number) => void;
}

/** Only rooms answer 403, to someone who is not a member. */
function isRemoval(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

/** Joins two lists without repeats, oldest first. Our own message arrives twice. */
function merge(old: Message[], added: Message[]): Message[] {
  const byId = new Map([...old, ...added].map((message) => [message.id, message]));
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-MESSAGES_TO_KEEP);
}

/** One chat: its messages and the box to write in. Give each chat its own key. */
export function Conversation({ path, roomId, label, live, onRemoved, onLeft }: Props) {
  const { user, token, askToLogIn, callAsFan } = useSession();
  const { subscribe, liveCount, send: sendLive } = live;
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(1);
  const [draft, setDraft] = useState('');
  /** The message on its way to the server, or an empty text. */
  const [sending, setSending] = useState('');
  const [problem, setProblem] = useState('');
  /** Messages that came since we last asked for the chat, so its answer may not have them. */
  const arrived = useRef<Message[]>([]);
  /** Messages that were deleted. An answer already on its way may still have them. */
  const deleted = useRef(new Set<number>());
  /** The message this fan is being asked about. */
  const [askingId, setAskingId] = useState<number | null>(null);
  const isAsking = Boolean(user && messages?.some(({ id }) => id === askingId));

  const show = useCallback((message: Message) => {
    if (deleted.current.has(message.id)) return;
    arrived.current.push(message);
    setMessages((old) => merge(old ?? [], [message]));
  }, []);

  const hide = useCallback((id: number) => {
    deleted.current.add(id);
    setMessages((old) => old && old.filter((message) => message.id !== id));
  }, []);

  // Opens the room on the live connection, again after every reconnect.
  useEffect(() => {
    if (!roomId || !token) return;
    sendLive({ type: 'watch-room', roomId, token });
    return () => sendLive({ type: 'watch-room', roomId: null });
  }, [roomId, token, liveCount, sendLive]);

  // Missed chat is not replayed, so load it again after every reconnect. The answer replaces the
  // old list, because a message can also have been deleted while we were away.
  useEffect(() => {
    let cancelled = false;
    arrived.current = [];
    callAsFan<{ messages: Message[] }>(path).then(
      (answer) => {
        if (cancelled) return;
        const all = merge(answer.messages, arrived.current);
        setMessages(all.filter(({ id }) => !deleted.current.has(id)));
      },
      (error: unknown) => {
        if (cancelled) return;
        if (isRemoval(error)) onRemoved?.();
        else setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [path, liveCount, attempt, callAsFan, onRemoved]);

  useEffect(
    () =>
      subscribe((event) => {
        if (roomId === null) {
          if (event.type === 'chat') show(event.message);
          else if (event.type === 'chat-deleted') hide(event.id);
        } else if (event.type === 'room-chat' && event.message.roomId === roomId) {
          show(event.message);
          if (event.members !== undefined) onLeft?.(event.members);
        } else if (event.type === 'room-chat-deleted' && event.roomId === roomId) {
          hide(event.id);
        } else if (event.type === 'room-ready' && event.roomId === roomId) {
          // A message can come between loading the chat and the room opening, so load once more.
          setAttempt((old) => old + 1);
        }
      }),
    [subscribe, roomId, show, hide, onLeft],
  );

  // Stay at the newest message, unless the fan has scrolled up to read. While they are asked
  // about deleting a message, new ones must not push it away.
  const list = useRef<HTMLOListElement>(null);
  const isAtEnd = useRef(true);
  useEffect(() => {
    if (isAtEnd.current && !isAsking && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, sending, isAsking]);

  // "Please log in" is out of date once the fan has.
  // Also clears "No connection" once the live feed is back.
  useEffect(() => setProblem(''), [user, liveCount]);

  function noteScroll() {
    const { scrollTop, scrollHeight, clientHeight } = list.current!;
    isAtEnd.current = scrollHeight - scrollTop - clientHeight < 40;
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!user) return askToLogIn();
    const text = draft.trim();
    if (!text || sending) return;
    isAtEnd.current = true;
    setDraft('');
    setProblem('');
    setSending(text);
    try {
      const { message } = await callAsFan<{ message: Message }>(path, { text });
      show(message);
    } catch (error) {
      if (isRemoval(error) && onRemoved) return onRemoved();
      setProblem(errorText(error));
      // Give the text back to fix or send again, unless a new one was started.
      setDraft((current) => current || text);
    }
    setSending('');
  }

  /** Rooms are private, so there the admin can delete only their own messages, like any fan. */
  function canDelete({ user: writer }: Message): boolean {
    return writer.id === user?.id || (roomId === null && user?.role === 'admin');
  }

  function stopAsking() {
    setAskingId(null);
    list.current?.focus({ preventScroll: true }); // The button that had the focus is gone.
  }

  async function remove(id: number) {
    try {
      await callAsFan<ChatDeletedResponse>(`${path}/${id}`, undefined, 'DELETE');
      hide(id);
    } catch (error) {
      if (isRemoval(error) && onRemoved) return onRemoved();
      if (error instanceof ApiError && error.status === 404) hide(id); // Already deleted.
      else toast(errorText(error));
    }
    stopAsking();
  }

  if (!messages && failed) {
    return (
      <LoadProblem
        what="the chat"
        onRetry={() => {
          setFailed(false);
          setAttempt(attempt + 1);
        }}
      />
    );
  }

  return (
    <>
      <ol ref={list} onScroll={noteScroll} aria-label={label} aria-live="polite" tabIndex={0}>
        {!messages && <li className="quiet">Loading the chat…</li>}
        {messages?.length === 0 && !sending && (
          <li className="quiet">Nobody has said anything yet. Start the chat.</li>
        )}
        {messages?.map((message) => {
          const isMine = message.user.id === user?.id;
          if ('kind' in message && message.kind === 'left') {
            return <li key={message.id} className="note">{message.user.name} left the room</li>;
          }
          return (
            <li key={message.id} className={isMine ? 'mine' : undefined}>
              <b>{message.user.name}</b> {message.text}
              {canDelete(message) && (
                <DeleteMessage
                  label={isMine ? 'Delete my message' : `Delete message from ${message.user.name}`}
                  isAsking={message.id === askingId}
                  onAsk={() => setAskingId(message.id)}
                  onKeep={stopAsking}
                  onDelete={() => remove(message.id)}
                />
              )}
            </li>
          );
        })}
        {sending && (
          <li className="mine quiet">
            <b>{user?.name}</b> {sending} <small>Sending…</small>
          </li>
        )}
      </ol>

      <form onSubmit={send} className="composer">
        <p role="alert" className="problem">{problem}</p>
        <label htmlFor="chat-text" className="sr-only">Your message</label>
        <input
          id="chat-text"
          value={draft}
          maxLength={MAX_LENGTH}
          autoComplete="off"
          placeholder={user ? 'Say something about the match' : 'Log in to join the chat'}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="main-button" disabled={Boolean(sending)}>
          {user ? 'Send' : 'Log in'}
        </button>
        <small>
          Google’s AI may check messages for abuse, and Google may use them to improve its products.
        </small>
      </form>
    </>
  );
}
