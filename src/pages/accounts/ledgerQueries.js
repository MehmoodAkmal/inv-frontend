import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getAccountLines,
  getBalanceSheet,
  getLedgerAccounts,
  getLedgerChecks,
  getLedgerEntry,
  getLedgerProfitLoss,
  getLedgerStatus,
  getMove,
  getJournalAccounts,
  listJournals,
  createJournal,
  reverseJournal,
  listMoves,
  createMove,
  reverseMove,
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

/** Owner money moves, newest first, one page at a time. The old rows stay while a filter changes. */
export const movesQuery = ({ from, to, kind, status, accountId, page, limit } = {}) => ({
  queryKey: ['ledger', 'moves', from || '', to || '', kind || '', status || '', accountId || '', page || 1, limit || 50],
  queryFn: () => listMoves(clean({ from, to, kind, status, accountId, page, limit })).then(unwrap),
  staleTime: 15_000,
  placeholderData: keepPreviousData,
});

export const moveQuery = (id) => ({
  queryKey: ['ledger', 'move', String(id ?? '')],
  queryFn: () => getMove(id).then(unwrap),
  enabled: Boolean(id),
  staleTime: 15_000,
});

export const useMoves = (args) => useQuery(movesQuery(args));
export const useMove = (id) => useQuery(moveQuery(id));

/**
 * What changes after a move is recorded or reversed: the books and every
 * report, the money accounts and the day-close figures (expected cash).
 */
export const refreshAfterMove = (qc) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: ['ledger'] }),
    qc.invalidateQueries({ queryKey: ['moneyAccounts'] }),
    qc.invalidateQueries({ queryKey: ['dayClose'] }),
  ]);

/** Record a move. variables: { body, idempotencyKey }. The caller shows errors inline. */
export const useCreateMove = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }) => createMove(body, idempotencyKey).then(unwrap),
    onSuccess: () => refreshAfterMove(qc),
  });
};

/** Reverse a move. variables: { id, reason }. */
export const useReverseMove = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => reverseMove(id, reason).then(unwrap),
    onSuccess: () => refreshAfterMove(qc),
  });
};

/**
 * The balance of ONE money account at the END of a day (for the soft overdraw
 * warning). One small aggregate; it depends on account and day only, never on the amount.
 */
export const moneyBalanceQuery = ({ accountId, day }) => ({
  queryKey: ['ledger', 'money-balance', String(accountId ?? ''), day || ''],
  enabled: Boolean(accountId) && /^\d{4}-\d{2}-\d{2}$/.test(day || ''),
  queryFn: () => getAccountLines(accountId, { from: day, to: day, branch: 'all', limit: 1 }).then(unwrap),
  staleTime: 10_000,
  retry: false,
});
export const useMoneyBalance = (args) => useQuery(moneyBalanceQuery(args));

/**
 * All moves for the current filters (newest first), 100 a page, up to `cap` rows.
 * Returns { items, total, capped }. Rows are de-duplicated by _id (paging by offset).
 */
export async function fetchAllMoves({ from, to, kind, status, accountId } = {}, cap = 1000) {
  const limit = 100;
  const seen = new Set();
  const items = [];
  let total = 0;
  for (let page = 1; ; page += 1) {
    const data = await listMoves(clean({ from, to, kind, status, accountId, page, limit })).then(unwrap);
    total = data?.total ?? items.length;
    for (const m of data?.items ?? []) {
      if (!seen.has(m._id) && items.length < cap) {
        seen.add(m._id);
        items.push(m);
      }
    }
    if (page >= (data?.pages ?? 1) || items.length >= cap || !(data?.items?.length > 0)) break;
  }
  return { items, total, capped: total > items.length && items.length >= cap };
}

/** Accounts a manual entry may use (owner). Changes rarely: 5 minutes. A shop not started gets []. */
export const journalAccountsQuery = () => ({
  queryKey: ['ledger', 'journal-accounts'],
  queryFn: () => getJournalAccounts().then((res) => (Array.isArray(res?.data?.data) ? res.data.data : [])),
  staleTime: 5 * 60_000,
});
export const useJournalAccounts = ({ enabled = true } = {}) => useQuery({ ...journalAccountsQuery(), enabled });

/** Manual journal entries, newest first, one page at a time. The old rows stay while a filter changes. */
export const journalsQuery = ({ from, to, status, accountId, page, limit } = {}) => ({
  queryKey: ['ledger', 'journal', from || '', to || '', status || '', accountId || '', page || 1, limit || 50],
  queryFn: () => listJournals(clean({ from, to, status, accountId, page, limit })).then(unwrap),
  staleTime: 15_000,
  placeholderData: keepPreviousData,
});
export const useJournals = (args) => useQuery(journalsQuery(args));

/** Post a manual entry. variables: { body, idempotencyKey }. The caller shows errors inline. */
export const useCreateJournal = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }) => createJournal(body, idempotencyKey).then(unwrap),
    onSuccess: () => refreshAfterMove(qc),
  });
};

/** Reverse a manual entry. variables: { id, reason }. */
export const useReverseJournal = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => reverseJournal(id, reason).then(unwrap),
    onSuccess: () => refreshAfterMove(qc),
  });
};

/** All manual entries for the current filters (newest first), 100 a page, up to `cap` rows. */
export async function fetchAllJournals({ from, to, status, accountId } = {}, cap = 1000) {
  const limit = 100;
  const seen = new Set();
  const items = [];
  let total = 0;
  for (let page = 1; ; page += 1) {
    const data = await listJournals(clean({ from, to, status, accountId, page, limit })).then(unwrap);
    total = data?.total ?? items.length;
    for (const j of data?.items ?? []) {
      if (!seen.has(j._id) && items.length < cap) {
        seen.add(j._id);
        items.push(j);
      }
    }
    if (page >= (data?.pages ?? 1) || items.length >= cap || !(data?.items?.length > 0)) break;
  }
  return { items, total, capped: total > items.length && items.length >= cap };
}
