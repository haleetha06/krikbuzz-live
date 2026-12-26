import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatHistoryResponse, ChatResponse } from '../../../shared/api.ts';
import type { ChatMessage } from '../../../shared/messages.ts';
import { useSession } from '../account/session.tsx';
import { callApi, errorText } from '../api.ts';
import type { LiveMatch } from '../match/useMatch.ts';
import { LoadProblem } from './LoadProblem.tsx';

const MAX_LENGTH = 300;
const MESSAGES_TO_KEEP = 200;

interface Props {
  matchId: string;
  live: LiveMatch;
}

/** Joins two lists without repeats, oldest first. Our own message arrives twice. */
function merge(old: ChatMessage[], added: ChatMessage[]): ChatMessage[] {
  const byId = new Map([...old, ...added].map((message) => [message.id, message]));
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-MESSAGES_TO_KEEP);
}

export default function ChatTab({ matchId, live }: Props) {
  const { user, askToLogIn, callAsFan } = useSession();
  const { subscribe, liveCount } = live;
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(1);
  const [draft, setDraft] = useState('');
  /** The message on its way to the server, or an empty text. */
  const [sending, setSending] = useState('');
  const [problem, setProblem] = useState('');
  const path = `/api/matches/${matchId}/chat`;

  // Missed chat is not replayed, so load it again after every reconnect.
  useEffect(() => {
    let cancelled = false;
    callApi<ChatHistoryResponse>(path).then(
      (answer) => !cancelled && setMessages((old) => merge(old ?? [], answer.messages)),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [path, liveCount, attempt]);

  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'chat') setMessages((old) => merge(old ?? [], [event.message]));
      }),
    [subscribe],
  );

  // Stay at the newest message, unless the fan has scrolled up to read.
  const list = useRef<HTMLOListElement>(null);
  const isAtEnd = useRef(true);
  useEffect(() => {
    if (isAtEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, sending]);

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
      const { message } = await callAsFan<ChatResponse>(path, { text });
      setMessages((old) => merge(old ?? [], [message]));
    } catch (error) {
      setProblem(errorText(error));
      // Give the text back to fix or send again, unless a new one was started.
      setDraft((current) => current || text);
    }
    setSending('');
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
    <div className="chat">
      <ol ref={list} onScroll={noteScroll} aria-label="Fan chat" aria-live="polite" tabIndex={0}>
        {!messages && <li className="quiet">Loading the chat…</li>}
        {messages?.length === 0 && !sending && (
          <li className="quiet">Nobody has said anything yet. Start the chat.</li>
        )}
        {messages?.map((message) => (
          <li key={message.id} className={message.user.id === user?.id ? 'mine' : undefined}>
            <b>{message.user.name}</b> {message.text}
          </li>
        ))}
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
    </div>
  );
}
