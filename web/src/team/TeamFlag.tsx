/** A small flag in the colour of the team around it. */
export function TeamFlag() {
  return (
    <svg className="team-flag" viewBox="0 0 24 24" aria-hidden="true">
      <path className="cloth" d="M6 4 Q10 2 13.5 4 T21 4 V13 Q17 15 13.5 13 T6 13 Z" />
      <path className="pole" d="M5 3 V22" />
    </svg>
  );
}
