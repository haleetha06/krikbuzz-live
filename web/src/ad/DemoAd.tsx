/** An ad for a brand we made up, drawn in code. It loads nothing and tracks nothing. */
export function DemoAd() {
  return (
    <div className="demo-ad">
      <svg viewBox="0 0 200 170" aria-hidden="true">
        <g className="steam">
          <path d="M78 48 q-10 -11 0 -21 t0 -21" />
          <path d="M100 42 q-10 -11 0 -21 t0 -19" />
          <path d="M122 48 q-10 -11 0 -21 t0 -21" />
        </g>
        <path className="clay" d="M54 62 H146 L132 156 Q100 166 68 156 Z" />
        <path className="clay-band" d="M57.5 86 H142.5 L140.5 99 H59.5 Z" />
        <ellipse className="clay-rim" cx="100" cy="62" rx="46" ry="11" />
        <ellipse className="tea" cx="100" cy="63" rx="38" ry="7" />
        <g className="wicket">
          <path d="M88 146 V114 M100 147 V114 M112 146 V114" />
          <path d="M86 110 H99 M101 110 H114" />
        </g>
      </svg>
      <div>
        <h2>Chaiwicket</h2>
        <p>The innings break, in a cup.</p>
        <small>An invented brand, for this demo only</small>
      </div>
    </div>
  );
}
