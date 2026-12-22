/** Pure helpers for Stock in (receiving stock, optionally from a supplier). */
import { isBelowCost } from '../../../forms/rules';

const cents = (v) => Math.round((Number(v) || 0) * 100);

/** quantity × cost price of one line, in cents (bad input counts as 0). */
const lineCents = (line) => {
  const q = Number(line.quantity);
  const c = Number(line.costPrice);
  if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(c) || c < 0) return 0;
  return Math.round(q * c * 100);
};

/** Value of one line (quantity × cost price). */
export const lineValue = (line) => lineCents(line) / 100;

/** Value of all lines. */
export const stockInTotal = (lines = []) => lines.reduce((t, l) => t + lineCents(l), 0) / 100;

/**
 * Share the amount paid now over the lines, for POST /stock/add (one call per
 * line). The server checks each line on its own: its paidAmount must be
 * between 0 and that line's value (quantity × cost price). So the whole
 * payment goes on the first line(s) until it is used up: line 1 takes as much
 * as its value allows, the rest moves to line 2, and so on. The sum of the
 * parts is always exactly `paid` (in cents) when paid ≤ the total, and the
 * supplier's balance goes up by total − paid, the same as one big purchase.
 * Returns one number per line (0 for lines that get nothing).
 */
export function spreadPaid(lines = [], paid = 0) {
  let left = Math.max(0, cents(paid));
  return lines.map((line) => {
    const take = Math.min(left, lineCents(line));
    left -= take;
    return take / 100;
  });
}

/** What will be added to the supplier's balance: total − paid now (never below 0). */
export const addedToBalance = (lines, paid) => Math.max(0, cents(stockInTotal(lines)) - cents(paid)) / 100;

/**
 * Check the form. Returns { branch, lines: { [key]: { quantity?, costPrice?, sellingPrice? } }, items, paid }
 * with i18n keys; hasErrors() tells if anything is wrong.
 */
export function validateStockIn({ branchId, lines = [], paid = '', withSupplier = false, canSetPrice = true }) {
  const errors = { lines: {} };
  if (!branchId) errors.branch = 'stockIn.errors.branch';
  if (lines.length === 0) errors.items = 'stockIn.errors.noItems';
  for (const l of lines) {
    const e = {};
    const q = Number(l.quantity);
    if (l.quantity === '' || !Number.isFinite(q) || q <= 0) e.quantity = 'stockIn.errors.quantity';
    const c = Number(l.costPrice);
    if (l.costPrice === '' || !Number.isFinite(c) || c < 0) e.costPrice = 'stockIn.errors.costPrice';
    if (canSetPrice && l.sellingPrice !== '' && l.sellingPrice !== undefined && !(Number(l.sellingPrice) >= 0)) {
      e.sellingPrice = 'stockIn.errors.sellingPrice';
    }
    if (Object.keys(e).length) errors.lines[l.key] = e;
  }
  if (withSupplier && paid !== '') {
    const p = Number(paid);
    if (!Number.isFinite(p) || p < 0) errors.paid = 'stockIn.errors.paid';
    else if (cents(p) > cents(stockInTotal(lines))) errors.paid = 'stockIn.errors.paidMoreThanTotal';
  }
  return errors;
}

/**
 * True when this line would leave the product selling below its cost: the new
 * selling price (or the product's current one when left empty) is lower than
 * the cost price entered. Only a warning; saving is still allowed.
 */
export function lineSellsBelowCost(line, item) {
  const typed = line?.sellingPrice;
  const effectiveSell = typed !== '' && typed !== undefined && typed !== null ? typed : item?.sellingPrice;
  const effectiveCost = line?.costPrice;
  return isBelowCost(effectiveCost, effectiveSell);
}

export const hasErrors = (errors) =>
  Boolean(errors.branch || errors.items || errors.paid || Object.keys(errors.lines ?? {}).length);

/** Longest bill no. / note the server accepts on /stock/add. */
export const NOTE_MAX = 500;

/**
 * The POST /stock/add bodies, one per line, in order. paidAmount (and
 * supplierId) only when a supplier is chosen (the server refuses paidAmount
 * without a supplier). The optional bill no. / note goes on every line.
 * paidFromAccountId (a non-drawer money account) only where money was paid:
 * a line's paid part with a supplier, every line without one.
 * sellingPrice is only sent when `canSetPrice` (the owner, or the Items: Edit
 * right): the server refuses it for anyone else.
 */
export function buildStockInRequests({ branchId, supplierId, lines = [], paid = 0, note = '', paidFromAccountId = '', canSetPrice = false }) {
  const parts = supplierId ? spreadPaid(lines, paid) : [];
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, NOTE_MAX) : '';
  return lines.map((l, i) => ({
    itemId: l.itemId,
    branchId,
    quantity: Number(l.quantity),
    costPrice: Number(l.costPrice),
    ...(canSetPrice && l.sellingPrice !== '' && l.sellingPrice !== undefined ? { sellingPrice: Number(l.sellingPrice) } : {}),
    ...(l.lotCode && l.lotCode.trim() ? { batchNumber: l.lotCode.trim() } : {}),
    ...(supplierId ? { supplierId, paidAmount: parts[i] } : {}),
    ...(paidFromAccountId && (!supplierId || parts[i] > 0) ? { paidFromAccountId: String(paidFromAccountId) } : {}),
    ...(cleanNote ? { note: cleanNote } : {}),
  }));
}
