import { useEffect, useReducer } from 'react';
import { minQty, qtyStep, roundQty, unitAllowsDecimals } from '../../utils/quantity';
import { round2 } from './cartMath';

/**
 * The sale being rung up. Saved to localStorage on every change, so a reload
 * or a crash in the middle of a sale brings the cart back.
 *
 * qty is a whole number, or up to 3 decimals for kg and litre (see utils/quantity).
 * line: { itemId, name, sku, unit, listPrice, price, qty }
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

/**
 * Cart lines whose price no longer matches the catalog: [{ itemId, name, price }]
 * with the catalog's price. Items missing from the catalog are left alone.
 */
export function repricedLines(lines, items) {
  if (!items) return [];
  const moved = [];
  for (const l of lines) {
    const item = items[l.itemId];
    if (!item) continue;
    const price = Number(item.sellingPrice);
    if (!Number.isFinite(price) || price < 0) continue;
    if (Number(l.listPrice) !== price || Number(l.price) !== price) moved.push({ itemId: l.itemId, name: l.name, price });
  }
  return moved;
}

export function cartReducer(state, action) {
  switch (action.type) {
    case 'add': {
      const { item } = action;
      const found = state.lines.find((l) => l.itemId === item.id);
      const lines = found
        ? state.lines.map((l) => (l.itemId === item.id ? { ...l, qty: roundQty(l.qty + 1) } : l))
        : [
            ...state.lines,
            {
              itemId: item.id,
              name: item.name,
              sku: item.sku ?? null,
              unit: item.unit ?? '',
              listPrice: Number(item.sellingPrice) || 0,
              price: Number(item.sellingPrice) || 0,
              qty: 1,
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
      return {
        ...state,
        lines: state.lines.map((l) => (l.itemId === action.itemId ? { ...l, price: round2(price) } : l)),
      };
    }
    case 'reprice': {
      // The catalog is the only source of prices at the Counter. Same object
      // back when nothing moved, so the effect that dispatches this never loops.
      const moved = repricedLines(state.lines, action.items);
      if (!moved.length) return state;
      const byId = new Map(moved.map((m) => [m.itemId, m.price]));
      return {
        ...state,
        lines: state.lines.map((l) => (byId.has(l.itemId) ? { ...l, listPrice: byId.get(l.itemId), price: byId.get(l.itemId) } : l)),
      };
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

function load(storageKey) {
  if (!storageKey) return emptyCart();
  try {
    const raw = window.localStorage.getItem(storageKey);
    const saved = raw ? JSON.parse(raw) : null;
    if (!saved || !Array.isArray(saved.lines)) return emptyCart();
    // Prices can't be changed at the Counter: a cart saved with an edited price goes back to the list price
    const lines = saved.lines.map((l) => ({ ...l, price: l.listPrice }));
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
