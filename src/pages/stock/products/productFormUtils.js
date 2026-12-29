import { isBelowCost } from '../../../forms/rules';
import { noPrice } from '../../../utils/openPrice';

/**
 * Add / edit product form: plain helpers (no React), so they are easy to test.
 *
 * form: { name, categoryId, sku, barcode, unit, costPrice, sellingPrice,
 *         reorderLevel, dailyRate, openPrice, minPrice,
 *         stockRows: [{ key, branchId, quantity }] }
 * Numbers are kept as the strings typed; '' = not filled in.
 * openPrice: sellingPrice is the usual price and may be empty (saved as 0).
 */

export const UNITS = ['piece', 'kg', 'bag', 'litre', 'box'];

let rowCounter = 0;
/** One "stock you have now" row. */
export function newStockRow(branchId = '') {
  rowCounter += 1;
  return { key: `row-${rowCounter}`, branchId, quantity: '' };
}

const str = (v) => (v === undefined || v === null ? '' : String(v));

/** Starting values: an existing product (edit) or a blank one (add). */
export function initialForm({ item = null, categoryId = '', branchId = '' } = {}) {
  if (item) {
    return {
      name: item.name ?? '',
      categoryId: str(item.categoryId?._id ?? item.categoryId),
      sku: item.sku ?? '',
      barcode: item.barcode ?? '',
      unit: item.unit || 'piece',
      costPrice: str(item.costPrice),
      sellingPrice: noPrice(item) ? '' : str(item.sellingPrice),
      reorderLevel: str(item.reorderLevel),
      dailyRate: item.dailyRate === true,
      openPrice: item.openPrice === true,
      minPrice: str(item.minPrice),
      stockRows: [],
    };
  }
  return {
    name: '',
    categoryId,
    sku: '',
    barcode: '',
    unit: 'piece',
    costPrice: '',
    sellingPrice: '',
    reorderLevel: '',
    dailyRate: false,
    openPrice: false,
    minPrice: '',
    stockRows: [newStockRow(branchId)],
  };
}

/** A number >= 0 from a typed string, or null when empty / not a number. */
export function toAmount(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** True when both prices are filled in and the product would sell at a loss. */
export function sellsBelowCost(form) {
  return isBelowCost(toAmount(form.costPrice), toAmount(form.sellingPrice));
}

const samePrice = (a, b) => {
  const x = toAmount(a);
  const y = toAmount(b);
  return x === null || y === null ? String(a ?? '') === String(b ?? '') : x === y;
};

/**
 * True when a price was changed from the saved product (edit), or always when
 * adding. The below-cost rule only fires then, so an old product that already
 * sells below cost can still be renamed.
 */
export function pricesChanged(form, initial) {
  if (!initial) return true;
  return !samePrice(form.costPrice, initial.costPrice) || !samePrice(form.sellingPrice, initial.sellingPrice);
}

const sameType = (form, initial) =>
  Boolean(form.dailyRate) === Boolean(initial?.dailyRate) && Boolean(form.openPrice) === Boolean(initial?.openPrice);

/** Lowest price typed, or null: empty and 0 both mean there is none. */
const lowestOf = (form) => toAmount(form?.minPrice) || null;

/** Rows that carry stock: quantity above zero. */
export const filledRows = (rows) => (rows ?? []).filter((r) => r.quantity !== '' && Number(r.quantity) > 0);

/** qty × cost of the stock entered (0 when the cost is not filled in yet). */
export function stockValue(rows, costPrice) {
  const cost = toAmount(costPrice) ?? 0;
  return filledRows(rows).reduce((sum, r) => sum + Number(r.quantity) * cost, 0);
}

/**
 * Error keys (i18n, under productForm.errors, or a full 'validation.*' key) by
 * field. Stock row errors are under `rows[key]`. Empty object = OK to save.
 * initial: the saved product's form (edit); the selling-below-cost check then
 * only runs when a price was changed. A daily rate may be below cost; making
 * such a product's price fixed again may not. An open price may be empty; when
 * there is one, it may not be below cost or below the lowest price for staff.
 */
export function validateProduct(form, { withStock = false, initial = null, costHidden = false } = {}) {
  const errors = {};
  if (form.name.trim().length < 2) errors.name = 'name';
  if (!form.categoryId) errors.categoryId = 'category';
  if (!form.unit) errors.unit = 'unit';
  // costHidden: an editor who may not see costs; the saved cost is left alone
  if (costHidden) {
    /* no cost rules */
  } else if (form.costPrice === '') errors.costPrice = 'costRequired';
  else if (toAmount(form.costPrice) === null) errors.costPrice = 'amount';
  // 0 was "no usual price" while the price was open: any other type needs a real one
  const needsPrice = Boolean(initial?.openPrice) && toAmount(form.sellingPrice) === 0;
  if (!form.openPrice && (form.sellingPrice === '' || needsPrice)) errors.sellingPrice = 'priceRequired';
  else if (form.sellingPrice !== '' && toAmount(form.sellingPrice) === null) errors.sellingPrice = 'amount';
  else if (
    !form.dailyRate &&
    !(form.openPrice && toAmount(form.sellingPrice) === 0) &&
    !errors.costPrice &&
    sellsBelowCost(form) &&
    (!sameType(form, initial) || pricesChanged(form, initial))
  ) {
    errors.sellingPrice = 'validation.priceBelowCost';
  }
  if (form.openPrice) {
    const usual = toAmount(form.sellingPrice);
    const lowest = lowestOf(form);
    const lowestChanged = lowest !== lowestOf(initial);
    if (form.minPrice !== '' && toAmount(form.minPrice) === null) errors.minPrice = 'amount';
    else if (
      !errors.sellingPrice && usual > 0 && lowest !== null && usual < lowest &&
      (lowestChanged || !samePrice(form.sellingPrice, initial?.sellingPrice))
    ) {
      errors[lowestChanged ? 'minPrice' : 'sellingPrice'] = 'usualBelowLowest';
    }
  }
  if (form.reorderLevel !== '' && toAmount(form.reorderLevel) === null) errors.reorderLevel = 'amount';

  if (withStock) {
    const rows = {};
    const seen = new Set();
    for (const row of form.stockRows ?? []) {
      const hasQty = row.quantity !== '';
      if (hasQty && !(Number(row.quantity) > 0)) rows[row.key] = 'quantity';
      else if (hasQty && !row.branchId) rows[row.key] = 'branch';
      else if (row.branchId && seen.has(row.branchId)) rows[row.key] = 'duplicate';
      if (row.branchId && hasQty) seen.add(row.branchId);
    }
    if (Object.keys(rows).length) errors.rows = rows;
  }
  return errors;
}

/**
 * Body for POST /items (add) or PUT /items/:id (edit). `initial` is the saved
 * product's form (edit): a barcode that was there and is empty now is sent as
 * '' so the server removes it. The price of a daily or open product is only sent
 * when it was changed here: a form left open must not bring back an older rate.
 * openPrice and minPrice are only sent when changed; switching one type on
 * switches the other off on the server.
 */
export function buildPayload(form, { isEdit = false, initial = null, skuEdited = false, withStock = false, costHidden = false } = {}) {
  const notFixed = form.dailyRate || initial?.dailyRate || form.openPrice || initial?.openPrice;
  const keepRate = isEdit && Boolean(notFixed) && samePrice(form.sellingPrice, initial?.sellingPrice);
  const body = {
    name: form.name.trim(),
    categoryId: form.categoryId,
    unit: form.unit,
    ...(costHidden ? {} : { costPrice: Number(form.costPrice) }),
    ...(keepRate ? {} : { sellingPrice: Number(form.sellingPrice) }),
    reorderLevel: toAmount(form.reorderLevel) ?? 0,
  };
  if (!sameType(form, initial)) {
    if (form.openPrice) body.openPrice = true;
    else if (form.dailyRate) body.dailyRate = true;
    else if (initial.openPrice) body.openPrice = false;
    else body.dailyRate = false;
  }
  if (form.openPrice && lowestOf(form) !== lowestOf(initial)) body.minPrice = lowestOf(form);
  const sku = form.sku.trim();
  // Add: a suggested SKU the owner did not touch is left to the server, which
  // makes the same code (and never one that was taken a moment ago).
  if (sku && (isEdit || skuEdited)) body.sku = sku;
  const barcode = form.barcode.trim();
  if (barcode || (isEdit && initial?.barcode)) body.barcode = barcode;

  if (!isEdit && withStock) {
    const rows = filledRows(form.stockRows).filter((r) => r.branchId);
    if (rows.length) body.openingStock = rows.map((r) => ({ branchId: r.branchId, quantity: Number(r.quantity) }));
  }
  return body;
}
