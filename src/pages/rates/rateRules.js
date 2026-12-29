import { isBelowCost } from '../../forms/rules';

/**
 * Today's rates: plain helpers (no React).
 *
 * items: GET /rates items; typed: { [itemId]: { value, lastRate } }, where
 * lastRate is the rate on screen when the owner started typing.
 * An empty field means "same as last".
 */

const valueOf = (typed, id) => (typed[id]?.value ?? '').trim();

/** The rate that will count for this product: what is typed, else its last rate. */
export const rateInUse = (item, typed) => {
  const raw = valueOf(typed, item.id);
  return raw === '' ? item.rate : Number(raw);
};

/** What Save would send now, and the numbers and errors around it. */
export function planRates(items = [], day, typed = {}) {
  const plan = { lines: [], changed: 0, same: 0, typedCount: 0, belowCost: 0, errors: {} };
  for (const item of items) {
    const isTyped = valueOf(typed, item.id) !== '';
    const rate = rateInUse(item, typed);
    const isSet = item.rateDay === day;
    if (!(rate > 0)) {
      // An old product without a price cannot be "same as last": it stays not set
      if (!isTyped) continue;
      plan.errors[item.id] = 'rates.aboveZero';
      plan.typedCount += 1;
      continue;
    }
    if (isBelowCost(item.costPrice, rate)) plan.belowCost += 1;
    const isNew = isTyped && rate !== item.rate;
    if (!isNew && isSet) continue;
    plan.lines.push({ itemId: item.id, rate, lastRate: item.rate });
    plan[isNew ? 'changed' : 'same'] += 1;
    if (isTyped) plan.typedCount += 1;
  }
  return plan;
}

/** Someone else changed this product's rate after the owner started typing. */
export function changedWhileTyping(item, typed) {
  if (valueOf(typed, item.id) === '') return false;
  return typed[item.id].lastRate !== item.rate && rateInUse(item, typed) !== item.rate;
}

const withItems = (data, items) => ({
  ...data,
  items,
  notSet: items.filter((i) => i.rateDay !== data.day).length,
});

/** The list after a save, until the server's own list arrives. */
export function applySaved(data, lines, day) {
  if (!data) return data;
  const rates = new Map(lines.map((l) => [l.itemId, l.rate]));
  return withItems(
    { ...data, day: day ?? data.day },
    data.items.map((i) => (rates.has(i.id) ? { ...i, rate: rates.get(i.id), rateDay: day ?? data.day } : i))
  );
}

/** The list after a 409: the new rates; a product that has no daily rate any more (null) goes. */
export function applyChanged(data, changed = []) {
  if (!data) return data;
  const rates = new Map(changed.map((c) => [c.itemId, c.rate]));
  return withItems(
    data,
    data.items
      .filter((i) => rates.get(i.id) !== null)
      .map((i) => (rates.has(i.id) ? { ...i, rate: rates.get(i.id) } : i))
  );
}
