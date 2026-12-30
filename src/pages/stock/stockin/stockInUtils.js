/** Pure helpers for Stock in (receiving stock, optionally from a supplier). */
import { isBelowCost } from '../../../forms/rules';
import { karachiDay } from '../../../utils/dates';
import { isOpenPrice, noPrice } from '../../../utils/openPrice';
import { packCostText, packOf, packsToQty, unitCost } from '../../../utils/packs';
import { badFraction, roundQty } from '../../../utils/quantity';

const cents = (v) => Math.round((Number(v) || 0) * 100);

/**
 * A line bought in packs has inPacks, pack { name, size }, packs and packCost
 * (typed) instead of quantity and costPrice. pack is a copy: when the product's
 * own pack changes meanwhile, the numbers typed do not change with it.
 */
const wholePacks = (line) => Number.isInteger(Number(line.packs)) && Number(line.packs) > 0;

/** What comes into stock, in the product's unit (0 while it cannot be worked out). */
export const lineQty = (line) =>
  line.inPacks ? (wholePacks(line) ? packsToQty(line.packs, line.pack.size) : 0) : Number(line.quantity) || 0;

/** Cost of one unit as text, in full: 7,000 a bag of 48 → "145.83333333333334". */
export const lineCost = (line) => (line.inPacks ? unitCost(line.packCost, line.pack.size) : line.costPrice);

/** The boxes of a new line: in packs when the product has one. The cost is what was paid last. */
export function lineBoxes(item) {
  const pack = packOf(item);
  const cost = item?.costPrice ?? '';
  const loose = { quantity: '', costPrice: String(cost), savedCost: cost }; // may have more decimals than its box shows
  if (!pack) return loose;
  return { ...loose, inPacks: true, pack: { name: pack.name, size: pack.size }, packs: '', packCost: packCostText(cost, pack.size) };
}

/** Type the line in kg instead of bags, or back. What was typed is turned into the other form. */
export function switchLine(line, inPacks) {
  if (inPacks === Boolean(line.inPacks)) return line;
  if (!inPacks) {
    const cost = lineCost(line);
    return { ...line, inPacks, quantity: lineQty(line) ? String(lineQty(line)) : '', costPrice: cost, savedCost: cost };
  }
  const packs = Number(line.quantity) / line.pack.size;
  return { ...line, inPacks, packs: Number.isInteger(packs) && packs > 0 ? String(packs) : '', packCost: packCostText(line.costPrice, line.pack.size) };
}

/**
 * The product's pack is not the one of this line any more (PACK_CHANGED): the
 * new size, with the bags and the price typed. Without a pack now, the same
 * goods in kg. The same line when nothing is different.
 */
export function followPack(line, item) {
  const pack = packOf(item);
  if (!line.inPacks || (pack && pack.name === line.pack.name && Number(pack.size) === Number(line.pack.size))) return line;
  if (!pack) return { ...switchLine(line, false), pack: null };
  return { ...line, pack: { name: pack.name, size: pack.size } };
}

/** quantity × cost price of one line, in cents (bad input counts as 0). Rounded as the server does (lineAmount): 2.5 × 19.99 is 49.98. */
const lineCents = (line) => {
  if (line.inPacks) return wholePacks(line) && Number(line.packCost) >= 0 ? Number(line.packs) * cents(line.packCost) : 0;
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
 * with i18n keys. unitOf(line): the product's unit. hasErrors() tells if anything is wrong.
 */
export function validateStockIn({ branchId, lines = [], paid = '', withSupplier = false, canSetPrice = true, billDate = '', unitOf = () => undefined }) {
  const errors = { lines: {} };
  if (billDate && billDate > karachiDay()) errors.billDate = 'stockIn.errors.billDateFuture';
  if (!branchId) errors.branch = 'stockIn.errors.branch';
  if (lines.length === 0) errors.items = 'stockIn.errors.noItems';
  for (const l of lines) {
    const e = {};
    const typed = l.inPacks ? l.packs : l.quantity;
    const q = Number(typed);
    if (typed === '' || !Number.isFinite(q) || q <= 0) e.quantity = 'stockIn.errors.quantity';
    else if (!l.inPacks && badFraction(typed, unitOf(l))) e.quantity = 'validation.qtyUnit';
    else if (l.inPacks && !wholePacks(l)) e.quantity = 'stockIn.errors.packsWhole';
    const cost = l.inPacks ? l.packCost : l.costPrice;
    const c = Number(cost);
    if (cost === '' || !Number.isFinite(c) || c < 0) e.costPrice = 'stockIn.errors.costPrice';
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
  const effectiveCost = line && lineCost(line);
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
      ...(l.inPacks
        ? { packs: Number(l.packs), packSize: Number(l.pack.size), packCost: Number(l.packCost) }
        : { quantity: Number(l.quantity), costPrice: Number(l.costPrice) }),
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
    // This way knows no packs: the same goods in the product's unit
    quantity: lineQty(l),
    costPrice: Number(lineCost(l)),
    ...(canSetPrice && l.sellingPrice !== '' && l.sellingPrice !== undefined ? { sellingPrice: Number(l.sellingPrice) } : {}),
    ...(l.lotCode && l.lotCode.trim() ? { batchNumber: l.lotCode.trim() } : {}),
    ...(supplierId ? { supplierId, paidAmount: parts[i] } : {}),
    ...(paidFromAccountId && (!supplierId || parts[i] > 0) ? { paidFromAccountId: String(paidFromAccountId) } : {}),
    ...(cleanNote ? { note: cleanNote } : {}),
  }));
}
