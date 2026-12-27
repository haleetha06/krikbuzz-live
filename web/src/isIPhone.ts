/** True on an iPhone or iPad. An iPad says it is a Mac, but no Mac has a touch screen. */
export function isIPhone(): boolean {
  const { userAgent, maxTouchPoints } = navigator;
  return /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1);
}
