import { getCustomerLedger } from '../../services/paymentService';
import { karachiDay } from '../../utils/dates';
import { lowersBalance } from '../../utils/ledgerTypes';
import { markUndone } from '../undo/undoRules';

/** The most entries the server gives in one page. */
export const STATEMENT_PAGE_SIZE = 200;
const MAX_TRIES = 3;

const paisa = (n) => Math.round((Number(n) || 0) * 100);

/**
 * Every page once. Returns null when the pages do not fit together: an entry
 * was added while they were loading, so one may be missing.
 */
async function readAllPages(customerId, isCurrent, dates) {
  const byId = new Map();
  let firstPeriod;
  let firstTotal = null;
  for (let page = 1; ; page += 1) {
    const res = await getCustomerLedger(customerId, { ...dates, page, limit: STATEMENT_PAGE_SIZE });
    if (!isCurrent()) return null;
    if (!res.data?.success) throw new Error('Statement page failed');
    const { customer, entries = [], period } = res.data.data;
    for (const entry of entries) byId.set(String(entry._id), entry);
    const total = res.data.pagination?.total ?? null;
    const samePeriod = JSON.stringify(period);
    if (page === 1) {
      firstTotal = total;
      firstPeriod = samePeriod;
    }
    // A late sale from before the period moves its opening balance, not its total
    if (total !== firstTotal || samePeriod !== firstPeriod) return null;
    const last = total === null ? entries.length < STATEMENT_PAGE_SIZE : page * STATEMENT_PAGE_SIZE >= total;
    if (last) {
      if (total !== null && byId.size !== total) return null;
      return { customer, entries: [...byId.values()], period: period ?? null };
    }
  }
}

/**
 * The customer and ALL their entries: { customer, entries, period }. With `dates`
 * ({ startDate, endDate } as Pakistan days) only the entries of those days, and
 * `period` has the balance before and after them. Rejects when any
 * page fails or the list stays incomplete, so nobody sees a part of a
 * statement. Resolves with null when isCurrent() says the page was left.
 */
export async function loadStatement(customerId, isCurrent = () => true, dates = null) {
  for (let i = 0; i < MAX_TRIES; i += 1) {
    const result = await readAllPages(customerId, isCurrent, dates);
    if (!isCurrent()) return null;
    if (!result) continue;
    // An older server sends no period: take the days out of the whole statement
    if (dates && !result.period) return cutPeriod(await loadStatement(customerId, isCurrent), dates);
    return result;
  }
  throw new Error('Statement is incomplete');
}

const byTime = (a, b) =>
  new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
  (String(a._id) < String(b._id) ? -1 : 1);

/** The same answer as a server that knows periods, from the whole statement. */
function cutPeriod(whole, { startDate, endDate }) {
  if (!whole) return null;
  const all = buildStatement(whole.customer, whole.entries);
  // Entries that do not add up as a whole: no part of them can be trusted
  if (!all.matches) return { ...whole, period: null };
  const until = (isIn) => all.rows.filter((r) => isIn(karachiDay(r.createdAt)));
  const balanceAfter = (rows) => rows.at(-1)?.balanceAfter ?? all.opening;
  return {
    customer: whole.customer,
    entries: until((day) => day >= startDate && day <= endDate),
    period: {
      startDate,
      endDate,
      openingBalance: balanceAfter(until((day) => day < startDate)),
      closingBalance: balanceAfter(until((day) => day <= endDate)),
    },
  };
}

/** Always shown in the totals, also at 0. */
const MAIN_TYPES = ['sale', 'payment', 'return'];

/**
 * Entries oldest first (same order as the server: time, then id), each with
 * its running balance worked out from the opening balance. The balance saved
 * on an entry is not used: a late offline sale has it out of order.
 *
 * opening / closing = the first and last running balance. matches = closing
 * equals the server's: the period's closing balance, or the customer's balance
 * for the whole statement. A period that includes the customer's last change
 * must end at the customer's balance too. shouldBe = the server's figure.
 * A payment that was undone has `undone` (see markUndone); it still counts, and so does its undo.
 * totals = [{ type, amount }]: sales, payments and returns, then other types there are.
 */
export function buildStatement(customer, entries, period = null) {
  const opening = paisa(period ? period.openingBalance : customer?.openingBalance);
  const sums = new Map(MAIN_TYPES.map((type) => [type, 0]));
  let balance = opening;
  const rows = markUndone(entries).sort(byTime).map((entry) => {
    sums.set(entry.type, (sums.get(entry.type) ?? 0) + paisa(entry.amount));
    balance += lowersBalance(entry.type) ? -paisa(entry.amount) : paisa(entry.amount);
    return { ...entry, balanceAfter: balance / 100 };
  });
  const now = customer?.currentBalance;
  const upToNow = !period || (customer?.updatedAt && karachiDay(customer.updatedAt) <= period.endDate);
  const figures = [...(period ? [period.closingBalance] : []), ...(upToNow ? [now] : [])];
  const wrong = figures.find((figure) => paisa(figure) !== balance);
  return {
    rows,
    opening: opening / 100,
    closing: balance / 100,
    totals: [...sums].map(([type, sum]) => ({ type, amount: sum / 100 })),
    matches: wrong === undefined,
    shouldBe: wrong ?? balance / 100,
  };
}
