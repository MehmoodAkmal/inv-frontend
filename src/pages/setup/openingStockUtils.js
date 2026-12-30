import { badFraction } from '../../utils/quantity';

/**
 * Opening-stock grid: { [branchId]: { [itemId]: { qty: '12', cost: '450' } } }.
 * qty is a whole-number string ('' = nothing to add), cost a money string.
 */

/** A branch's row for one product, with the product's cost price as the default. */
export function cellFor(grid, branchId, item) {
  const id = String(item._id);
  const cell = grid?.[branchId]?.[id];
  return {
    qty: cell?.qty ?? '',
    cost: cell?.cost ?? (item.costPrice !== undefined && item.costPrice !== null ? String(item.costPrice) : ''),
  };
}

/** Change one cell, returning a new grid. */
export function setCell(grid, branchId, itemId, patch) {
  const branch = grid[branchId] ?? {};
  return { ...grid, [branchId]: { ...branch, [itemId]: { ...branch[itemId], ...patch } } };
}

/** Copy one branch's quantities and costs to every other branch in `branchIds`. */
export function copyToAllBranches(grid, fromBranchId, branchIds, items) {
  const source = {};
  for (const item of items ?? []) source[String(item._id)] = { ...cellFor(grid, fromBranchId, item) };
  const next = { ...grid };
  for (const id of branchIds) {
    if (id === fromBranchId) continue;
    next[id] = Object.fromEntries(Object.entries(source).map(([k, v]) => [k, { ...v }]));
  }
  return next;
}

/** Rows to send to POST /stock/add: every cell with a quantity above 0. */
export function rowsToSave(grid, branchIds, items) {
  const rows = [];
  for (const branchId of branchIds) {
    for (const item of items ?? []) {
      const { qty, cost } = cellFor(grid, branchId, item);
      const quantity = Number(qty);
      if (!qty || !Number.isFinite(quantity) || quantity <= 0) continue;
      const costPrice = cost === '' ? undefined : Number(cost);
      rows.push({
        branchId,
        itemId: String(item._id),
        quantity,
        ...(Number.isFinite(costPrice) ? { costPrice } : {}),
      });
    }
  }
  return rows;
}

/** A row with a fraction of a piece, bag or box: nothing is saved until it is fixed. */
export const hasBadFraction = (grid, branchIds, items) =>
  branchIds.some((branchId) => (items ?? []).some((item) => badFraction(cellFor(grid, branchId, item).qty, item.unit)));

/** Number of products with a quantity entered, per branch. */
export function countEntered(grid, branchId, items) {
  return (items ?? []).filter((item) => Number(cellFor(grid, branchId, item).qty) > 0).length;
}
