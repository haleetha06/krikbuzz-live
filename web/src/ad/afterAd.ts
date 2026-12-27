/** Messages that came during an ad, which would hide them. Null when no ad is showing. */
let waiting: (() => void)[] | null = null;

/** Keeps messages back while an ad shows. Returns what to call when the ad has gone. */
export function holdMessages(): () => void {
  waiting = [];
  return () => {
    const held = waiting ?? [];
    waiting = null;
    held.forEach((show) => show());
  };
}

/** Shows a message now, or as soon as the ad has gone. */
export function afterAd(show: () => void) {
  if (waiting) waiting.push(show);
  else show();
}
