/** Sales-to-review helpers (offline sales that sold more than the branch had). */

import { qtyText, soldByAmount, soldInPacks, unitIn } from '../../../utils/saleLine';
import { isWeighed } from '../../../utils/weight';
import { formatQty } from '../../stock/stockShared';

export const RESOLUTIONS = ['stock_corrected', 'accepted', 'stock_put_back'];

/** i18n key for a resolution: salesReview.resolution.stock_corrected | accepted | stock_put_back */
export const resolutionKey = (r) => `salesReview.resolution.${RESOLUTIONS.includes(r) ? r : 'pending'}`;

/** Lines that were short: [{ itemName, quantity, shortQuantity, had }] */
export function shortLines(sale) {
  const lines = sale?.shortLines ?? (sale?.items ?? []).filter((l) => l.shortQuantity > 0);
  return lines.map((l) => ({
    itemName: l.itemName,
    ...(unitIn(sale, l) ? { unit: unitIn(sale, l) } : {}),
    quantity: Number(l.quantity ?? 0),
    shortQuantity: Number(l.shortQuantity ?? 0),
    had: Math.max(0, Number(l.quantity ?? 0) - Number(l.shortQuantity ?? 0)),
  }));
}

function soldAs(l) {
  const unit = l.unit ? { unit: l.unit } : {};
  if (soldInPacks(l)) return { packs: l.packs, packName: l.packName, packPrice: l.packPrice, quantity: l.quantity, ...unit };
  return soldByAmount(l) ? { amount: l.amount, quantity: l.quantity, ...unit } : {};
}

export const personName = (p) => [p?.firstName, p?.lastName].filter(Boolean).join(' ');

/** When the sale really happened (a closed month moves createdAt to the sync time). */
export const soldTime = (sale) => sale?.soldAtOriginal ?? sale?.createdAt;

/**
 * Lines charged at a price the seller may not set: [{ itemName, sellingPrice, listPrice }], with how the
 * line was sold (packs…, or amount and quantity) when it was in packs or by amount.
 */
export function priceLines(sale) {
  return (sale?.items ?? [])
    .filter((l) => l.listPrice !== null && l.listPrice !== undefined)
    .map((l) => ({ itemName: l.itemName, sellingPrice: Number(l.sellingPrice ?? 0), listPrice: Number(l.listPrice), ...soldAs(l) }));
}

/** Open-price lines sold below their lowest price: [{ itemName, sellingPrice, lowestPrice }] */
export function lowPriceLines(sale) {
  return (sale?.items ?? [])
    .filter((l) => Number(l.lowestPrice) > 0)
    .map((l) => ({ itemName: l.itemName, sellingPrice: Number(l.sellingPrice ?? 0), lowestPrice: Number(l.lowestPrice) }));
}

/**
 * Why the sale is waiting: 'short_stock' | 'price_changed' | 'day_closed' | 'discount_high' |
 * 'below_cost' | 'price_low' | 'late_sync' | 'other_branch' | 'other_branch_customer' | 'branch_closed' | 'sold_before_count' (older sales may have none; a newer
 * server may send ones this app does not know).
 */
export const reviewReasons = (sale) => (Array.isArray(sale?.reviewReasons) ? sale.reviewReasons : []);

/** Reasons shown as one line each (salesReview.reasons.*), in order. The others show per product or per day. */
const LINE_REASONS = ['sold_before_count', 'discount_high', 'price_low', 'below_cost', 'other_branch', 'other_branch_customer', 'branch_closed', 'late_sync'];
const KNOWN_REASONS = ['short_stock', 'price_changed', 'day_closed', ...LINE_REASONS];

/** The reason lines for a sale; 'unknown' stands for any reason this version of the app can't name. */
export function reasonLines(sale) {
  const reasons = reviewReasons(sale);
  const lines = LINE_REASONS.filter((r) => reasons.includes(r));
  return reasons.some((r) => !KNOWN_REASONS.includes(r)) ? [...lines, 'unknown'] : lines;
}

/** Only the owner decides a sale with one of these (the server enforces it). */
export const OWNER_ONLY_REASONS = ['discount_high', 'price_low', 'below_cost', 'other_branch', 'other_branch_customer', 'sold_before_count'];

/**
 * Why this person can't decide the sale: 'ownerOnly' | 'ownSale' (they made it),
 * or null when they can. The owner can always decide.
 */
export function reviewBlockedBy(sale, user) {
  if (user?.role === 'admin') return null;
  if (reviewReasons(sale).some((r) => OWNER_ONLY_REASONS.includes(r))) return 'ownerOnly';
  const seller = sale?.createdBy?._id ?? sale?.createdBy;
  return seller && user?.id && String(seller) === String(user.id) ? 'ownSale' : null;
}

/** True when the sale landed in a day whose cash drawer was already closed. */
export const soldAfterDayClose = (sale) => reviewReasons(sale).includes('day_closed') || sale?.afterDayClose === true;

/**
 * "Stock corrected" only makes sense when something was short. Older sales
 * without reasons were all short-stock ones, so they keep the button.
 */
export const canCorrectStock = (sale) =>
  Array.isArray(sale?.reviewReasons) ? sale.reviewReasons.includes('short_stock') : true;

/** Made before a stock count that was already approved when the sale arrived, so its goods were taken off twice. */
export const soldBeforeCount = (sale) => reviewReasons(sale).includes('sold_before_count');

/** "1.5 kg", or "1,200" for pieces and where the unit is not known. */
export const shownQty = (l, t) => (isWeighed(l.unit) ? qtyText(l.quantity, l.unit, t) : formatQty(l.quantity));

/** The goods such a sale took from stock after the count: [{ itemId, itemName, quantity, countedAt }] */
export const countedLines = (sale) =>
  (Array.isArray(sale?.countedItems) ? sale.countedItems : [])
    .map((l) => ({ ...l, ...(unitIn(sale, l) ? { unit: unitIn(sale, l) } : {}), quantity: Number(l.quantity) || 0 }))
    .filter((l) => l.quantity > 0);

/**
 * The decisions to offer, main button first (salesReview.actions.*):
 * 'stock_put_back' | 'stock_corrected' | 'leave_stock' | 'accepted'.
 * Nothing taken from stock (all of it was short) means nothing to put back.
 */
export function reviewChoices(sale) {
  if (!soldBeforeCount(sale)) return [...(canCorrectStock(sale) ? ['stock_corrected'] : []), 'accepted'];
  return [
    ...(countedLines(sale).length ? ['stock_put_back'] : []),
    ...(canCorrectStock(sale) ? ['stock_corrected'] : []),
    'leave_stock',
  ];
}

/** Body of POST /sales/:id/review for a choice. Any choice but the put-back says that stock stays as it is. */
export function reviewBody(sale, choice, note) {
  return {
    resolution: choice === 'leave_stock' ? 'accepted' : choice,
    ...(soldBeforeCount(sale) && choice !== 'stock_put_back' ? { leaveStock: true } : {}),
    ...(note ? { note } : {}),
  };
}

/** The business day (Pakistan time) the sale belongs to, "YYYY-MM-DD"; '' when unknown. */
export function saleDay(sale) {
  const when = soldTime(sale);
  if (!when) return '';
  const d = new Date(when);
  if (Number.isNaN(d.getTime())) return '';
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** How many waiting sales Owner Home asks for, to word its row by reason (the total comes from the count). */
export const HOME_REVIEW_SAMPLE = 20;

/** The reasons Owner Home counts (home.attention.why.*), in the order it names them. */
export const HOME_REASONS = ['short_stock', 'day_closed', 'price_changed', 'price_low', 'below_cost', 'discount_high', 'late_sync', 'other_branch', 'other_branch_customer', 'branch_closed', 'sold_before_count', 'unknown'];

/**
 * Owner Home's "sales to review" row, by reason, from the first page of the
 * waiting list and the total count:
 *   { total, exact, stock, late, other, reasons, stockAllOffline }
 * - stock: sales that sold more than was in stock (short_stock). Older sales
 *   without reasons were all of that kind.
 * - late:  sales that came in after their day was closed (day_closed).
 * - other: sales with any other reason (a changed or too low price, big
 *   discount, below cost, sent late, another branch, or one this app does not know).
 * - reasons: how many sales have each reason, e.g. { short_stock: 2, price_low: 1 };
 *   'unknown' stands for any this version of the app can't name.
 * - exact: false when the list is only part of the total, so the counts by
 *   reason are not known and the row should use the neutral wording.
 * - stockAllOffline: every stock sale was made offline (older sales were).
 * A sale with more than one reason counts in each.
 */
export function reviewQueueSummary(list = [], total = list.length) {
  const rows = Array.isArray(list) ? list : [];
  const count = Math.max(Number(total) || 0, rows.length);
  const reasons = {};
  let stock = 0;
  let late = 0;
  let other = 0;
  let stockAllOffline = true;
  for (const sale of rows) {
    const legacy = !Array.isArray(sale?.reviewReasons);
    const why = new Set(legacy ? ['short_stock'] : sale.reviewReasons.map((r) => (KNOWN_REASONS.includes(r) ? r : 'unknown')));
    if (sale?.afterDayClose === true) why.add('day_closed');
    for (const reason of why) reasons[reason] = (reasons[reason] ?? 0) + 1;
    if (why.has('short_stock')) {
      stock += 1;
      if (!legacy && sale.offline !== true) stockAllOffline = false;
    }
    if (why.has('day_closed')) late += 1;
    if ([...why].some((reason) => reason !== 'short_stock' && reason !== 'day_closed')) other += 1;
  }
  return { total: count, exact: rows.length >= count, stock, late, other, reasons, stockAllOffline };
}
