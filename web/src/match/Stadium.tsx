/** The ground at night, drawn behind the score: one floodlight and one stand on each side. */
export function Stadium() {
  return (
    <div className="stadium" aria-hidden="true">
      <Side />
      <Side />
    </div>
  );
}

const LAMP_ROWS = [0, 1, 2];
const LAMP_COLUMNS = [0, 1, 2, 3];
/** Where phones flash in the crowd at a big moment. */
const FLASHES = [[14, 92], [34, 100], [58, 98], [76, 112], [98, 116], [44, 116]];

/** The left side. The style sheet mirrors the second one. */
function Side() {
  return (
    <svg viewBox="0 0 200 160">
      <defs>
        <pattern id="crowd" width="7" height="6" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="1" />
          <circle cx="5" cy="4.5" r="0.7" />
        </pattern>
      </defs>
      {/* The mast and its lamps, which take the colour of the moment. */}
      <path className="mast" d="M31 40 L27 130 M41 40 L45 130 M31 60 L42 80 L29 100 M41 60 L30 80 L44 100" />
      <g className="lamps" transform="rotate(8 36 26)">
        {LAMP_ROWS.map((row) =>
          LAMP_COLUMNS.map((column) => (
            <circle key={`${row}-${column}`} cx={18 + column * 12} cy={14 + row * 11} r="4.2" />
          )),
        )}
      </g>
      {/* The stand curves away towards the middle of the ground. */}
      <path className="stand" d="M0 78 Q90 92 200 146 L200 160 L0 160 Z" />
      <path className="crowd" d="M0 84 Q90 98 200 150 L200 160 L0 160 Z" fill="url(#crowd)" />
      {FLASHES.map(([x, y]) => (
        <circle key={x} className="flash" cx={x} cy={y} r="1.8" />
      ))}
      <path className="roof" d="M0 78 Q90 92 200 146" />
    </svg>
  );
}
