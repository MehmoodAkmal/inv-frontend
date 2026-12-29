import { isBelowCost } from '../../../forms/rules';

/**
 * Add / edit product form: plain helpers (no React), so they are easy to test.
 *
 * form: { name, categoryId, sku, barcode, unit, costPrice, sellingPrice,
 *         reorderLevel, dailyRate, stockRows: [{ key, branchId, quantity }] }
 * Numbers are kept as the strings typed; '' = not filled in.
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
      sellingPrice: str(item.sellingPrice),
      reorderLevel: str(item.reorderLevel),
      dailyRate: item.dailyRate === true,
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
 * such a product's price fixed again may not.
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
  if (form.sellingPrice === '') errors.sellingPrice = 'priceRequired';
  else if (toAmount(form.sellingPrice) === null) errors.sellingPrice = 'amount';
  else if (
    !form.dailyRate &&
    !errors.costPrice &&
    sellsBelowCost(form) &&
    (initial?.dailyRate || pricesChanged(form, initial))
  ) {
    errors.sellingPrice = 'validation.priceBelowCost';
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
 * '' so the server removes it. A daily product's price is only sent when it was
 * changed here: a form left open must not bring back an older rate.
 */
export function buildPayload(form, { isEdit = false, initial = null, skuEdited = false, withStock = false, costHidden = false } = {}) {
  const keepRate =
    isEdit && Boolean(form.dailyRate || initial?.dailyRate) && samePrice(form.sellingPrice, initial?.sellingPrice);
  const body = {
    name: form.name.trim(),
    categoryId: form.categoryId,
    unit: form.unit,
    ...(costHidden ? {} : { costPrice: Number(form.costPrice) }),
    ...(keepRate ? {} : { sellingPrice: Number(form.sellingPrice) }),
    reorderLevel: toAmount(form.reorderLevel) ?? 0,
  };
  if (Boolean(form.dailyRate) !== Boolean(initial?.dailyRate)) body.dailyRate = form.dailyRate;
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
