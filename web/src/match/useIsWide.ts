import { useSyncExternalStore } from 'react';

// The same width as in index.css. Half of a full HD screen is wider than this.
const wide = window.matchMedia('(min-width: 48rem)');

function subscribe(onChange: () => void) {
  wide.addEventListener('change', onChange);
  return () => wide.removeEventListener('change', onChange);
}

/** True on a laptop, and in half of a split screen, where the feed and one other tab fit side by side. */
export function useIsWide(): boolean {
  return useSyncExternalStore(subscribe, () => wide.matches);
}
