/** Sales-to-review helpers (offline sales that sold more than the branch had). */

export const RESOLUTIONS = ['stock_corrected', 'accepted'];

/** i18n key for a resolution: salesReview.resolution.stock_corrected | accepted */
export const resolutionKey = (r) => `salesReview.resolution.${RESOLUTIONS.includes(r) ? r : 'pending'}`;

/** Lines that were short: [{ itemName, quantity, shortQuantity, had }] */
export function shortLines(sale) {
  const lines = sale?.shortLines ?? (sale?.items ?? []).filter((l) => l.shortQuantity > 0);
  return lines.map((l) => ({
    itemName: l.itemName,
    quantity: Number(l.quantity ?? 0),
    shortQuantity: Number(l.shortQuantity ?? 0),
    had: Math.max(0, Number(l.quantity ?? 0) - Number(l.shortQuantity ?? 0)),
  }));
}

export const personName = (p) => [p?.firstName, p?.lastName].filter(Boolean).join(' ');

/** When the sale really happened (a closed month moves createdAt to the sync time). */
export const soldTime = (sale) => sale?.soldAtOriginal ?? sale?.createdAt;

/** Lines charged at a price the seller may not set: [{ itemName, sellingPrice, listPrice }] */
export function priceLines(sale) {
  return (sale?.items ?? [])
    .filter((l) => l.listPrice !== null && l.listPrice !== undefined)
    .map((l) => ({ itemName: l.itemName, sellingPrice: Number(l.sellingPrice ?? 0), listPrice: Number(l.listPrice) }));
}

/** Why the sale is waiting: 'short_stock' | 'price_changed' | 'day_closed' | 'discount_high' | 'below_cost' (older sales may have none). */
export const reviewReasons = (sale) => (Array.isArray(sale?.reviewReasons) ? sale.reviewReasons : []);

/** The reasons about money the seller gave away, in the order they are shown. */
export const MONEY_REASONS = ['discount_high', 'below_cost'];
export const moneyReasons = (sale) => MONEY_REASONS.filter((r) => reviewReasons(sale).includes(r));

/** True when the sale landed in a day whose cash drawer was already closed. */
export const soldAfterDayClose = (sale) => reviewReasons(sale).includes('day_closed') || sale?.afterDayClose === true;

/**
 * "Stock corrected" only makes sense when something was short. Older sales
 * without reasons were all short-stock ones, so they keep the button.
 */
export const canCorrectStock = (sale) =>
  Array.isArray(sale?.reviewReasons) ? sale.reviewReasons.includes('short_stock') : true;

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

/**
 * Owner Home's "sales to review" row, by reason, from the first page of the
 * waiting list and the total count:
 *   { total, exact, stock, late, other, stockAllOffline }
 * - stock: sales that sold more than was in stock or at a price not allowed
 *   (short_stock / price_changed). Older sales without reasons count here.
 * - late:  sales that came in after their day was closed (day_closed).
 * - other: sales with a discount over the seller's limit or sold below cost
 *   (discount_high / below_cost); they use the neutral wording.
 * - exact: false when the list is only part of the total, so the counts by
 *   reason are not known and the row should use the neutral wording.
 * - stockAllOffline: every stock sale was made offline (older sales were).
 * A sale with both kinds of reason counts in both.
 */
export function reviewQueueSummary(list = [], total = list.length) {
  const rows = Array.isArray(list) ? list : [];
  const count = Math.max(Number(total) || 0, rows.length);
  let stock = 0;
  let late = 0;
  let other = 0;
  let stockAllOffline = true;
  for (const sale of rows) {
    const legacy = !Array.isArray(sale?.reviewReasons);
    const reasons = legacy ? ['short_stock'] : sale.reviewReasons;
    if (reasons.includes('short_stock') || reasons.includes('price_changed')) {
      stock += 1;
      if (!legacy && sale.offline !== true) stockAllOffline = false;
    }
    if (reasons.includes('day_closed') || sale?.afterDayClose === true) late += 1;
    if (MONEY_REASONS.some((r) => reasons.includes(r))) other += 1;
  }
  return { total: count, exact: rows.length >= count, stock, late, other, stockAllOffline };
}
