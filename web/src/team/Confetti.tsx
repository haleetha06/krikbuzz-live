import type { CSSProperties } from 'react';

const PIECES = Array.from({ length: 28 }, (_, index) => {
  // Spreads the pieces evenly but without a visible pattern, and the same way every time.
  const spread = (step: number) => ((index + 1) * step) % 1;
  return {
    '--from': index % 2 ? '100%' : '0%',
    '--across': `${(index % 2 ? -1 : 1) * (8 + spread(0.618) * 60)}cqw`,
    '--up': `${-20 - spread(0.755) * 90}px`,
    '--turn': `${200 + spread(0.411) * 500}deg`,
    '--wait': `${spread(0.287) * 0.25}s`,
  } as CSSProperties;
});

/** Paper in the team's colour. It is drawn behind the words and never catches a tap. */
export function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {PIECES.map((style, index) => (
        <i key={index} style={style} />
      ))}
    </div>
  );
}
