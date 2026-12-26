import * as Tabs from '@radix-ui/react-tabs';
import { lazy, Suspense, useState } from 'react';
import { Toaster } from 'sonner';
import { useSession } from '../account/session.tsx';
import { LoadProblem } from '../tabs/LoadProblem.tsx';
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

export function MatchScreen({ matchId }: { matchId: string }) {
  const { user, askToLogIn, logOut } = useSession();
  const live = useMatch(matchId);
  const predictions = usePredictions(matchId, live);
  const spoken = useAlerts(live.lastBall);
  const isWide = useIsWide();
  const [chosenTab, setTab] = useState<Tab>('live');

  const { lastBall, balls, failed, missed, liveCount, isLive, isSaved } = live;
  // On a laptop the feed is always on the left, so it needs no tab.
  const tab = isWide && chosenTab === 'live' ? 'predict' : chosenTab;
  const tabs = Object.entries(TABS).filter(([value]) => !isWide || value !== 'live');

  const feed = (
    <>
      {user?.role === 'admin' && <AdminControls matchId={matchId} />}
      {failed ? (
        <LoadProblem what="the match" onRetry={live.retry} />
      ) : (
        <Feed balls={balls} missed={missed} onDismissMissed={live.dismissMissed} />
      )}
    </>
  );

  return (
    <Tabs.Root className="screen" value={tab} onValueChange={(value) => setTab(value as Tab)}>
      <header>
        <h1>Krikbuzz Live</h1>
        <span className="simulation">Live simulation</span>
        <button type="button" onClick={user ? logOut : askToLogIn}>
          {user ? 'Log out' : 'Log in'}
        </button>
      </header>

      <main>
        <Board ball={lastBall} balls={balls} isLost={liveCount > 0 && !isLive} isSaved={isSaved} />
        <p className="sr-only" aria-live="polite">{spoken}</p>
        {isWide && <div className="feed-column" tabIndex={0}>{feed}</div>}
        <Tabs.Content className="panel" value={tab}>
          <Suspense fallback={<p role="status" className="quiet">Loading…</p>}>
            {tab === 'live' && feed}
            {tab === 'predict' &&
              (isSaved ? (
                <p className="quiet">You can predict again when you are back online.</p>
              ) : lastBall ? (
                <PredictTab lastBall={lastBall} balls={balls ?? []} {...predictions} />
              ) : (
                <p className="quiet">Predictions open when the match has loaded.</p>
              ))}
            {tab === 'leaders' && <LeadersTab matchId={matchId} live={live} />}
            {tab === 'chat' && <ChatTab matchId={matchId} live={live} />}
            {tab === 'ask' && <AskTab matchId={matchId} />}
          </Suspense>
        </Tabs.Content>

        <Tabs.List className="tabs" aria-label="Match">
          {tabs.map(([value, label]) => (
            <Tabs.Trigger key={value} value={value}>{label}</Tabs.Trigger>
          ))}
        </Tabs.List>
      </main>
      <Toaster position="bottom-center" duration={3500} offset={72} mobileOffset={72} />
    </Tabs.Root>
  );
}
