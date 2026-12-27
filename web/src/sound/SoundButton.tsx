/** Turns the match sounds on and off. */
export function SoundButton({ isOn, onToggle }: { isOn: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="sound-button"
      aria-label="Match sounds"
      aria-pressed={isOn}
      onClick={onToggle}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path className="speaker" d="M4 9.5H7.5L12 5.5V18.5L7.5 14.5H4Z" />
        {isOn ? (
          <path d="M15.5 9A4.5 4.5 0 0 1 15.5 15M18 6.5A8 8 0 0 1 18 17.5" />
        ) : (
          <path d="M16 9.5L21 14.5M21 9.5L16 14.5" />
        )}
      </svg>
    </button>
  );
}
