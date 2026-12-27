/** The token from a link in one of our emails: /#reset=... or /#confirm=... */
function takeToken(purpose: 'reset' | 'confirm'): string | null {
  const token = new URLSearchParams(location.hash.slice(1)).get(purpose);
  // Take it out of the address, so it is not bookmarked or shared with the score.
  if (token) history.replaceState(null, '', location.pathname);
  return token;
}

/** Read once, when the app opens. What follows a # is never sent to any server by itself. */
export const resetToken = takeToken('reset');
export const confirmToken = takeToken('confirm');
