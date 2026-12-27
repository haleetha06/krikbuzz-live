import { useState } from 'react';
import { toast } from 'sonner';
import type { Room } from '../../../shared/api.ts';

interface Props {
  room: Room;
  onLeave(): Promise<void>;
}

/** Above a room's messages: who is in it, its code, and the way out. */
export function RoomBar({ room, onLeave }: Props) {
  const [isAsking, setIsAsking] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  async function invite() {
    const text = `Join my room "${room.name}" on Krikbuzz Live. Open Chat, tap + Room and type ${room.code}. ${location.origin}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast('Invite copied. Paste it to your friends.');
      }
    } catch (error) {
      // Closing the share sheet is not a problem.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      toast(`Tell your friends this code: ${room.code}`);
    }
  }

  async function leave() {
    setIsLeaving(true);
    await onLeave();
    setIsLeaving(false); // Only seen if it failed. Otherwise the room has closed.
  }

  if (isAsking) {
    return (
      <div className="room-bar" role="group" aria-label="Leave this room?">
        <p>Leave this room?</p>
        <button type="button" disabled={isLeaving} onClick={leave}>Leave</button>
        <button type="button" autoFocus onClick={() => setIsAsking(false)}>Stay</button>
      </div>
    );
  }
  return (
    <div className="room-bar">
      <p>
        {room.code && <b><span className="sr-only">Room code </span>{room.code}</b>}{' '}
        <span className="quiet">{room.members === 1 ? '1 member' : `${room.members} members`}</span>
      </p>
      {room.code && <button type="button" onClick={invite}>Invite</button>}
      <button type="button" onClick={() => setIsAsking(true)}>Leave</button>
    </div>
  );
}
