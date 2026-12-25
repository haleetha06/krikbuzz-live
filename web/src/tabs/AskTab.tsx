import { useState, type FormEvent } from 'react';
import type { AskResponse } from '../../../shared/api.ts';
import { useSession } from '../account/session.tsx';
import { errorText } from '../api.ts';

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

  async function ask(question: string) {
    if (!user) return askToLogIn();
    if (!question || isWaiting) return;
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
          placeholder={user ? 'Ask about the score or a player' : 'Log in to ask a question'}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="main-button" disabled={isWaiting}>
          {user ? 'Ask' : 'Log in'}
        </button>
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
