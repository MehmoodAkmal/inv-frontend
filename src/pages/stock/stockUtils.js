import { idOf } from './stockShared';

/** 'out' (nothing left), 'low' (at or below the reorder level) or 'ok'. */
export function stockLevel(qty, reorderLevel) {
  const q = Number(qty) || 0;
  if (q <= 0) return 'out';
  if (q <= (Number(reorderLevel) || 0)) return 'low';
  return 'ok';
}

/**
 * One row per product, with a quantity for each shown branch and a total.
 * Status (isLow / isOut) is from the total; branchLow[branchId] is true when that
 * branch is at or below the product's reorder level.
 * items: GET /items, stock: GET /stock docs ({ branchId, itemId, quantity }),
 * branchIds: the branch columns to show.
 */
export function buildStockRows(items = [], stock = [], branchIds = []) {
  const qty = new Map(); // `${itemId}:${branchId}` -> quantity
  const itemsById = new Map();
  for (const s of stock) {
    const itemId = idOf(s.itemId);
    qty.set(`${itemId}:${idOf(s.branchId)}`, Number(s.quantity) || 0);
    // A product that has stock but is missing from the item list still shows up.
    if (s.itemId && typeof s.itemId === 'object' && !itemsById.has(itemId)) itemsById.set(itemId, s.itemId);
  }
  for (const it of items) itemsById.set(idOf(it), it);

  return [...itemsById.values()]
    .filter((it) => it.isActive !== false)
    .map((it) => {
      const id = idOf(it);
      const reorderLevel = Number(it.reorderLevel) || 0;
      const byBranch = {};
      let total = 0;
      for (const b of branchIds) {
        const q = qty.get(`${id}:${b}`) ?? 0;
        byBranch[b] = q;
        total += q;
      }
      // The status of a product comes from its TOTAL over the shown branches (Out only when
      // nothing is left anywhere). A branch that is short while the total is fine only gets a tint.
      total = Math.round(total * 1000) / 1000;
      const totalLevel = stockLevel(total, reorderLevel);
      const branchLow = {};
      for (const b of branchIds) branchLow[b] = stockLevel(byBranch[b], reorderLevel) !== 'ok';
      return {
        id,
        name: it.name ?? '',
        sku: it.sku ?? '',
        unit: it.unit ?? '',
        pack: it.pack ?? null,
        categoryId: idOf(it.categoryId),
        categoryName: it.categoryId?.name ?? '',
        reorderLevel,
        costPrice: Number(it.costPrice) || 0,
        byBranch,
        total,
        totalLevel,
        branchLow,
        isLow: totalLevel !== 'ok',
        isOut: totalLevel === 'out',
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Search (name or code), category and quick filter ('all' | 'low' | 'out'). */
export function filterStockRows(rows, { search = '', categoryId = 'all', quick = 'all' } = {}) {
  const q = search.trim().toLowerCase();
  return rows.filter((r) => {
    if (q && !r.name.toLowerCase().includes(q) && !r.sku.toLowerCase().includes(q)) return false;
    if (categoryId !== 'all' && r.categoryId !== categoryId) return false;
    if (quick === 'low' && !r.isLow) return false;
    if (quick === 'out' && !r.isOut) return false;
    return true;
  });
}

const ADJUST_REASON = /^Adjustment \(([a-z_]+)\)/;

/**
 * Plain-words description of a stock movement.
 * transfers: Map transferId -> transfer (with populated from/to branch names).
 * Returns { key, values, direction: 'in' | 'out' } for i18n.
 */
export function describeMovement(m, transfers = new Map()) {
  switch (m.type) {
    case 'purchase':
      return { key: 'stock.moves.stockIn', values: {}, direction: 'in' };
    case 'purchase_reversal':
      return { key: 'stock.moves.stockInUndone', values: {}, direction: 'out' };
    case 'sale':
      return { key: 'stock.moves.sold', values: {}, direction: 'out' };
    case 'sale_return':
      return { key: 'stock.moves.returned', values: {}, direction: 'in' };
    case 'transfer_out': {
      const tr = transfers.get(idOf(m.refId));
      const fromNote = /sent to (.+?)(?: — |$)/.exec(m.note ?? '')?.[1];
      const name = tr?.toBranchId?.name ?? fromNote;
      return name
        ? { key: 'stock.moves.sentTo', values: { branch: name }, direction: 'out' }
        : { key: 'stock.moves.sentOther', values: {}, direction: 'out' };
    }
    case 'transfer_in': {
      const tr = transfers.get(idOf(m.refId));
      // Stock coming back to the sender means the transfer was cancelled.
      if (tr && idOf(tr.fromBranchId) === idOf(m.branchId)) {
        return { key: 'stock.moves.cameBack', values: {}, direction: 'in' };
      }
      if (/cancelled/i.test(m.note ?? '')) return { key: 'stock.moves.cameBack', values: {}, direction: 'in' };
      const name = tr?.fromBranchId?.name;
      return name
        ? { key: 'stock.moves.receivedFrom', values: { branch: name }, direction: 'in' }
        : { key: 'stock.moves.receivedOther', values: {}, direction: 'in' };
    }
    case 'repack_out':
    case 'repack_in': {
      const out = m.type === 'repack_out';
      const name = /^Moved (?:to|from) "(.+)": 1 /.exec(m.note ?? '')?.[1];
      const key = out ? 'repackOut' : 'repackIn';
      return { key: `stock.moves.${key}${name ? '' : 'Other'}`, values: name ? { name } : {}, direction: out ? 'out' : 'in' };
    }
    case 'adjustment': {
      const reason = ADJUST_REASON.exec(m.note ?? '')?.[1];
      const up = (Number(m.newQuantity) || 0) >= (Number(m.previousQuantity) || 0);
      return { key: 'stock.moves.adjusted', values: { reason }, reasonKey: reason ? `adjustments.reasons.${reason}` : null, direction: up ? 'in' : 'out' };
    }
    default:
      return {
        key: 'stock.moves.other',
        values: {},
        direction: Number(m.newQuantity) < Number(m.previousQuantity) ? 'out' : 'in',
      };
  }
}
