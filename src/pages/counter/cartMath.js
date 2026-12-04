/**
 * Counter sums, kept pure so they can be tested. Money is rounded to 2 decimals
 * the same way the server does (Math.round(n * 100) / 100), line by line.
 */

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Parse a money/number string typed by a person; '' or junk → null. */
export function toAmount(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const n = Number(String(raw).replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export const lineTotal = (line) => round2((Number(line.qty) || 0) * (Number(line.price) || 0));

export const cartSubtotal = (lines) => round2((lines ?? []).reduce((s, l) => s + lineTotal(l), 0));

export const itemCount = (lines) => (lines ?? []).reduce((s, l) => s + (Number(l.qty) || 0), 0);

/**
 * Discount in money. discount = { mode: 'amount' | 'percent', value: string }.
 * Never more than the subtotal, never below 0; a percent is capped at 100.
 */
export function discountAmount(subtotal, discount) {
  const v = toAmount(discount?.value);
  if (!v || subtotal <= 0) return 0;
  if (discount.mode === 'percent') return round2((subtotal * Math.min(v, 100)) / 100);
  return round2(Math.min(v, subtotal));
}

export function cartTotals(lines, discount) {
  const subtotal = cartSubtotal(lines);
  const off = discountAmount(subtotal, discount);
  return { subtotal, discount: off, total: round2(subtotal - off), count: itemCount(lines) };
}

/**
 * Cash: amount given (empty = exactly the total) and the change to give back.
 * short > 0 when the customer gave less than the total.
 */
export function cashChange(total, givenRaw) {
  const typed = toAmount(givenRaw);
  const given = typed === null ? total : round2(typed);
  return {
    given,
    change: round2(Math.max(0, given - total)),
    short: round2(Math.max(0, total - given)),
  };
}

/**
 * On credit: what is paid now (optional part payment) and what goes on the
 * customer's account. tooMuch when paid now is more than the total.
 */
export function creditSplit(total, paidRaw) {
  const paid = round2(toAmount(paidRaw) ?? 0);
  return {
    paid: Math.min(paid, total),
    owed: round2(Math.max(0, total - paid)),
    tooMuch: paid > total,
  };
}

/**
 * Quick buttons for "Amount given": the exact total, then the next round notes
 * above it (e.g. total 1,230 → 1,230 · 1,300 · 1,500 · 2,000).
 */
export function quickAmounts(total, max = 4) {
  if (!(total > 0)) return [];
  const out = [round2(total)];
  const steps = total < 100 ? [10, 50, 100, 500, 1000] : [100, 500, 1000, 5000, 10000];
  for (const step of steps) {
    const next = Math.ceil(total / step) * step;
    if (next > total && !out.includes(next)) out.push(next);
    if (out.length >= max) break;
  }
  return out.sort((a, b) => a - b).slice(0, max);
}

/**
 * Why "Take payment" can't go ahead yet, as an i18n key under counter.errors
 * (null when it can).
 */
export function checkoutProblem({ lines, branchId, totals, payment }) {
  if (!branchId) return 'noBranch';
  if (!lines?.length) return 'emptyCart';
  if (lines.some((l) => !(Number(l.qty) >= 1) || !Number.isInteger(Number(l.qty)))) return 'badQuantity';
  if (payment.type === 'credit') {
    if (!payment.customerId) return 'needCustomer';
    if (creditSplit(totals.total, payment.paidNow).tooMuch) return 'paidTooMuch';
  } else if (cashChange(totals.total, payment.given).short > 0) {
    return 'notEnoughCash';
  }
  return null;
}

/** Body for POST /sales. Cash sales are paid in full (the server requires it). */
export function buildSalePayload({ branchId, lines, totals, payment, note }) {
  const credit = payment.type === 'credit';
  return {
    branchId,
    paymentType: credit ? 'credit' : 'cash',
    ...(credit ? { customerId: payment.customerId } : {}),
    items: lines.map((l) => ({ itemId: l.itemId, quantity: Number(l.qty), sellingPrice: round2(l.price) })),
    amountPaid: credit ? creditSplit(totals.total, payment.paidNow).paid : totals.total,
    discount: totals.discount,
    ...(note?.trim() ? { note: note.trim() } : {}),
  };
}

/**
 * Changing a line's price needs the owner or the sales.editPrice right
 * (managers have it by default, cashiers don't). The server enforces the
 * same rule; this only hides the button.
 */
export const canEditPrice = (user, permissions) =>
  user?.role === 'admin' || Boolean(permissions?.sales?.editPrice);

/** Owners and managers may throw away a queued sale the server refused. */
export const canDiscardQueued = (user) => user?.role === 'admin' || user?.role === 'manager';
