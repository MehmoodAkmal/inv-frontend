import { useCallback, useEffect, useRef, useState } from 'react';

/** How long to wait after the last letter before asking the server (ms). */
export const SEARCH_DELAY_MS = 300;

/**
 * The one hook for a list the server searches, filters and pages.
 *
 * - `text` / `setText`: the search box. `search` is the same text, trimmed,
 *   300 ms after the last letter (at once when the box is emptied): use it in
 *   the request.
 * - `page` / `setPage`: back to 1 when `search` or a filter changes, before the
 *   list is asked again, so the old page number is never sent with new filters.
 * - `startRequest()`: call it before each request. It gives a function that says
 *   if this is still the newest one; drop the answer when it says no.
 *
 * @param {Array<string|boolean>} filters the other filters (plain values)
 */
export function useServerList(filters = []) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const typed = text.trim();
  useEffect(() => {
    if (typed === search) return undefined;
    const timer = setTimeout(() => setSearch(typed), typed ? SEARCH_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [typed, search]);

  const key = JSON.stringify([search, ...filters]);
  const [seenKey, setSeenKey] = useState(key);
  if (key !== seenKey) {
    setSeenKey(key);
    setPage(1);
  }

  const newest = useRef(0);
  const startRequest = useCallback(() => {
    newest.current += 1;
    const mine = newest.current;
    return () => mine === newest.current;
  }, []);
  // The page was left: no answer is wanted any more
  useEffect(() => () => {
    newest.current += 1;
  }, []);

  return { text, setText, search, page, setPage, startRequest };
}
