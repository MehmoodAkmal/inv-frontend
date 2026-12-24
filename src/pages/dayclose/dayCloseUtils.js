/** Pure helpers for closing the day (cash drawer count). */
import { todayKarachi } from '../../design-system/period';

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

/**
 * Cash the day started with − what the last close left (openingSuggested), in
 * the same words: 'short' = started with less. null when either is not known
 * (old records, or no earlier close to compare with).
 */
export const openingDifferenceOf = (close) =>
  close?.openingSuggested == null || close.openingCash == null
    ? null
    : cashDifference(close.openingSuggested, close.openingCash);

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

/** Id of a branch reference (plain id or populated { _id, name }). */
const branchKey = (ref) => String(ref?._id ?? ref?.id ?? ref ?? '');

/**
 * Where a saved close stands with the owner:
 *   'pending'  — closed by a manager / cashier, waiting for the owner's OK
 *   'approved' — OK'd (or closed by the owner)
 *   'rejected' — sent back: the day has to be counted and closed again
 *   null       — an old close from before approvals (shown as before, no badge)
 */
export function closeStatus(close) {
  const s = close?.status;
  return s === 'pending' || s === 'approved' || s === 'rejected' ? s : null;
}

/** True when the owner sent this close back. */
export const isSentBack = (close) => closeStatus(close) === 'rejected';

/** A sent-back close as a "not closed" row: { branchId, branchName, date, saleCount, rejected, rejectReason }. */
const sentBackRow = (c) => ({
  branchId: branchKey(c.branchId),
  branchName: c.branchName ?? c.branchId?.name,
  date: c.date,
  saleCount: c.saleCount,
  rejected: true,
  rejectReason: c.decisionNote ?? '',
});

/**
 * Past days with sales that are not closed yet, newest first, from one or
 * more GET /day-close responses. Optional filters: branchId, since (date ≥).
 * Days sent back by the owner count as not closed (rejected: true, with the
 * reason); days waiting for the owner's OK do not.
 */
export function unclosedList(responses = [], { branchId, since } = {}) {
  const seen = new Set();
  const rows = [];
  const add = (d) => {
    const key = `${d.branchId}|${d.date}`;
    if (seen.has(key)) return;
    if (branchId && branchId !== 'all' && String(d.branchId) !== String(branchId)) return;
    if (since && d.date < since) return;
    seen.add(key);
    rows.push(d);
  };
  for (const res of responses) {
    for (const d of res?.unclosedDays ?? []) {
      if (d.pending === true || d.status === 'pending') continue;
      add(d);
    }
  }
  // A sent-back close the server listed only among the closes
  for (const res of responses) {
    for (const c of res?.closes ?? []) if (isSentBack(c)) add(sentBackRow(c));
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || String(a.branchName ?? '').localeCompare(String(b.branchName ?? '')));
}

/** Closes waiting for the owner's OK, oldest first, from one or more GET /day-close responses. */
export function pendingList(responses = [], { branchId } = {}) {
  const seen = new Set();
  const rows = [];
  for (const res of responses) {
    for (const c of res?.closes ?? []) {
      if (closeStatus(c) !== 'pending') continue;
      const bid = branchKey(c.branchId);
      if (branchId && branchId !== 'all' && bid !== String(branchId)) continue;
      const key = `${bid}|${c.date}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ ...c, branchId: bid });
    }
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** The saved close of one branch on one day, from a GET /day-close response (sent-back ones included). */
export const findClose = (res, branchId, date) =>
  (res?.closes ?? []).find((c) => branchKey(c.branchId) === String(branchId) && c.date === date) ?? null;

/** The "not closed" entry of one branch on one day, from a GET /day-close response. */
export const findUnclosed = (res, branchId, date) =>
  (res?.unclosedDays ?? []).find((d) => String(d.branchId) === String(branchId) && d.date === date) ?? null;

/**
 * Totals for a month: days closed, money short and extra (both ≥ 0), days not
 * closed. A sent-back close is not counted as closed (its day is not closed).
 */
export function monthTotals(res) {
  let short = 0;
  let extra = 0;
  let closedCount = 0;
  for (const c of res?.closes ?? []) {
    if (isSentBack(c)) continue;
    closedCount += 1;
    const diff = cents(c.difference);
    if (diff < 0) short += -diff;
    else extra += diff;
  }
  return {
    closedCount,
    short: fromCents(short),
    extra: fromCents(extra),
    unclosedCount: unclosedList([res]).length,
  };
}

/**
 * One month as a list of days, newest first, for the history screen. Only
 * days with something to show: a close, or sales that were not closed (a
 * sent-back close shows with the days to close again).
 *   [{ date, closes: [...], unclosed: [...] }]
 */
export function historyDays(res) {
  const byDate = new Map();
  const day = (date) => {
    if (!byDate.has(date)) byDate.set(date, { date, closes: [], unclosed: [] });
    return byDate.get(date);
  };
  for (const c of res?.closes ?? []) if (!isSentBack(c)) day(c.date).closes.push(c);
  for (const u of unclosedList([res])) day(u.date).unclosed.push(u);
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
  // Customer payments the owner undid that day; only drawn when there are some
  { key: 'paymentsUndone', count: 'paymentsUndoneCount', label: 'paymentsUndone', detail: 'paymentsUndoneDetail' },
  // People who may not see suppliers or salaries get these two folded into one line
  { key: 'otherPaidOut', count: 'otherPaidOutCount', label: 'otherPaidOut', detail: 'otherPaidOutDetail' },
];

/**
 * The money-out lines to draw: the folded "Other payments from the drawer"
 * line when the server sent it (and then never the two it replaced), else
 * expenses, suppliers and salary as before.
 */
export function moneyOutLines(data) {
  const folded = data?.breakdown?.otherPaidOut != null;
  return MONEY_OUT.filter((m) => {
    if (m.key === 'paymentsUndone') return Number(data?.breakdown?.paymentsUndone) > 0;
    return m.key === 'otherPaidOut' ? folded : !(folded && (m.key === 'supplierPayments' || m.key === 'salaryPayments'));
  });
}

/**
 * True when the figures already take off the money paid out (expenses,
 * supplier payments, salary). Old responses and old saved closes have
 * neither the flag nor the lines, and keep the "expenses not included" note.
 */
export const includesMoneyOut = (data) =>
  data?.expensesIncluded === true || MONEY_OUT.some((m) => data?.breakdown?.[m.key] != null);

/** Above this difference (Rs, either way) the close needs a reason, unless the server says otherwise. */
export const REASON_REQUIRED_ABOVE = 500;

/**
 * What the drawer should hold: cash at the start of the day + the day's net
 * (sales − refunds + payments in − money paid out). null until the opening
 * cash is known.
 */
export function expectedWithOpening(opening, net) {
  if (opening === null || opening === undefined || opening === '') return null;
  return fromCents(cents(opening) + cents(net));
}

/** Counted − left in the drawer: the cash handed over or taken to the bank. null until both are known. */
export function handedOver(counted, left) {
  if (counted === null || counted === undefined || counted === '') return null;
  if (left === null || left === undefined || left === '') return null;
  return fromCents(cents(counted) - cents(left));
}

/**
 * True when a difference is big enough to need a reason: strictly more than
 * `limit` either way (exactly the limit is fine). diff: a cashDifference()
 * result or a signed number; null (nothing counted yet) is false.
 */
export function needsReason(diff, limit = REASON_REQUIRED_ABOVE) {
  if (diff === null || diff === undefined) return false;
  const amount = typeof diff === 'object' ? diff.amount : diff;
  const max = Number.isFinite(Number(limit)) && limit !== null ? Number(limit) : REASON_REQUIRED_ABOVE;
  return Math.abs(cents(amount)) > cents(max);
}

/**
 * Closes waiting for the owner's OK whose difference is big enough to need a
 * reason (more than Rs 500 either way; exactly 500 is not big). Biggest
 * difference first, then the oldest day. pending: GET /day-close/pending closes.
 */
export function bigDifferenceCloses(pending = []) {
  const list = Array.isArray(pending) ? pending : [];
  return list
    // The list is already the pending one; skip anything decided meanwhile
    .filter((c) => c && (closeStatus(c) ?? 'pending') === 'pending' && needsReason(Number(c.difference) || 0))
    .sort(
      (a, b) =>
        Math.abs(cents(b.difference)) - Math.abs(cents(a.difference)) || String(a.date).localeCompare(String(b.date))
    );
}

/**
 * Branches whose day is not closed today although they sold something:
 * no close yet ("open") or the owner sent it back ("rejected"). A close
 * waiting for the owner's OK counts as closed; no sales, no reminder.
 * todayStatus: GET /day-close `todayStatus` (missing on older servers → []).
 */
export function todayNotClosed(todayStatus) {
  const list = Array.isArray(todayStatus) ? todayStatus : [];
  return list.filter((r) => r && (r.status === 'open' || r.status === 'rejected') && Number(r.saleCount) > 0);
}

/**
 * True when Home should remind about today: from NUDGE_HOUR (Pakistan time)
 * and only with branches in todayNotClosed().
 */
export function showTodayNudge(todayStatus, hour, nudgeHour) {
  return Number(hour) >= Number(nudgeHour) && todayNotClosed(todayStatus).length > 0;
}

/**
 * The note count as the server stores it: { counts: { "5000": n, … "10": n }, coins }.
 * counts / coins are the NoteCounter strings; empty entries are 0.
 */
export function denominationsBody(counts = {}, coins = '') {
  const out = {};
  for (const note of NOTES) {
    const n = Number(counts[note]);
    out[String(note)] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
  return { counts: out, coins: fromCents(Math.max(0, cents(coins))) };
}

/** Rows of a saved note count with at least one note: [{ note, count, total }], largest first. */
export function denominationRows(denominations) {
  const counts = denominations?.counts ?? {};
  return NOTES.map((note) => {
    const count = Math.floor(Number(counts[note] ?? counts[String(note)]) || 0);
    return { note, count, total: fromCents(count * note * 100) };
  }).filter((r) => r.count > 0);
}

/** What can change after a day is closed (newer servers only). */
export const LATE_CHANGE_KINDS = ['expense', 'customer_payment', 'supplier_payment', 'stock_in_payment', 'salary', 'return', 'other_paid_out', 'payment_reversal'];
export const LATE_CHANGE_ACTIONS = ['create', 'edit', 'delete'];
/** The server sends at most this many changes; the count can be higher. */
export const LATE_CHANGE_LIMIT = 20;

/**
 * Changes made after the close (expenses added, changed or deleted, payments
 * taken…): { count, cashEffect, items, more } or null when there are none
 * (or the server is older and does not send them). more = changes not listed.
 */
export function lateChangesOf(close) {
  const lc = close?.lateChanges;
  const count = Number(lc?.count) || 0;
  if (!lc || count <= 0) return null;
  const items = (Array.isArray(lc.items) ? lc.items : []).slice(0, LATE_CHANGE_LIMIT);
  return { count, cashEffect: Number(lc.cashEffect) || 0, items, more: Math.max(0, count - items.length) };
}

/** "+Rs. 500" / "−Rs. 500" / "Rs. 0": a cash effect with its sign. */
export function signedMoney(value, money) {
  const n = Math.round((Number(value) || 0) * 100) / 100;
  if (n === 0) return money(0);
  return `${n > 0 ? '+' : '−'}${money(Math.abs(n))}`;
}

/** "Expense deleted", "Customer payment added"… for one change. */
export function lateChangeLabel(t, item) {
  const kind = LATE_CHANGE_KINDS.includes(item?.kind) ? item.kind : 'other';
  // "Payment undone" already says what was done
  if (kind === 'payment_reversal') return t('dayClose.lateChanges.kinds.payment_reversal');
  const action = LATE_CHANGE_ACTIONS.includes(item?.action) ? item.action : 'edit';
  return t('dayClose.lateChanges.item', {
    kind: t(`dayClose.lateChanges.kinds.${kind}`),
    action: t(`dayClose.lateChanges.actions.${action}`),
  });
}

/**
 * The amount of one change: "Rs. 500", or "Rs. 500 → Rs. 700" for an edit
 * that changed the amount. fmt formats one amount.
 */
export function lateChangeAmount(item, fmt) {
  const before = item?.before?.amount;
  const after = item?.after?.amount;
  if (item?.action === 'edit' && before != null && after != null && Number(before) !== Number(after)) {
    return `${fmt(before)} → ${fmt(after)}`;
  }
  return fmt(item?.amount ?? after ?? before ?? 0);
}

/** "YYYY-MM-DD" in Pakistan time for a day or a moment; '' when missing. */
const karachiDay = (value) => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return String(value);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : todayKarachi(d);
};

/** An edit that moved the day: { from, to } as "YYYY-MM-DD", else null. */
export function lateChangeMove(item) {
  if (item?.action !== 'edit') return null;
  const from = karachiDay(item?.before?.date);
  const to = karachiDay(item?.after?.date);
  return from && to && from !== to ? { from, to } : null;
}

/** Parts of breakdown.notInDrawer, in the order shown: money in (+), then money out (−). */
export const NOT_IN_DRAWER_PARTS = [
  { key: 'sales', sign: '+' },
  { key: 'customerPayments', sign: '+' },
  { key: 'paymentsUndone', sign: '−' },
  { key: 'refunds', sign: '−' },
  { key: 'expenses', sign: '−' },
  { key: 'supplierPayments', sign: '−' },
  { key: 'salary', sign: '−' },
  { key: 'otherPaidOut', sign: '−' },
];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Money of the day that went to other accounts (JazzCash, bank…) and so is
 * NOT in the drawer: { net, parts: [{ key, sign, value }], count }, or null
 * when there is none (old servers don't send breakdown.notInDrawer).
 * net = received − paid out.
 */
export function notInDrawerOf(data) {
  const raw = data?.breakdown?.notInDrawer;
  if (!raw || typeof raw !== 'object') return null;
  const parts = NOT_IN_DRAWER_PARTS.map((p) => ({ ...p, value: round2(raw[p.key]) })).filter((p) => p.value > 0);
  if (!parts.length) return null;
  const net = round2(parts.reduce((s, p) => s + (p.sign === '+' ? p.value : -p.value), 0));
  return { net, parts, count: Number(data?.detail?.notInDrawerCount) || 0 };
}

/**
 * Owner money moves into / out of the drawer on that day (a deposit to the
 * bank, capital put in…). Old closes lack the keys: missing counts as 0.
 * `any` is true when there is a line to show.
 */
export function movesOf(data) {
  const movesIn = round2(data?.breakdown?.movesIn);
  const movesOut = round2(data?.breakdown?.movesOut);
  return { movesIn, movesOut, count: Number(data?.detail?.moveCount) || 0, any: movesIn > 0 || movesOut > 0 };
}

/** Late sales (after the close) whose money went to another account; 0 on old responses. */
export const lateNotInDrawer = (close) => round2(close?.lateSales?.notInDrawer);
