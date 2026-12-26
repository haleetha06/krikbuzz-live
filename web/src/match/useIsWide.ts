import { useSyncExternalStore } from 'react';

const wide = window.matchMedia('(min-width: 60rem)');

function subscribe(onChange: () => void) {
  wide.addEventListener('change', onChange);
  return () => wide.removeEventListener('change', onChange);
}

/** True on a laptop, where the feed and one other tab fit side by side. */
export function useIsWide(): boolean {
  return useSyncExternalStore(subscribe, () => wide.matches);
}
