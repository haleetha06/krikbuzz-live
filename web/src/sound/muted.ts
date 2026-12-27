const KEY = 'krikbuzz.muted';

/** True when the last thing this fan did with the sound button was to turn the sound off. */
export function isMuted(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

export function rememberMuted(muted: boolean): void {
  try {
    if (muted) localStorage.setItem(KEY, 'yes');
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked, so the choice lasts until the page closes.
  }
}
