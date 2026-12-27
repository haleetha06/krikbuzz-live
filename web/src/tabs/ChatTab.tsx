import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Room, RoomsResponse } from '../../../shared/api.ts';
import { useSession } from '../account/session.tsx';
import { errorText } from '../api.ts';
import type { LiveMatch } from '../match/useMatch.ts';
import { EVERYONE, FIND_ROOM, type ChatPlace } from './chatPlace.ts';
import { Conversation } from './Conversation.tsx';
import { FindRoom } from './FindRoom.tsx';
import { LoadProblem } from './LoadProblem.tsx';
import { RoomBar } from './RoomBar.tsx';

interface Props {
  matchId: string;
  live: LiveMatch;
  place: ChatPlace;
  onPlace(place: ChatPlace): void;
}

/** Everyone's chat, and the rooms this fan is in. */
export default function ChatTab({ matchId, live, place, onPlace }: Props) {
  const { user, callAsFan } = useSession();
  const { liveCount } = live;
  const userId = user?.id;
  /** Kept with the fan they belong to, so the next one to log in never sees them. */
  const [loaded, setLoaded] = useState<{ userId: string; rooms: Room[] } | null>(null);
  const rooms = loaded && loaded.userId === userId ? loaded.rooms : null;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(1);

  // Loads again whenever the fan moves to another chat, so the number of members stays right.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    callAsFan<RoomsResponse>('/api/rooms').then(
      (answer) => {
        if (cancelled) return;
        setLoaded({ userId, rooms: answer.rooms });
        setFailed(false);
      },
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [userId, callAsFan, liveCount, attempt, place]);

  // The chosen chat can be outside the row when a fan is in many rooms.
  const row = useRef<HTMLDivElement>(null);
  const roomCount = rooms?.length;
  useEffect(() => {
    const chosen = row.current?.querySelector('[aria-pressed="true"]');
    chosen?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [place, roomCount]);

  const forget = useCallback(
    (roomId: string) => {
      setLoaded((old) => old && { ...old, rooms: old.rooms.filter(({ id }) => id !== roomId) });
      onPlace(EVERYONE);
    },
    [onPlace],
  );
  const openRoom = rooms?.find(({ id }) => id === place);
  const openRoomId = openRoom?.id;
  const handleRemoved = useCallback(() => {
    if (!openRoomId) return;
    toast('You are not in that room any more.');
    forget(openRoomId);
  }, [openRoomId, forget]);

  /** Keeps "3 members" right when someone leaves while we watch. */
  const handleLeft = useCallback(
    (members: number) =>
      setLoaded((old) => old && {
        ...old, rooms: old.rooms.map((room) => (room.id === openRoomId ? { ...room, members } : room)),
      }),
    [openRoomId],
  );

  function enter(room: Room) {
    if (!userId) return;
    const others = (rooms ?? []).filter(({ id }) => id !== room.id);
    setLoaded({ userId, rooms: [...others, room] });
    onPlace(room.id);
  }

  async function leave(room: Room) {
    try {
      await callAsFan(`/api/rooms/${room.id}/leave`, {});
      forget(room.id);
      toast(`You left ${room.name}.`);
    } catch (error) {
      toast(errorText(error));
    }
  }

  const isFinding = place === FIND_ROOM;
  // Not everyone's chat in the meantime: a message for friends could end up there.
  const isWaiting = Boolean(user) && !rooms && !isFinding && place !== EVERYONE;
  const retry = () => {
    setFailed(false);
    setAttempt(attempt + 1);
  };
  return (
    <div className="chat">
      <div ref={row} className="rooms" role="group" aria-label="Chats">
        <button type="button" aria-pressed={!isFinding && !isWaiting && !openRoom} onClick={() => onPlace(EVERYONE)}>
          Everyone
        </button>
        {rooms?.map((room) => (
          <button
            key={room.id}
            type="button"
            data-team={room.team ?? undefined}
            aria-pressed={room === openRoom}
            onClick={() => onPlace(room.id)}
          >
            {room.name}
          </button>
        ))}
        <button type="button" aria-pressed={isFinding} onClick={() => onPlace(FIND_ROOM)}>
          + Room
        </button>
      </div>

      {isFinding ? (
        <FindRoom rooms={rooms} failed={failed} onRetry={retry} onEnter={enter} />
      ) : isWaiting ? (
        failed ? (
          <LoadProblem what="your room" onRetry={retry} />
        ) : (
          <p role="status" className="quiet">Loading your room…</p>
        )
      ) : openRoom ? (
        <>
          <RoomBar key={openRoom.id} room={openRoom} onLeave={() => leave(openRoom)} />
          <Conversation
            key={`${userId} ${openRoom.id}`}
            path={`/api/rooms/${openRoom.id}/chat`}
            roomId={openRoom.id}
            label={openRoom.name}
            live={live}
            onRemoved={handleRemoved}
            onLeft={handleLeft}
          />
        </>
      ) : (
        <Conversation
          key={EVERYONE}
          path={`/api/matches/${matchId}/chat`}
          roomId={null}
          label="Fan chat"
          live={live}
        />
      )}
    </div>
  );
}
