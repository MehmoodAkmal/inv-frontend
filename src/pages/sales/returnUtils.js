const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const roundQty = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
// Money of qty x price like the server: float noise removed for part quantities (2.5 x 19.99 = 49.98)
const lineMoney = (qty, price) =>
  Number.isInteger(qty) ? round2(qty * price) : Math.round(Number((qty * price * 100).toFixed(6))) / 100;
const idOf = (ref) => String(ref?._id ?? ref ?? '');

/** Units of a sale line not yet returned. */
export const returnableOf = (line) => Math.max(0, roundQty((Number(line.quantity) || 0) - (Number(line.returnedQuantity) || 0)));

/**
 * Sale lines grouped by product (a product can appear on more than one line).
 * Returns [{ itemId, itemName, sold, returned, max, price }]
 */
export function returnableItems(sale) {
  const byItem = new Map();
  for (const l of sale?.items ?? []) {
    const id = idOf(l.itemId);
    const cur = byItem.get(id) ?? { itemId: id, itemName: l.itemName, unit: l.unit ?? l.itemId?.unit ?? null, sold: 0, returned: 0, max: 0, price: Number(l.sellingPrice) || 0 };
    cur.sold = roundQty(cur.sold + (Number(l.quantity) || 0));
    cur.returned = roundQty(cur.returned + (Number(l.returnedQuantity) || 0));
    cur.max = roundQty(cur.max + returnableOf(l));
    byItem.set(id, cur);
  }
  return [...byItem.values()];
}

/** True when nothing more can be returned on this sale. */
export const fullyReturned = (sale) => returnableItems(sale).every((i) => i.max === 0);

/**
 * The refund for the quantities typed, the same way the server works it out:
 * each unit at its sale price, minus its share of the sale's discount; a
 * return that completes the sale gives back exactly what is left.
 * qty: { [itemId]: number }
 */
export function refundFor(sale, qty = {}) {
  const subtotal = Number(sale?.subtotal) || 0;
  const discount = Number(sale?.discount) || 0;
  const left = new Map(Object.entries(qty).map(([k, v]) => [k, Math.max(0, Number(v) || 0)]));
  const returnedNow = new Map();
  let gross = 0;
  let discountShare = 0;
  let refund = 0;

  for (const line of sale?.items ?? []) {
    const id = idOf(line.itemId);
    const want = left.get(id) ?? 0;
    if (want <= 0) continue;
    const take = Math.min(returnableOf(line), want);
    if (take <= 0) continue;
    left.set(id, roundQty(want - take));
    returnedNow.set(line, take);
    const g = lineMoney(take, Number(line.sellingPrice) || 0);
    const share = subtotal > 0 ? round2((discount * g) / subtotal) : 0;
    gross = round2(gross + g);
    discountShare = round2(discountShare + share);
    refund = round2(refund + round2(g - share));
  }

  const completes =
    returnedNow.size > 0 &&
    (sale?.items ?? []).every((l) => (Number(l.returnedQuantity) || 0) + (returnedNow.get(l) ?? 0) >= (Number(l.quantity) || 0) - 0.0005);
  if (completes) {
    refund = round2((Number(sale.totalAmount) || 0) - (Number(sale.returnedAmount) || 0));
    discountShare = round2(gross - refund);
  }
  return { gross, discountShare, refund: Math.max(0, refund), completes };
}

/**
 * Where the money goes: credit sales lower what the customer owes (up to
 * their balance), anything else is paid back in cash.
 */
export function settlementFor(sale, refund, customerBalance) {
  if (sale?.paymentType === 'credit' && sale?.customerId) {
    if (typeof customerBalance === 'number') {
      const credit = round2(Math.min(refund, Math.max(0, customerBalance)));
      return { kind: 'credit', credit, cash: round2(refund - credit) };
    }
    return { kind: 'credit', credit: refund, cash: 0 };
  }
  return { kind: 'cash', credit: 0, cash: refund };
}

/** 'none' | 'partial' | 'full' */
export const returnStatusOf = (sale) => sale?.returnStatus ?? 'none';
