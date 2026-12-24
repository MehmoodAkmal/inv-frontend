import { getCustomerLedger } from '../../services/paymentService';
import { lowersBalance } from '../../utils/ledgerTypes';

/** The most entries the server gives in one page. */
export const STATEMENT_PAGE_SIZE = 200;
const MAX_TRIES = 3;

const paisa = (n) => Math.round((Number(n) || 0) * 100);

/**
 * Every page once. Returns null when the pages do not fit together: an entry
 * was added while they were loading, so one may be missing.
 */
async function readAllPages(customerId, isCurrent) {
  const byId = new Map();
  let firstTotal = null;
  for (let page = 1; ; page += 1) {
    const res = await getCustomerLedger(customerId, { page, limit: STATEMENT_PAGE_SIZE });
    if (!isCurrent()) return null;
    if (!res.data?.success) throw new Error('Statement page failed');
    const { customer, entries = [] } = res.data.data;
    for (const entry of entries) byId.set(String(entry._id), entry);
    const total = res.data.pagination?.total ?? null;
    if (page === 1) firstTotal = total;
    if (total !== firstTotal) return null;
    const last = total === null ? entries.length < STATEMENT_PAGE_SIZE : page * STATEMENT_PAGE_SIZE >= total;
    if (last) {
      if (total !== null && byId.size !== total) return null;
      return { customer, entries: [...byId.values()] };
    }
  }
}

/**
 * The customer and ALL their entries: { customer, entries }. Rejects when any
 * page fails or the list stays incomplete, so nobody sees a part of a
 * statement. Resolves with null when isCurrent() says the page was left.
 */
export async function loadStatement(customerId, isCurrent = () => true) {
  for (let i = 0; i < MAX_TRIES; i += 1) {
    const result = await readAllPages(customerId, isCurrent);
    if (!isCurrent()) return null;
    if (result) return result;
  }
  throw new Error('Statement is incomplete');
}

const byTime = (a, b) =>
  new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
  (String(a._id) < String(b._id) ? -1 : 1);

/**
 * Entries oldest first (same order as the server: time, then id), each with
 * its running balance worked out from the opening balance. The balance saved
 * on an entry is not used: a late offline sale has it out of order.
 *
 * closing = the last running balance; matches = it equals the customer's balance.
 */
export function buildStatement(customer, entries) {
  let balance = paisa(customer?.openingBalance);
  const rows = [...entries].sort(byTime).map((entry) => {
    balance += lowersBalance(entry.type) ? -paisa(entry.amount) : paisa(entry.amount);
    return { ...entry, balanceAfter: balance / 100 };
  });
  return { rows, closing: balance / 100, matches: balance === paisa(customer?.currentBalance) };
}
