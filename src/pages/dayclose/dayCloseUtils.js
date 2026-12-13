/** Pure helpers for closing the day (cash drawer count). */

/** Paper notes counted by the note helper, largest first. Coins are entered as one amount. */
export const NOTES = [5000, 1000, 500, 100, 50, 20, 10];

const cents = (v) => Math.round((Number(v) || 0) * 100);
const fromCents = (c) => c / 100;

/** Number from a money input string; null when empty or not a number. */
export function parseAmount(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Total of a note count. counts: { 5000: '2', 1000: '', … }, coins: '35.5'.
 * Empty or bad entries count as 0.
 */
export function noteTotal(counts = {}, coins = '') {
  let total = 0;
  for (const note of NOTES) {
    const n = Number(counts[note]);
    if (Number.isFinite(n) && n > 0) total += Math.floor(n) * note * 100;
  }
  total += Math.max(0, cents(coins));
  return fromCents(total);
}

/**
 * Counted − expected, as words the screen can show:
 *   { kind: 'short' | 'extra' | 'exact', amount (always ≥ 0), difference (signed) }
 * Returns null while nothing has been counted.
 */
export function cashDifference(expected, counted) {
  if (counted === null || counted === undefined || counted === '') return null;
  return wordsFor(cents(counted) - cents(expected));
}

function wordsFor(diff) {
  if (diff === 0) return { kind: 'exact', amount: 0, difference: 0 };
  return { kind: diff < 0 ? 'short' : 'extra', amount: fromCents(Math.abs(diff)), difference: fromCents(diff) };
}

/** Same words for a saved close (its `difference` is counted − expected). */
export const differenceOf = (close) => (close ? wordsFor(cents(close.difference)) : null);

/** Design-system tone for a difference kind. */
export const DIFF_TONE = { short: 'danger', extra: 'warning', exact: 'success' };

/** "YYYY-MM" of a "YYYY-MM-DD". */
export const monthOf = (date) => String(date ?? '').slice(0, 7);

/** "YYYY-MM-DD" n days before `date` (calendar days, no time zone involved). */
export function addDaysISO(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** "YYYY-MM" of the month before / after. */
export function shiftMonth(month, steps) {
  const [y, m] = month.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + steps, 1));
  return dt.toISOString().slice(0, 7);
}

/** Months that cover the last `days` days up to `today` (newest first, no repeats). */
export function monthsCovering(today, days) {
  const first = monthOf(addDaysISO(today, -days));
  const last = monthOf(today);
  return first === last ? [last] : [last, first];
}

/**
 * Past days with sales that are not closed yet, newest first, from one or
 * more GET /day-close responses. Optional filters: branchId, since (date ≥).
 */
export function unclosedList(responses = [], { branchId, since } = {}) {
  const seen = new Set();
  const rows = [];
  for (const res of responses) {
    for (const d of res?.unclosedDays ?? []) {
      const key = `${d.branchId}|${d.date}`;
      if (seen.has(key)) continue;
      if (branchId && branchId !== 'all' && String(d.branchId) !== String(branchId)) continue;
      if (since && d.date < since) continue;
      seen.add(key);
      rows.push(d);
    }
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || String(a.branchName ?? '').localeCompare(String(b.branchName ?? '')));
}

/** The saved close of one branch on one day, from a GET /day-close response. */
export const findClose = (res, branchId, date) =>
  (res?.closes ?? []).find((c) => String(c.branchId) === String(branchId) && c.date === date) ?? null;

/** Totals for a month: days closed, money short and extra (both ≥ 0), days not closed. */
export function monthTotals(res) {
  let short = 0;
  let extra = 0;
  for (const c of res?.closes ?? []) {
    const diff = cents(c.difference);
    if (diff < 0) short += -diff;
    else extra += diff;
  }
  return {
    closedCount: res?.closes?.length ?? 0,
    short: fromCents(short),
    extra: fromCents(extra),
    unclosedCount: res?.unclosedDays?.length ?? 0,
  };
}

/**
 * One month as a list of days, newest first, for the history screen. Only
 * days with something to show: a close, or sales that were not closed.
 *   [{ date, closes: [...], unclosed: [...] }]
 */
export function historyDays(res) {
  const byDate = new Map();
  const day = (date) => {
    if (!byDate.has(date)) byDate.set(date, { date, closes: [], unclosed: [] });
    return byDate.get(date);
  };
  for (const c of res?.closes ?? []) day(c.date).closes.push(c);
  for (const u of res?.unclosedDays ?? []) day(u.date).unclosed.push(u);
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Short date ("5 Dec") of a "YYYY-MM-DD", read as a calendar day. */
export function formatDay(date, lang, opts = { day: 'numeric', month: 'short' }) {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-GB', { ...opts, timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d))
  );
}

/** "December 2026" for a "YYYY-MM". */
export const formatMonth = (month, lang) => formatDay(`${month}-01`, lang, { month: 'long', year: 'numeric' });

/**
 * Money paid out of the drawer, one line each (newer servers only):
 * breakdown key, detail count key and the dayClose.expected label keys.
 */
export const MONEY_OUT = [
  { key: 'expensesPaid', count: 'expenseCount', label: 'expensesPaid', detail: 'expensesPaidDetail' },
  { key: 'supplierPayments', count: 'supplierPaymentCount', label: 'supplierPayments', detail: 'supplierPaymentsDetail' },
  { key: 'salaryPayments', count: 'salaryPaymentCount', label: 'salaryPayments', detail: 'salaryPaymentsDetail' },
];

/**
 * True when the figures already take off the money paid out (expenses,
 * supplier payments, salary). Old responses and old saved closes have
 * neither the flag nor the lines, and keep the "expenses not included" note.
 */
export const includesMoneyOut = (data) =>
  data?.expensesIncluded === true || MONEY_OUT.some((m) => data?.breakdown?.[m.key] != null);
