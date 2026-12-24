import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SEARCH_DELAY_MS } from '../../../utils/useServerList';

/** Page number from the URL: a whole number, 1 or more. */
export function readPage(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/**
 * Filter values from URL search params. schema: { key: allowedValues } where
 * the first allowed value is the default (e.g. ['all', 'active', 'suspended']),
 * or 'text' for a free value (e.g. organizationId). Unknown values fall back
 * to the default, so a hand-edited link never breaks the page.
 */
export function readFilters(params, schema) {
  const values = {};
  for (const [key, allowed] of Object.entries(schema)) {
    const raw = params.get(key);
    if (allowed === 'text') values[key] = raw?.trim() || '';
    else values[key] = allowed.includes(raw) ? raw : allowed[0];
  }
  return values;
}

const defaultOf = (allowed) => (allowed === 'text' ? '' : allowed[0]);

/**
 * List filters kept in the URL (so a link or a card on Home can open a
 * filtered list): search (typed text reaches the URL after a short pause),
 * the schema's chips/selects, and the page. Changing a filter goes back to
 * page 1.
 */
export function useClientFilters(schema) {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params, schema);
  const search = params.get('search')?.trim() || '';
  const page = readPage(params.get('page'));

  // What the person is typing; follows the URL when it changes elsewhere
  // (Clear filters, back button).
  const [searchText, setSearchText] = useState(search);
  const [seenSearch, setSeenSearch] = useState(search);
  if (search !== seenSearch) {
    setSeenSearch(search);
    if (search !== searchText.trim()) setSearchText(search);
  }

  const update = (changes, { resetPage = true } = {}) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          const empty = value === undefined || value === null || value === '';
          const isDefault = key in schema && value === defaultOf(schema[key]);
          if (empty || isDefault) next.delete(key);
          else next.set(key, String(value));
        }
        if (resetPage) next.delete('page');
        return next;
      },
      { replace: true }
    );
  };

  useEffect(() => {
    const typed = searchText.trim();
    if (typed === search) return undefined;
    const timer = setTimeout(() => update({ search: typed }), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
    // update only changes the URL; re-running on it would restart the timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText, search]);

  const hasFilters =
    Boolean(search) || Object.entries(filters).some(([key, v]) => v !== defaultOf(schema[key]));

  return {
    filters,
    search,
    searchText,
    setSearchText,
    page,
    setFilter: (key, value) => update({ [key]: value }),
    setPage: (p) => update({ page: p > 1 ? p : '' }, { resetPage: false }),
    clearFilters: () => {
      setSearchText('');
      update(Object.fromEntries([...Object.keys(schema), 'search'].map((k) => [k, ''])));
    },
    hasFilters,
  };
}
