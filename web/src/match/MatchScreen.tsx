import * as Tabs from '@radix-ui/react-tabs';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import { toast, Toaster } from 'sonner';
import { useSession } from '../account/session.tsx';
import { ErrorBoundary, PartProblem } from '../ErrorBoundary.tsx';
import { EVERYONE } from '../tabs/chatPlace.ts';
import { LoadProblem } from '../tabs/LoadProblem.tsx';
import { SoundButton } from '../sound/SoundButton.tsx';
import { useSound } from '../sound/useSound.ts';
import { cheeringFor, teamsOf } from '../team/choice.ts';
import { reactionTo, resultToShow } from '../team/mood.ts';
import { ResultCard } from '../team/ResultCard.tsx';
import { TeamPicker } from '../team/TeamPicker.tsx';
import { TeamPrompt } from '../team/TeamPrompt.tsx';
import { useTeam } from '../team/TeamProvider.tsx';
import { AdBreak } from '../ad/AdBreak.tsx';
import { useAdBreak } from '../ad/useAdBreak.ts';
import { AdminControls } from './AdminControls.tsx';
import { Board } from './Board.tsx';
import { Feed } from './Feed.tsx';
import { useAlerts } from './useAlerts.ts';
import { useIsWide } from './useIsWide.ts';
import { useMatch } from './useMatch.ts';
import { usePredictions } from './usePredictions.ts';

// These load after the score, when a fan opens them.
const PredictTab = lazy(() => import('../tabs/PredictTab.tsx'));
const LeadersTab = lazy(() => import('../tabs/LeadersTab.tsx'));
const ChatTab = lazy(() => import('../tabs/ChatTab.tsx'));
const AskTab = lazy(() => import('../tabs/AskTab.tsx'));

const TABS = { live: 'Live', predict: 'Predict', leaders: 'Leaders', chat: 'Chat', ask: 'Ask' };
type Tab = keyof typeof TABS;

const BROKEN_PART = <PartProblem text="This part isn’t working, but the score still is." />;

/** Above the tabs, and nearly as wide as the phone. */
const TOAST_OFFSET = { bottom: 72, left: 12, right: 12 };

/**
 * The arrow keys open the tab they reach. A message that closes also gives the focus back to the
 * tab it came from, and that must not open the old tab again.
 */
function keepTab(event: FocusEvent) {
  const from = event.relatedTarget;
  if (!(from instanceof Element && from.role === 'tab')) event.preventDefault();
}

export function MatchScreen({ matchId }: { matchId: string }) {
  const { user, askToLogIn, logOut } = useSession();
  const live = useMatch(matchId);
  const { lastBall, balls, failed, missed, liveCount, isLive, isSaved } = live;
  const { choice } = useTeam();
  const isWide = useIsWide();
  const [chosenTab, setTab] = useState<Tab>('live');
  const [closedResult, setClosedResult] = useState(0);
  /** Kept here, so a fan who looks at another tab comes back to the same chat room. */
  const [chatPlace, setChatPlace] = useState(EVERYONE);
  const openPredict = useCallback(() => setTab('predict'), []);

  const cheering = cheeringFor(choice, lastBall);
  // An old score saved on the phone is no reason to celebrate.
  const reaction = useMemo(
    () => (lastBall && cheering && !isSaved ? reactionTo(lastBall, cheering) : null),
    [lastBall, cheering, isSaved],
  );
  const sound = useSound(lastBall, reaction);
  const spoken = useAlerts(lastBall, reaction);
  const isLost = liveCount > 0 && !isLive;
  const note = useScreenReaderNote(user?.name, isLost);
  const ended = balls && !isSaved ? resultToShow(balls, choice) : null;
  const result = ended?.last.run === closedResult ? null : ended;
  // On a laptop the feed is always on the left, so it needs no tab.
  const tab = isWide && chosenTab === 'live' ? 'predict' : chosenTab;
  const wonRun = result?.isWin ? result.last.run : null;
  // The card is above the feed, so a fan on another tab is told about it.
  useEffect(() => {
    if (wonRun === null || isWide || tab === 'live') return;
    toast('Hurray! Your win card is ready', { action: { label: 'See it', onClick: () => setTab('live') } });
  }, [wonRun]); // Once for each win, and not again when the tab changes.
  const predictions = usePredictions(matchId, live, tab === 'predict' ? null : openPredict);
  const tabs = Object.entries(TABS).filter(([value]) => !isWide || value !== 'live');
  // Only on the Live tab, so an ad never interrupts a prediction, a message or a question. A wide
  // screen always has one of those open beside the feed, so there it plays only when asked for.
  const ad = useAdBreak(lastBall, tab === 'live' && !isSaved);

  const feed = (
    <ErrorBoundary fallback={BROKEN_PART}>
      {user?.role === 'admin' && <AdminControls matchId={matchId} />}
      {balls && result ? (
        <ErrorBoundary key={`${result.last.seq} ${result.team}`} fallback={null}>
          <ResultCard
            balls={balls}
            last={result.last}
            team={result.team}
            onClose={() => setClosedResult(result.last.run)}
          />
        </ErrorBoundary>
      ) : (
        lastBall && !cheering && !isSaved && <TeamPrompt ball={lastBall} />
      )}
      {failed ? (
        <LoadProblem what="the match" onRetry={live.retry} />
      ) : (
        <Feed
          balls={balls}
          missed={missed}
          onDismissMissed={live.dismissMissed}
          onPlayAd={isSaved ? null : ad.start}
        />
      )}
    </ErrorBoundary>
  );

  return (
    <Tabs.Root
      className="screen"
      data-team={cheering ?? undefined}
      value={tab}
      onValueChange={(value) => setTab(value as Tab)}
    >
      <header>
        <h1>Krikbuzz Live</h1>
        <span className="simulation">Live simulation</span>
        <SoundButton isOn={sound.isOn} onToggle={sound.toggle} />
        <ErrorBoundary fallback={null}>
          <TeamPicker cheering={cheering} playing={lastBall ? teamsOf(lastBall) : []} />
        </ErrorBoundary>
        <button type="button" onClick={user ? logOut : askToLogIn}>
          {user ? 'Log out' : 'Log in'}
        </button>
      </header>

      <main>
        <Board ball={lastBall} balls={balls} isLost={isLost} isSaved={isSaved} reaction={reaction} />
        <p className="sr-only" aria-live="polite">{spoken}</p>
        <p className="sr-only" role="status">{note}</p>
        {isWide && <div className="feed-column" tabIndex={0}>{feed}</div>}
        <Tabs.Content className="panel" value={tab}>
          {/* The key gives the next tab a fresh start after one breaks. */}
          <ErrorBoundary key={tab} fallback={BROKEN_PART}>
            <Suspense fallback={<p role="status" className="quiet">Loading…</p>}>
              {tab === 'live' && feed}
              {tab === 'predict' &&
                (isSaved ? (
                  <p className="quiet">You can predict again when you are back online.</p>
                ) : lastBall ? (
                  <PredictTab lastBall={lastBall} balls={balls ?? []} isLost={isLost} {...predictions} />
                ) : (
                  <p className="quiet">Predictions open when the match has loaded.</p>
                ))}
              {tab === 'leaders' && <LeadersTab matchId={matchId} live={live} />}
              {tab === 'chat' && (
                <ChatTab matchId={matchId} live={live} place={chatPlace} onPlace={setChatPlace} />
              )}
              {tab === 'ask' && <AskTab matchId={matchId} />}
            </Suspense>
          </ErrorBoundary>
        </Tabs.Content>

        <Tabs.List className="tabs" aria-label="Match">
          {tabs.map(([value, label]) => (
            <Tabs.Trigger key={value} value={value} onFocus={keepTab}>{label}</Tabs.Trigger>
          ))}
        </Tabs.List>
      </main>
      <Toaster position="bottom-center" duration={3500} offset={72} mobileOffset={TOAST_OFFSET} />
      {ad.isOn && lastBall && !isSaved && (
        <ErrorBoundary fallback={null}>
          <AdBreak
            ball={lastBall}
            balls={balls}
            isLost={isLost}
            reaction={reaction}
            spoken={spoken}
            player={sound.player}
            onClose={ad.stop}
          />
        </ErrorBoundary>
      )}
    </Tabs.Root>
  );
}

/**
 * What a screen reader should say when the fan logs in, or the live feed drops and comes back.
 * The board shows these, but a message that appears with its own new element is often not read.
 */
function useScreenReaderNote(name: string | undefined, isLost: boolean): string {
  const [note, setNote] = useState('');
  const before = useRef({ name, isLost });
  useEffect(() => {
    const was = before.current;
    before.current = { name, isLost };
    if (name && name !== was.name) setNote(`Logged in as ${name}.`);
    else if (isLost && !was.isLost) setNote('Connection lost. The score may be old. Reconnecting.');
    else if (!isLost && was.isLost) setNote('Back live.');
  }, [name, isLost]);
  return note;
}
