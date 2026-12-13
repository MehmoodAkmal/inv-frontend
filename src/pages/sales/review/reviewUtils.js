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

/** Why the sale is waiting: 'short_stock' | 'price_changed' | 'day_closed' (older sales may have none). */
export const reviewReasons = (sale) => (Array.isArray(sale?.reviewReasons) ? sale.reviewReasons : []);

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
