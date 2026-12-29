import { keepPreviousData } from '@tanstack/react-query';
import { checkPurchaseReverse, getPurchase, getPurchases } from '../../services/purchaseService';
import { unwrap } from '../stock/stockShared';
import { isMissingRoute, toBill } from './purchaseRules';

const retry = (count, err) => !(err?.response?.status < 500) && !isMissingRoute(err) && count < 1;

/** One page of bills: { bills, hasMore }. */
export const billsQuery = (params) => ({
  queryKey: ['purchases', 'list', params],
  queryFn: () =>
    getPurchases(params).then((res) => ({
      bills: (res.data?.data ?? []).map(toBill),
      hasMore: Boolean(res.data?.pagination?.hasMore),
    })),
  placeholderData: keepPreviousData,
  staleTime: 30_000,
  retry,
});

/** One bill. What is left of each line changes with every sale, so it is read again each time. */
export const billQuery = (id) => ({
  queryKey: ['purchases', 'one', id],
  queryFn: () => getPurchase(id).then((res) => toBill(unwrap(res)?.purchase ?? unwrap(res))),
  enabled: Boolean(id),
  staleTime: 0,
  retry,
});

export const undoCheckQuery = (id) => ({
  queryKey: ['purchases', 'reverse-check', id],
  queryFn: () => checkPurchaseReverse(id).then(unwrap),
  staleTime: 0,
  gcTime: 0,
  retry: false,
});

const refresh = (qc, keys) => Promise.all(keys.map((key) => qc.invalidateQueries({ queryKey: [key] })));

/** Everything a new bill changes. */
export const refreshAfterBill = (qc) => refresh(qc, ['purchases', 'stock', 'items', 'rates', 'suppliers', 'reports', 'home']);

/** Everything an undone bill changes. */
export const refreshAfterBillUndo = (qc) =>
  refresh(qc, ['purchases', 'stock', 'items', 'stockCount', 'stockCounts', 'suppliers', 'ledger', 'reports', 'home']);
