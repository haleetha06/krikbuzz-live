import { useEffect, useRef, useState } from 'react';
import { TEAMS, type TeamName } from './choice.ts';
import { TeamFlag } from './TeamFlag.tsx';
import { useTeam } from './TeamProvider.tsx';

/** One button for each team. Used here and on the sign-up form. */
export function TeamButtons({ playing, onPick }: { playing?: TeamName[]; onPick?: () => void }) {
  const { choice, setTeam } = useTeam();
  return (
    <div className="team-buttons" role="group" aria-label="Your team">
      {TEAMS.map((name) => (
        <button
          key={name}
          type="button"
          data-team={name}
          aria-pressed={choice.team === name}
          onClick={() => {
            setTeam(name);
            onPick?.();
          }}
        >
          <TeamFlag />
          <span>
            {name}
            {playing?.includes(name) && <small> Playing now</small>}
          </span>
        </button>
      ))}
    </div>
  );
}

/** The button in the header, and the window it opens. */
export function TeamPicker({ cheering, playing }: { cheering: TeamName | null; playing: TeamName[] }) {
  const { choice, setTeam } = useTeam();
  const [isOpen, setIsOpen] = useState(false);
  const shown = cheering ?? choice.team;
  return (
    <>
      <button
        type="button"
        className="team-chip"
        data-team={shown ?? undefined}
        aria-label={shown ? `Your team: ${shown}. Change it` : 'Pick your team'}
        onClick={() => setIsOpen(true)}
      >
        <TeamFlag />
        <span>{shown ?? 'Pick your team'}</span>
      </button>
      {isOpen && (
        <TeamDialog onClose={() => setIsOpen(false)}>
          {(close) => (
            <>
              <h2 id="team-title">Your team</h2>
              <p>We celebrate with you when they do well, and cheer you up when they don’t.</p>
              <TeamButtons playing={playing} onPick={close} />
              <div className="choices">
                {choice.team && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setTeam(null);
                      close();
                    }}
                  >
                    No team
                  </button>
                )}
                <button type="button" className="text-button" onClick={close}>Close</button>
              </div>
            </>
          )}
        </TeamDialog>
      )}
    </>
  );
}

interface DialogProps {
  onClose(): void;
  children: (close: () => void) => React.ReactNode;
}

function TeamDialog({ onClose, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  // The browser's own dialog keeps the keyboard inside it, and closes on Escape.
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="auth team-dialog" aria-labelledby="team-title" onClose={onClose}>
      {children(() => dialog.current?.close())}
    </dialog>
  );
}
