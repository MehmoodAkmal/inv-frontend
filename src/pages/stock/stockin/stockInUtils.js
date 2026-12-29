/** Pure helpers for Stock in (receiving stock, optionally from a supplier). */
import { isBelowCost } from '../../../forms/rules';
import { karachiDay } from '../../../utils/dates';
import { isOpenPrice, noPrice } from '../../../utils/openPrice';
import { roundQty } from '../../../utils/quantity';

const cents = (v) => Math.round((Number(v) || 0) * 100);

/** quantity × cost price of one line, in cents (bad input counts as 0). Rounded as the server does (lineAmount): 2.5 × 19.99 is 49.98. */
const lineCents = (line) => {
  const q = Number(line.quantity);
  const c = Number(line.costPrice);
  if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(c) || c < 0) return 0;
  if (Number.isInteger(q)) return Math.round(q * c * 100);
  return Math.round(Number((roundQty(q) * c * 100).toPrecision(12)));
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
 * Check the form. Returns { branch, billDate, lines: { [key]: { quantity?, costPrice?, sellingPrice? } }, items, paid }
 * with i18n keys; hasErrors() tells if anything is wrong.
 */
export function validateStockIn({ branchId, lines = [], paid = '', withSupplier = false, canSetPrice = true, billDate = '' }) {
  const errors = { lines: {} };
  if (billDate && billDate > karachiDay()) errors.billDate = 'stockIn.errors.billDateFuture';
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
 * On an open product 0 changes nothing, and no usual price is never below cost.
 */
export function lineSellsBelowCost(line, item) {
  const typed = isOpenPrice(item) && !(Number(line?.sellingPrice) > 0) ? '' : line?.sellingPrice;
  if (typed === '' && noPrice(item)) return false;
  const effectiveSell = typed !== '' && typed !== undefined && typed !== null ? typed : item?.sellingPrice;
  const effectiveCost = line?.costPrice;
  return isBelowCost(effectiveCost, effectiveSell);
}

export const hasErrors = (errors) =>
  Boolean(errors.branch || errors.billDate || errors.items || errors.paid || Object.keys(errors.lines ?? {}).length);

/** Longest note and bill number the server accepts. */
export const NOTE_MAX = 500;
export const BILL_NUMBER_MAX = 50;
/** Products on one bill (POST /purchases refuses more). */
export const MAX_LINES = 100;

/** How the server compares bill numbers: letters and digits of any script only, in capitals. */
export const billNumberKey = (number) =>
  String(number ?? '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .toUpperCase();

/**
 * The POST /purchases body: the whole bill in one request. The server spreads
 * paidAmount over the lines itself. sellingPrice, supplierId, paidAmount and
 * paidFromAccountId follow the same rules as buildStockInRequests.
 */
export function buildPurchase({
  branchId, supplierId, lines = [], paid = 0, note = '', billNumber = '', billDate = '',
  paidFromAccountId = '', canSetPrice = false, confirmDuplicate = false,
}) {
  const number = billNumber.trim();
  const cleanNote = note.trim();
  return {
    branchId,
    ...(supplierId ? { supplierId, paidAmount: cents(paid) / 100 } : {}),
    ...(number ? { billNumber: number } : {}),
    ...(billDate ? { billDate } : {}),
    ...(cleanNote ? { note: cleanNote } : {}),
    ...(paidFromAccountId && (!supplierId || cents(paid) > 0) ? { paidFromAccountId: String(paidFromAccountId) } : {}),
    ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
    lines: lines.map((l) => ({
      itemId: l.itemId,
      quantity: Number(l.quantity),
      costPrice: Number(l.costPrice),
      ...(canSetPrice && l.sellingPrice !== '' && l.sellingPrice !== undefined ? { sellingPrice: Number(l.sellingPrice) } : {}),
      ...(l.lotCode && l.lotCode.trim() ? { batchNumber: l.lotCode.trim() } : {}),
    })),
  };
}

/** For a server without bills: the number and date go into the note, so they are not lost. */
export function noteWithBill({ billNumber = '', billDate = '', note = '' }) {
  const number = billNumber.trim();
  const date = billDate && billDate !== karachiDay() ? billDate : '';
  const bill = [number && `Bill ${number}`, date && (number ? `(${date})` : `Bill date ${date}`)].filter(Boolean).join(' ');
  return [bill, note.trim()].filter(Boolean).join('. ').slice(0, NOTE_MAX);
}

/**
 * Only for a server without POST /purchases: the POST /stock/add bodies, one
 * per line, in order. paidAmount (and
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
