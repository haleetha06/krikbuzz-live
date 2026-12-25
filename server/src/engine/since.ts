/** Reads the `since` part of an address. Missing means 0, and null means it is not valid. */
export function parseSince(value: unknown): number | null {
  if (value === undefined) return 0;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const since = Number(value);
  return Number.isSafeInteger(since) ? since : null;
}
