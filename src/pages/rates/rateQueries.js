import { useQuery } from '@tanstack/react-query';
import { getRateHistory, getRates } from '../../services/rateService';

export const RATES_TODAY = ['rates', 'today'];
const HISTORY_PAGE = 20;

/** Shared by the menu, Home, Products and the rates screen (one request). */
export const ratesQuery = () => ({
  queryKey: RATES_TODAY,
  queryFn: () => getRates().then((res) => res?.data?.data ?? null),
  staleTime: 60_000,
  // Offline it fails with a message instead of waiting without a word
  networkMode: 'always',
  refetchOnReconnect: true,
});

/** Owner only; pass { enabled: false } for anyone else (the server answers 403). */
export const useRates = ({ enabled = true } = {}) => useQuery({ ...ratesQuery(), enabled });

/** Rates saved before, newest first, 20 saves at a time. */
export const rateHistoryQuery = (itemId = '') => ({
  queryKey: ['rates', 'history', itemId],
  initialPageParam: undefined,
  queryFn: ({ pageParam }) =>
    getRateHistory({
      limit: HISTORY_PAGE,
      ...(itemId ? { itemId } : {}),
      ...(pageParam ? { before: pageParam } : {}),
    }).then((res) => ({ rows: res?.data?.data ?? [], hasMore: res?.data?.pagination?.hasMore === true })),
  getNextPageParam: (last) => (last.hasMore ? last.rows.at(-1)?.createdAt : undefined),
  networkMode: 'always',
});

/** New rates are new product prices: refresh every screen that shows them. */
export const refreshAfterRates = (qc) =>
  ['rates', 'items', 'stock', 'setup', 'reports', 'home'].forEach((key) => qc?.invalidateQueries({ queryKey: [key] }));
