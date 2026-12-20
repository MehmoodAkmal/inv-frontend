import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import {
  getAccountLines,
  getBalanceSheet,
  getLedgerAccounts,
  getLedgerChecks,
  getLedgerEntry,
  getLedgerProfitLoss,
  getLedgerStatus,
  getOpeningProposal,
  getTrialBalance,
} from '../../services/ledgerService';

const unwrap = (res) => res?.data?.data ?? null;

/** Params with the empty ones left out (the server then uses its defaults). */
const clean = (params) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null));

export const ledgerStatusQuery = () => ({
  queryKey: ['ledger', 'status'],
  queryFn: () => getLedgerStatus().then(unwrap),
  staleTime: 60_000,
});

export const trialBalanceQuery = ({ asOf, branch }) => ({
  queryKey: ['ledger', 'trial-balance', asOf || '', branch || 'all'],
  queryFn: () => getTrialBalance(clean({ asOf, branch })).then(unwrap),
  staleTime: 30_000,
});

/** The balance sheet on one day. The old figures stay on screen while a new date loads. */
export const balanceSheetQuery = ({ asOf, branch }) => ({
  queryKey: ['ledger', 'balance-sheet', asOf || '', branch || 'all'],
  queryFn: () => getBalanceSheet(clean({ asOf, branch })).then(unwrap),
  staleTime: 30_000,
  placeholderData: keepPreviousData,
});

/** The profit and loss of the books for a period. Old figures stay on screen while a new period loads. */
export const ledgerProfitLossQuery = ({ period, date, startDate, endDate, branch, compare }) => ({
  queryKey: ['ledger', 'profit-loss', period || 'month', date || '', startDate || '', endDate || '', branch || 'all', compare || 'previous'],
  queryFn: () => getLedgerProfitLoss(clean({ period, date, startDate, endDate, branch, compare })).then(unwrap),
  staleTime: 30_000,
  placeholderData: keepPreviousData,
});

export const ledgerAccountsQuery = () => ({
  queryKey: ['ledger', 'accounts'],
  queryFn: () => getLedgerAccounts().then((res) => res?.data?.data ?? []),
  staleTime: 60_000,
});

export const ledgerEntryQuery = (entryId) => ({
  queryKey: ['ledger', 'entry', String(entryId ?? '')],
  queryFn: () => getLedgerEntry(entryId).then(unwrap),
  enabled: Boolean(entryId),
  staleTime: 5 * 60_000,
});

/**
 * One account's lines, 50 at a time. Page 2 and later send the cursor back
 * with the SAME from / to / branch as page 1 (the server signs the cursor).
 * A changed filter changes the key, so paging starts again from page 1.
 */
export const accountLinesQuery = ({ accountId, from, to, branch }) => ({
  queryKey: ['ledger', 'lines', String(accountId ?? ''), from || '', to || '', branch || 'all'],
  enabled: Boolean(accountId),
  initialPageParam: null,
  queryFn: ({ pageParam }) =>
    getAccountLines(
      accountId,
      clean({
        from: pageParam?.from ?? from,
        to: pageParam?.to ?? to,
        branch: branch || 'all',
        after: pageParam?.after,
      })
    ).then(unwrap),
  getNextPageParam: (last) => (last?.nextCursor ? { after: last.nextCursor, from: last.from, to: last.to } : undefined),
  staleTime: 30_000,
});

/** Owner-only; pass { enabled: false } for anyone else (the server answers 403). */
export const useLedgerStatus = ({ enabled = true } = {}) => useQuery({ ...ledgerStatusQuery(), enabled, retry: false });

/** The Start wizard's figures. Always fresh: they are the basis of the proposal hash. */
export const openingProposalQuery = () => ({
  queryKey: ['ledger', 'opening-proposal'],
  queryFn: () => getOpeningProposal().then(unwrap),
  staleTime: 0,
  gcTime: 0,
  retry: false,
  refetchOnWindowFocus: false,
});
export const useTrialBalance = (args) => useQuery(trialBalanceQuery(args));
export const useBalanceSheet = (args) => useQuery(balanceSheetQuery(args));
export const useLedgerProfitLoss = (args) => useQuery(ledgerProfitLossQuery(args));
export const useLedgerAccounts = () => useQuery(ledgerAccountsQuery());
export const useLedgerEntry = (entryId) => useQuery(ledgerEntryQuery(entryId));
export const useAccountLines = (args) => useInfiniteQuery(accountLinesQuery(args));

/**
 * One section of the Checks page. A mutation, so nothing is fetched until the
 * owner taps "Run checks", and a result is never cached or shown stale.
 */
export const useRunLedgerChecksSection = () =>
  useMutation({
    // A section name, or { section, ...scope } for `period` and `sources`.
    mutationFn: (arg) => getLedgerChecks(typeof arg === 'string' ? { section: arg } : arg).then(unwrap),
  });
