import { useState, type FormEvent } from 'react';
import type { AskResponse } from '../../../shared/api.ts';
import { useSession } from '../account/session.tsx';
import { errorText } from '../api.ts';
import { useVoice } from './useVoice.ts';

const MAX_LENGTH = 300;
const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'How many runs came in the last over?',
  'Who got out last?',
  'What do they need to win?',
];

interface Exchange {
  id: number;
  question: string;
  /** Null while the answer is on its way. */
  answer: string | null;
  failed: boolean;
}

export default function AskTab({ matchId }: { matchId: string }) {
  const { user, askToLogIn, callAsFan } = useSession();
  const [draft, setDraft] = useState('');
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const isWaiting = exchanges[0]?.answer === null;
  const voice = useVoice((text) => setDraft(text.slice(0, MAX_LENGTH)));
  const isListening = voice.status === 'listening';

  async function ask(question: string) {
    if (!user) return askToLogIn();
    if (!question || isWaiting) return;
    voice.cancel();
    const id = exchanges.length;
    setDraft('');
    setExchanges([{ id, question, answer: null, failed: false }, ...exchanges]);

    let result: Pick<Exchange, 'answer' | 'failed'>;
    try {
      const path = `/api/matches/${matchId}/ask`;
      const { answer } = await callAsFan<AskResponse>(path, { question });
      result = { answer, failed: false };
    } catch (error) {
      result = { answer: errorText(error), failed: true };
    }
    setExchanges((old) => old.map((item) => (item.id === id ? { ...item, ...result } : item)));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(draft.trim());
  }

  function pressMicrophone() {
    if (!user) return askToLogIn();
    if (isListening) voice.stop();
    else voice.start();
  }

  return (
    <div className="ask">
      <h2>Ask the match</h2>
      <form onSubmit={submit} className="composer">
        <label htmlFor="question" className="sr-only">Your question</label>
        <input
          id="question"
          value={draft}
          maxLength={MAX_LENGTH}
          autoComplete="off"
          placeholder={user ? 'Ask a question' : 'Log in to ask'}
          onChange={(event) => {
            // Typing takes over, so late words can't replace what the fan types.
            voice.cancel();
            setDraft(event.target.value);
          }}
        />
        {voice.isAvailable && (
          <button
            type="button"
            className="microphone"
            aria-label={isListening ? 'Stop listening' : 'Ask by voice'}
            onClick={pressMicrophone}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {isListening ? (
                <rect x="6" y="6" width="12" height="12" rx="2" />
              ) : (
                <>
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M6 11a6 6 0 0 0 12 0M12 17v4" />
                </>
              )}
            </svg>
          </button>
        )}
        <button type="submit" className="main-button" disabled={isWaiting}>
          {user ? 'Ask' : 'Log in'}
        </button>
        <p role="alert" className="problem">{voice.problem}</p>
        <p role="status" className="voice-status">
          {isListening && 'Listening… Ask your question.'}
          {voice.status === 'heard' && 'Check the words, then press Ask.'}
        </p>
        {/* Said before the first question, then it makes room for the answers. */}
        {voice.isAvailable && voice.status === 'idle' && exchanges.length === 0 && (
          <small>
            If you speak, your browser may send the sound to its maker, such as Google or Apple, to
            turn it into text. We only get the text.
          </small>
        )}
      </form>

      {/* Above the suggestions, so the answer is on screen without scrolling. */}
      <dl aria-live="polite">
        {exchanges.map(({ id, question, answer, failed }) => (
          <div key={id}>
            <dt>{question}</dt>
            <dd className={failed ? 'problem' : undefined}>
              {answer ?? 'Checking the scorebook…'}
            </dd>
          </div>
        ))}
      </dl>

      <ul className="suggestions" aria-label="Questions to try">
        {SUGGESTIONS.map((question) => (
          <li key={question}>
            <button type="button" disabled={isWaiting} onClick={() => ask(question)}>
              {question}
            </button>
          </li>
        ))}
      </ul>

      <p className="quiet">
        Every number comes from the balls bowled in this match. Google’s AI may read your question
        to understand it, and Google may use it to improve its products.
      </p>
    </div>
  );
}
