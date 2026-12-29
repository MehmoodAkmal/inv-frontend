import { noPrice } from '../../utils/openPrice';
import { roundQty } from '../../utils/quantity';
import { LOW_STOCK } from './parts/ProductGrid';
import { filterItems } from './scanner';

/** The product's own reorder level; 0 (the default) means nobody set one, then the rule of the Counter's tiles. */
export const lowLimit = (item) => (item?.reorderLevel > 0 ? item.reorderLevel : LOW_STOCK);

export function stockStatus(item) {
  const n = roundQty(item.stock);
  if (n <= 0) return 'out_of_stock';
  return n <= lowLimit(item) ? 'low_stock' : 'in_stock';
}

export function countByStatus(items) {
  const counts = { all: items.length, in_stock: 0, low_stock: 0, out_of_stock: 0 };
  for (const item of items) counts[stockStatus(item)] += 1;
  return counts;
}

/** By price; products without one come last in both directions. */
const byPrice = (direction) => (a, b) =>
  noPrice(a) - noPrice(b) || direction * (Number(a.sellingPrice ?? 0) - Number(b.sellingPrice ?? 0));

const SORTS = {
  name: null, // the catalog is already in name order
  least: (a, b) => Number(a.stock ?? 0) - Number(b.stock ?? 0),
  most: (a, b) => Number(b.stock ?? 0) - Number(a.stock ?? 0),
  cheap: byPrice(1),
  dear: byPrice(-1),
};
export const SORT_KEYS = Object.keys(SORTS);

/** Products for the search text (name, SKU, barcode or category), category chip, status and order. */
export function lookupItems(items, { query = '', categoryId = 'all', status = 'all', sort = 'name' }) {
  const q = query.trim().toLowerCase();
  const inCategory = filterItems(items, '', categoryId);
  const byText = q
    ? new Set([...filterItems(inCategory, q), ...inCategory.filter((i) => String(i.categoryName ?? '').toLowerCase().includes(q))])
    : null;
  const list = inCategory.filter((i) => (!byText || byText.has(i)) && (status === 'all' || stockStatus(i) === status));
  return SORTS[sort] ? list.sort(SORTS[sort]) : list;
}

/**
 * May this person look up stock? Same right as before ("stock: view"). While the
 * rights are not known (no connection yet) the page opens: it only shows what
 * the Counter shows this person anyway.
 */
export const canLookUpStock = (user, permissions) => user?.role === 'admin' || permissions?.stock?.view !== false;
