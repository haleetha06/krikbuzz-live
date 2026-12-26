import { SessionProvider } from './account/session.tsx';
import { MatchScreen } from './match/MatchScreen.tsx';
import { TeamProvider } from './team/TeamProvider.tsx';

/** The match that is always on. There is only one, so the app opens straight on its score. */
const MATCH_ID = 'demo';

export function App() {
  return (
    <TeamProvider>
      <SessionProvider>
        <MatchScreen matchId={MATCH_ID} />
      </SessionProvider>
    </TeamProvider>
  );
}
