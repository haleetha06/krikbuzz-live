import { SessionProvider } from './account/session.tsx';
import { ErrorBoundary, PartProblem } from './ErrorBoundary.tsx';
import { MatchScreen } from './match/MatchScreen.tsx';
import { Opening } from './opening/Opening.tsx';
import { TeamProvider } from './team/TeamProvider.tsx';

/** The match that is always on. There is only one, so the app opens straight on its score. */
const MATCH_ID = 'demo';

export function App() {
  return (
    <ErrorBoundary fallback={<PartProblem text="Something went wrong. Reload to see the score." />}>
      <TeamProvider>
        <SessionProvider>
          <ErrorBoundary fallback={null}>
            <Opening />
          </ErrorBoundary>
          <MatchScreen matchId={MATCH_ID} />
        </SessionProvider>
      </TeamProvider>
    </ErrorBoundary>
  );
}
