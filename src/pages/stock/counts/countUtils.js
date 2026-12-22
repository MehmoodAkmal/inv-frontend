import { roundQty } from '../../../utils/quantity';
import { idOf, toQty } from '../stockShared';

const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/** counted − expected; null when either is missing. */
export function lineDifference(line) {
  if (!isNum(line?.countedQuantity) || !isNum(line?.expectedQuantity)) return null;
  return roundQty(Number(line.countedQuantity) - Number(line.expectedQuantity));
}

/**
 * Expected vs counted for a submitted count.
 * costById: Map itemId -> cost price (for the value of the difference).
 */
export function countSummary(lines = [], costById = new Map()) {
  const rows = lines.map((l) => {
    const id = idOf(l.itemId);
    const difference = lineDifference(l);
    const cost = Number(costById.get(id)) || 0;
    return {
      itemId: id,
      itemName: l.itemName,
      expected: isNum(l.expectedQuantity) ? Number(l.expectedQuantity) : null,
      counted: isNum(l.countedQuantity) ? Number(l.countedQuantity) : null,
      difference,
      value: difference === null ? 0 : Math.round(difference * cost * 100) / 100,
    };
  });
  const counted = rows.filter((r) => r.counted !== null);
  const diffs = rows.filter((r) => r.difference);
  return {
    rows,
    total: rows.length,
    countedCount: counted.length,
    differenceCount: diffs.length,
    extraQty: diffs.filter((r) => r.difference > 0).reduce((s, r) => s + r.difference, 0),
    missingQty: diffs.filter((r) => r.difference < 0).reduce((s, r) => s - r.difference, 0),
    netQty: roundQty(diffs.reduce((s, r) => s + r.difference, 0)),
    netValue: Math.round(diffs.reduce((s, r) => s + r.value, 0) * 100) / 100,
  };
}

/**
 * Lines whose typed value differs from what the server has, ready for
 * PUT /stock-counts/:id/lines. values: { [itemId]: string }
 */
export function changedLines(lines = [], values = {}) {
  const out = [];
  for (const l of lines) {
    const id = idOf(l.itemId);
    if (!(id in values)) continue;
    const typed = values[id] === '' ? null : toQty(values[id]);
    const saved = isNum(l.countedQuantity) ? Number(l.countedQuantity) : null;
    if (typed !== saved) out.push({ itemId: id, countedQuantity: typed });
  }
  return out;
}

/**
 * Server replies to save / submit / approve carry plain ids where the loaded
 * count had names (branch, category, people). Keep the names.
 */
export function keepPopulated(old, updated) {
  if (!old || !updated) return updated ?? old;
  const out = { ...updated };
  for (const [k, v] of Object.entries(old)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && v._id && String(v._id) === String(updated[k])) out[k] = v;
  }
  return out;
}
