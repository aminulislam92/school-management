// How often one address may ask the website's search (the suggestions box asks as a visitor
// types): 60 a minute. Kept in this server's memory — one app container; a restart forgets it,
// which is fine for a search. The oldest addresses are let go past 5000, so it can't grow without end.
const LIMIT = 60;
const WINDOW_MS = 60_000;
const MAX_KEYS = 5000;
const hits = new Map<string, { n: number; until: number }>();

/** Counts one search for this address; false when it has asked too often this minute. */
export function searchAllowed(key: string, now = Date.now()): boolean {
  const h = hits.get(key);
  if (!h || h.until <= now) {
    if (hits.size >= MAX_KEYS) hits.delete(hits.keys().next().value!);
    hits.set(key, { n: 1, until: now + WINDOW_MS });
    return true;
  }
  h.n += 1;
  return h.n <= LIMIT;
}
