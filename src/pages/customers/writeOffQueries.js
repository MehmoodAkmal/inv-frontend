import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createWriteOff, getWriteOff, listWriteOffs, reverseWriteOff } from '../../services/writeOffService';

const unwrap = (res) => res?.data?.data ?? null;

/** Params with the empty ones left out (the server then uses its defaults). */
const clean = (params) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null));

/** Write-offs, newest first, one page at a time. The old rows stay while a filter changes. */
export const writeOffsQuery = ({ from, to, status, customerId, page, limit } = {}) => ({
  queryKey: ['writeOffs', 'list', from || '', to || '', status || '', customerId || '', page || 1, limit || 50],
  queryFn: () => listWriteOffs(clean({ from, to, status, customerId, page, limit })).then(unwrap),
  staleTime: 15_000,
  placeholderData: keepPreviousData,
});

export const writeOffQuery = (id) => ({
  queryKey: ['writeOffs', 'one', String(id ?? '')],
  queryFn: () => getWriteOff(id).then(unwrap),
  enabled: Boolean(id),
  staleTime: 15_000,
});

export const useWriteOffs = (args) => useQuery(writeOffsQuery(args));
export const useWriteOff = (id) => useQuery(writeOffQuery(id));

/**
 * What changes after a write-off or its reversal: the list, the customers and
 * their dues, the books and the reports.
 */
export const refreshAfterWriteOff = (qc) =>
  Promise.all(
    [['writeOffs'], ['customers'], ['payments'], ['ledger'], ['reports'], ['home']].map((queryKey) =>
      qc.invalidateQueries({ queryKey })
    )
  );

/** Write off a balance. variables: { customerId, body, idempotencyKey }. The caller shows errors inline. */
export const useCreateWriteOff = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, body, idempotencyKey }) => createWriteOff(customerId, body, idempotencyKey).then(unwrap),
    onSuccess: () => refreshAfterWriteOff(qc),
  });
};

/** Reverse a write-off. variables: { id, reason }. */
export const useReverseWriteOff = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => reverseWriteOff(id, reason).then(unwrap),
    onSuccess: () => refreshAfterWriteOff(qc),
  });
};

/**
 * All write-offs for the current filters (newest first), 100 a page, up to `cap` rows.
 * Returns { items, total, capped }. Rows are de-duplicated by _id (paging by offset).
 */
export async function fetchAllWriteOffs({ from, to, status, customerId } = {}, cap = 1000) {
  const limit = 100;
  const seen = new Set();
  const items = [];
  let total = 0;
  for (let page = 1; ; page += 1) {
    const data = await listWriteOffs(clean({ from, to, status, customerId, page, limit })).then(unwrap);
    total = data?.total ?? items.length;
    for (const w of data?.items ?? []) {
      if (!seen.has(w._id) && items.length < cap) {
        seen.add(w._id);
        items.push(w);
      }
    }
    if (items.length >= cap || page >= (data?.pages ?? 1) || !(data?.items?.length > 0)) break;
  }
  return { items, total, capped: total > items.length && items.length >= cap };
}
