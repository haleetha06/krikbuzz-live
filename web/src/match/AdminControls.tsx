import { useState } from 'react';
import { toast } from 'sonner';
import type { SimulateResponse } from '../../../shared/api.ts';
import { useSession } from '../account/session.tsx';
import { errorText } from '../api.ts';

/** Only shown to an admin. The server refuses anyone else, whatever the page shows. */
export function AdminControls({ matchId }: { matchId: string }) {
  const { callAsFan } = useSession();
  const [isPlaying, setIsPlaying] = useState(false);

  async function play(balls: number) {
    setIsPlaying(true);
    try {
      await callAsFan<SimulateResponse>(`/api/matches/${matchId}/simulate`, { balls });
    } catch (error) {
      toast.error(errorText(error));
    }
    setIsPlaying(false);
  }

  return (
    <p className="admin">
      <span>Admin: play now</span>
      <button type="button" disabled={isPlaying} onClick={() => play(1)}>1 ball</button>
      <button type="button" disabled={isPlaying} onClick={() => play(6)}>6 balls</button>
    </p>
  );
}
