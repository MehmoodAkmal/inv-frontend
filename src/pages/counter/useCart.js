import { useEffect, useReducer } from 'react';
import { minQty, qtyStep, roundQty, unitAllowsDecimals } from '../../utils/quantity';
import { isOpenPrice } from '../../utils/openPrice';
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
  const keys = Object.keys(next);
  return keys.length === Object.keys(line).length && keys.every((k) => next[k] === line[k]) ? line : next;
}

/** The cart lines after a new catalog; the same array when nothing is different. Items missing from it are left alone. */
export function followCatalog(lines, items) {
  if (!items) return lines;
  const next = lines.map((l) => followItem(l, items[l.itemId]));
  return next.some((l, i) => l !== lines[i]) ? next : lines;
}

/** Cart lines the catalog gives another price: [{ itemId, name, price }] with the new price. */
export function repricedLines(lines, items) {
  const next = followCatalog(lines, items);
  if (next === lines) return [];
  return next
    .filter((n, i) => {
      const l = lines[i];
      if (n === l || n.price === null) return false;
      return Number(l.price) !== n.price || (!l.open && !n.open);
    })
    .map((n) => ({ itemId: n.itemId, name: n.name, price: n.price }));
}

export function cartReducer(state, action) {
  switch (action.type) {
    case 'add': {
      // qty: a weight from the weight box; 1 for a tap
      const { item, qty = 1 } = action;
      const found = state.lines.find((l) => l.itemId === item.id);
      const lines = found
        ? state.lines.map((l) => (l.itemId === item.id ? { ...l, qty: roundQty(l.qty + qty) } : l))
        : [
            ...state.lines,
            {
              itemId: item.id,
              name: item.name,
              sku: item.sku ?? null,
              unit: item.unit ?? '',
              listPrice: Number(item.sellingPrice) || 0,
              price: Number(item.sellingPrice) || 0,
              qty,
              ...(isOpenPrice(item)
                ? { price: Number(item.sellingPrice) || null, open: true, agreed: false, minPrice: minPriceOf(item) }
                : {}),
            },
          ];
      return { ...state, lines, selectedId: item.id };
    }
    case 'setQty': {
      // kg and litre take up to 3 decimals; piece, bag and box stay whole
      const line = state.lines.find((l) => l.itemId === action.itemId);
      const decimal = unitAllowsDecimals(line?.unit);
      const typed = Number(action.qty);
      const qty = decimal ? roundQty(typed) : Math.floor(typed);
      if (!line || !(qty >= minQty(line.unit))) return state;
      return {
        ...state,
        lines: state.lines.map((l) => (l.itemId === action.itemId ? { ...l, qty } : l)),
        selectedId: action.itemId,
      };
    }
    case 'step': {
      // + and - move by 1 (0.5 for kg and litre); a line that reaches 0 is removed
      const lines = state.lines
        .map((l) => (l.itemId === action.itemId ? { ...l, qty: roundQty(l.qty + action.delta * qtyStep(l.unit)) } : l))
        .filter((l) => l.qty >= minQty(l.unit));
      const stillThere = lines.some((l) => l.itemId === action.itemId);
      return { ...state, lines, selectedId: stillThere ? action.itemId : (lines.at(-1)?.itemId ?? null) };
    }
    case 'remove': {
      const lines = state.lines.filter((l) => l.itemId !== action.itemId);
      return {
        ...state,
        lines,
        selectedId: state.selectedId === action.itemId ? (lines.at(-1)?.itemId ?? null) : state.selectedId,
      };
    }
    case 'setPrice': {
      const price = Number(action.price);
      if (!Number.isFinite(price) || price < 0) return state;
      const set = (l) => {
        if (!l.open) return { ...l, price: round2(price) };
        return round2(price) > 0 ? { ...l, price: round2(price), agreed: true } : l;
      };
      return { ...state, lines: state.lines.map((l) => (l.itemId === action.itemId ? set(l) : l)) };
    }
    case 'reprice': {
      // The catalog is the only source of prices at the Counter, except a price
      // agreed on an open product. Same object back when nothing moved, so the
      // effect that dispatches this never loops.
      const lines = followCatalog(state.lines, action.items);
      return lines === state.lines ? state : { ...state, lines };
    }
    case 'select':
      return { ...state, selectedId: action.itemId };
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
