import { getPeriod, getPreviousPeriod, karachiToday, toISODate } from '../../design-system/period';
import { getExpenses } from '../../services/expenseService';
import { loadAllPages } from '../../utils/loadAllPages';

const addUp = (rows) => Math.round(rows.reduce((sum, e) => sum + (Number(e.amount) || 0), 0) * 100) / 100;

/** This month and last month in Pakistan, as [{ startDate, endDate }, …] plain days. */
export function expenseMonths(now = new Date()) {
  const month = getPeriod('month', karachiToday(now));
  return [month, getPreviousPeriod(month)].map(({ start, end }) => ({
    startDate: toISODate(start),
    endDate: toISODate(end),
  }));
}

/**
 * What all expenses in the filters add up to. An older server sends no
 * summary: then every page is loaded and added up.
 */
export async function loadExpenseTotal(params) {
  const res = await getExpenses({ ...params, page: 1, limit: 1 });
  if (!res?.data?.success) throw new Error('Expenses did not load');
  if (res.data.summary) return res.data.summary.totalAmount;
  return addUp(await loadAllPages((page) => getExpenses({ ...params, ...page })));
}

/**
 * The totals of a GET /expenses answer: { count, totalAmount, byCategory, pageOnly }.
 * Without a summary (older server) the rows are added up when they are the whole
 * list. Otherwise totalAmount is null and pageOnly says what byCategory covers.
 */
export function expenseSummary({ data, summary, pagination }) {
  if (summary) return { ...summary, pageOnly: false };
  const rows = data ?? [];
  const byCategory = new Map();
  for (const e of rows) byCategory.set(e.category, [...(byCategory.get(e.category) ?? []), e]);
  const count = pagination?.total ?? rows.length;
  const pageOnly = count > rows.length;
  return {
    count,
    totalAmount: pageOnly ? null : addUp(rows),
    byCategory: [...byCategory].map(([category, list]) => ({ category, amount: addUp(list), count: list.length })),
    pageOnly,
  };
}
