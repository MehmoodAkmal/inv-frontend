import { useEffect, useReducer } from 'react';
import { minQty, qtyStep, roundQty, unitAllowsDecimals } from '../../utils/quantity';
import { isOpenPrice } from '../../utils/openPrice';
import { packOf } from '../../utils/packs';
import { byAmount, keyOf, lineMoney, packAsItem, packPriceAt, qtyForAmount, unitsOf } from './cartLines';
import { round2 } from './cartMath';

/**
 * The sale being rung up. Saved to localStorage on every change, so a reload
 * or a crash in the middle of a sale brings the cart back.
 *
 * qty is a whole number, or up to 3 decimals for kg and litre (see utils/quantity).
 * line: { itemId, name, sku, unit, listPrice, price, qty }
 *
 * A product with an open price (agreed with the customer) also has open: true,
 * agreed (someone set the price) and minPrice (lowest price for staff, or null).
 * Its listPrice is the usual price (0 = none) and its price is null until written.
 *
 * Lines sold by amount or in whole packs: see cartLines.js. selectedId is a line's
 * key (keyOf). weighAgain: the price of an amount line changed, so its weight did.
 */

/**
 * payment.moneyAccountId: where the money goes; null = the branch's cash
 * drawer. Any other account (JazzCash, bank…) is paid exactly, so `given`
 * stays empty (= the total, whatever the total becomes).
 */
export const EMPTY_PAYMENT = { type: 'cash', given: '', paidNow: '', customerId: null, moneyAccountId: null };

export const emptyCart = () => ({
  lines: [],
  selectedId: null,
  discount: { mode: 'amount', value: '' },
  payment: { ...EMPTY_PAYMENT },
  note: '',
});

const minPriceOf = (item) => (Number(item.minPrice) > 0 ? Number(item.minPrice) : null);

/** The line as the catalog wants it now; the same object when nothing is different. */
function followItem(line, item) {
  if (line.pack) return followPackItem(line, item);
  const price = item ? Number(item.sellingPrice) : NaN;
  if (!Number.isFinite(price) || price < 0) return line;
  let next;
  if (isOpenPrice(item)) {
    // A price someone set stays. So does the price of a product that was not open until now.
    const agreed = Number(line.price) > 0 && (line.open ? Boolean(line.agreed) : Number(line.price) !== price);
    next = { ...line, listPrice: price, price: agreed ? line.price : price || null, open: true, agreed, minPrice: minPriceOf(item) };
  } else {
    // An open product is never sold at 0, whatever an older server sends
    if (line.open && price === 0) return line;
    next = { ...line, listPrice: price, price };
    for (const key of ['open', 'agreed', 'minPrice']) delete next[key];
  }
  if (next.price !== line.price) next = withAmountAt(next);
  const keys = Object.keys(next);
  return keys.length === Object.keys(line).length && keys.every((k) => next[k] === line[k]) ? line : next;
}

/** A line in packs: the size and price of the pack now, or the same goods loose when the product has none any more. */
function followPackItem(line, item) {
  if (!item) return line;
  const pack = packOf(item);
  if (!pack) return { ...newLine(item), qty: unitsOf(line) };
  const { name, size, unit } = line.pack;
  const same = pack.name === name && Number(pack.size) === size && item.unit === unit;
  const { pack: was, ...rest } = line;
  const next = followItem(same ? rest : { ...rest, unit: pack.name }, packAsItem(item));
  return same && next === rest ? line : { ...next, pack: same ? was : packCopy(item) };
}

/** An amount line whose price changed: the total stays, the weight is another one, so it must be weighed again. */
function withAmountAt(line) {
  if (!byAmount(line)) return line;
  const qty = qtyForAmount(line.amount, line.price);
  if (qty > 0) return { ...line, qty, weighAgain: true };
  return withQty(line, line.qty); // too little to weigh at this price: the weight stays instead
}

/** The line with a quantity typed by hand: no longer an exact amount. */
function withQty(line, qty) {
  const next = { ...line, qty };
  delete next.amount;
  delete next.weighAgain;
  return next;
}

const packCopy = (item) => ({ name: packOf(item).name, size: Number(packOf(item).size), unit: item.unit });

function newLine(item) {
  const price = Number(item.sellingPrice) || 0;
  return {
    itemId: item.id,
    name: item.name,
    sku: item.sku ?? null,
    unit: item.unit ?? '',
    listPrice: price,
    price,
    qty: 1,
    ...(isOpenPrice(item) ? { price: price || null, open: true, agreed: false, minPrice: minPriceOf(item) } : {}),
  };
}

/** A new line in packs. unitPrice: what was agreed for one unit of an open product. */
function newPackLine(item, unitPrice) {
  const line = { ...newLine(packAsItem(item)), pack: packCopy(item) };
  const price = line.open ? packPriceAt(item, unitPrice) : null;
  return price && price !== line.price ? { ...line, price, agreed: true } : line;
}

/** Two lines of the same goods as one. With an exact amount in it, the money is added up and gives the weight. */
function joined(a, b) {
  if (!byAmount(a) && !byAmount(b)) return { ...a, qty: roundQty(a.qty + b.qty) };
  const amount = round2(lineMoney(a) + lineMoney({ ...b, price: a.price }));
  return { ...a, amount, qty: qtyForAmount(amount, a.price) };
}

const followed = (lines, items) => lines.map((l) => followItem(l, items[l.itemId]));

/** The cart lines after a new catalog; the same array when nothing is different. Items missing from it are left alone. */
export function followCatalog(lines, items) {
  if (!items) return lines;
  const next = followed(lines, items);
  if (!next.some((l, i) => l !== lines[i])) return lines;
  // A line in packs that became loose joins the loose line that was there
  const out = [];
  for (const line of next) {
    const at = out.findIndex((l) => keyOf(l) === keyOf(line));
    if (at < 0) out.push(line);
    else out[at] = joined(out[at], line);
  }
  return out;
}

/**
 * Cart lines the catalog gives another price: [{ itemId, name, price }] with the
 * new price. Also: amount and qty when the weight of an amount changed, pack for
 * a line in packs, and packGone with qty when that is loose now.
 */
export function repricedLines(lines, items) {
  if (!items) return [];
  return followed(lines, items).flatMap((n, i) => {
    const l = lines[i];
    if (n === l) return [];
    const told = { itemId: n.itemId, name: n.name, price: n.price };
    if (l.pack && !n.pack) return [{ ...told, packGone: true, qty: n.qty, unit: n.unit }];
    if (n.price === null || (Number(l.price) === n.price && (l.open || n.open))) return [];
    if (n.pack) return [{ ...told, pack: n.pack }];
    return [byAmount(n) ? { ...told, amount: n.amount, qty: n.qty, unit: n.unit } : told];
  });
}

/** The line an action is about. Loose lines have the product's id as their key. */
export const keyIn = (action) => action.key ?? action.itemId;

export function cartReducer(state, action) {
  switch (action.type) {
    case 'add': {
      // qty: a weight from the weight box, 1 for a tap. amount: that weight was
      // asked for by money. packs: whole packs instead (unitPrice: see newPackLine).
      // replace: the key of a line this one takes the place of.
      const { item, qty = 1, amount = null, packs = 0, unitPrice, replace } = action;
      const added = packs ? { ...newPackLine(item, unitPrice), qty: packs } : { ...newLine(item), qty, ...(amount === null ? {} : { amount }) };
      const key = keyOf(added);
      const kept = replace ? state.lines.filter((l) => keyOf(l) !== replace) : state.lines;
      const lines = kept.some((l) => keyOf(l) === key) ? kept.map((l) => (keyOf(l) === key ? joined(l, added) : l)) : [...kept, added];
      return { ...state, lines, selectedId: key };
    }
    case 'setQty': {
      // kg and litre take up to 3 decimals; piece, bag and box stay whole
      const key = keyIn(action);
      const line = state.lines.find((l) => keyOf(l) === key);
      const decimal = unitAllowsDecimals(line?.unit);
      const typed = Number(action.qty);
      const qty = decimal ? roundQty(typed) : Math.floor(typed);
      if (!line || !(qty >= minQty(line.unit))) return state;
      return { ...state, lines: state.lines.map((l) => (l === line ? withQty(l, qty) : l)), selectedId: key };
    }
    case 'setAmount': {
      // An exact amount for a loose line that has a price
      const key = keyIn(action);
      const line = state.lines.find((l) => keyOf(l) === key);
      const amount = round2(action.amount);
      const qty = line && !line.pack ? qtyForAmount(amount, line.price) : 0;
      if (!(qty > 0)) return state;
      return { ...state, lines: state.lines.map((l) => (l === line ? { ...withQty(l, qty), amount } : l)), selectedId: key };
    }
    case 'step': {
      // + and - move by 1 (0.5 for kg and litre); a line that reaches 0 is removed
      const key = keyIn(action);
      const lines = state.lines
        .map((l) => (keyOf(l) === key ? withQty(l, roundQty(l.qty + action.delta * qtyStep(l.unit))) : l))
        .filter((l) => l.qty >= minQty(l.unit));
      return { ...state, lines, selectedId: selectable(lines, key) };
    }
    case 'remove': {
      const lines = state.lines.filter((l) => keyOf(l) !== keyIn(action));
      return { ...state, lines, selectedId: state.selectedId === keyIn(action) ? selectable(lines, null) : state.selectedId };
    }
    case 'setPrice': {
      const price = Number(action.price);
      if (!Number.isFinite(price) || price < 0) return state;
      const set = (l) => {
        if (!l.open) return { ...l, price: round2(price) };
        if (!(round2(price) > 0)) return l;
        const next = { ...l, price: round2(price), agreed: true };
        return next.price === l.price ? next : withAmountAt(next);
      };
      return { ...state, lines: state.lines.map((l) => (keyOf(l) === keyIn(action) ? set(l) : l)) };
    }
    case 'reprice': {
      // The catalog is the only source of prices at the Counter, except a price
      // agreed on an open product. Same object back when nothing moved, so the
      // effect that dispatches this never loops.
      const lines = followCatalog(state.lines, action.items);
      if (lines === state.lines) return state;
      // The chosen line may have joined the loose one
      const chosen = [state.selectedId, String(state.selectedId ?? '').replace(/:pack$/, '')].find((key) => lines.some((l) => keyOf(l) === key));
      return { ...state, lines, selectedId: chosen ?? state.selectedId };
    }
    case 'select':
      return { ...state, selectedId: keyIn(action) };
    case 'discount':
      return { ...state, discount: { ...state.discount, ...action.patch } };
    case 'payment': {
      const payment = { ...state.payment, ...action.patch };
      if (!payment.moneyAccountId) payment.moneyAccountId = null;
      // Not the drawer: no cash is handed over, so the amount given is the total
      else payment.given = '';
      return { ...state, payment };
    }
    case 'note':
      return { ...state, note: action.note };
    case 'clear':
      return emptyCart();
    default:
      return state;
  }
}

/** The key to select: this one while its line is there, else the last line's. */
function selectable(lines, key) {
  if (lines.some((l) => keyOf(l) === key)) return key;
  return lines.length ? keyOf(lines.at(-1)) : null;
}

/**
 * A saved line. Prices can't be changed at the Counter, so an edited price goes
 * back to the list price; only a price agreed on an open product is kept.
 */
function loadLine(l) {
  if (!l.open) return { ...l, price: l.listPrice };
  const agreed = Boolean(l.agreed) && Number(l.price) > 0;
  return { ...l, agreed, price: agreed ? l.price : l.listPrice || null };
}

function load(storageKey) {
  if (!storageKey) return emptyCart();
  try {
    const raw = window.localStorage.getItem(storageKey);
    const saved = raw ? JSON.parse(raw) : null;
    if (!saved || !Array.isArray(saved.lines)) return emptyCart();
    const lines = saved.lines.map(loadLine);
    return { ...emptyCart(), ...saved, lines, payment: { ...EMPTY_PAYMENT, ...saved.payment } };
  } catch {
    return emptyCart();
  }
}

/** Cart for one person at one branch (mount with key={branchId} to switch). */
export function useCart(storageKey) {
  const [cart, dispatch] = useReducer(cartReducer, storageKey, load);

  useEffect(() => {
    if (!storageKey) return;
    try {
      if (cart.lines.length) window.localStorage.setItem(storageKey, JSON.stringify(cart));
      else window.localStorage.removeItem(storageKey);
    } catch {
      // storage full or blocked: the cart just isn't kept across a reload
    }
  }, [cart, storageKey]);

  return [cart, dispatch];
}
