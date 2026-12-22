import { round2, toAmount } from './cartMath';

/**
 * Discount rules for the Counter (kept out of cartMath.js on purpose).
 * The server checks the same rules again; this only stops a refused sale
 * before it is sent.
 *
 * The discount is read as it was typed, so 150 percent is seen as 150 (and
 * not as the 100 that cartMath caps it to).
 */

/** What the server uses when the owner has not set a limit. */
export const DEFAULT_DISCOUNT_LIMITS = { manager: 10, cashier: 5 };

/** The owner has no limit (null). Manager and cashier use the owner's two numbers; any other role gets the strictest. */
export function discountLimitFor(role, limits = DEFAULT_DISCOUNT_LIMITS) {
  if (role === 'admin' || role === 'superAdmin') return null;
  const own = role === 'manager' ? limits?.manager : limits?.cashier;
  return Number.isFinite(Number(own)) ? Number(own) : DEFAULT_DISCOUNT_LIMITS[role === 'manager' ? 'manager' : 'cashier'];
}

/** The discount as a percent of the subtotal, from what was typed (not capped). 0 when empty. */
export function discountPercent(subtotal, discount) {
  const v = toAmount(discount?.value);
  if (!v || !(subtotal > 0)) return 0;
  return discount.mode === 'percent' ? v : (v / subtotal) * 100;
}

/**
 * Why the discount cannot be used (an i18n key under counter.errors), or null:
 *  over100      percent typed above 100
 *  overSubtotal amount typed above the subtotal
 *  freeSale     the sale would cost nothing
 *  overLimit    above the person's limit (only when `enforceLimit`; offline the sale
 *               goes through and the owner reviews it)
 */
export function discountProblem({ subtotal, total, discount, limit = null, enforceLimit = true }) {
  const v = toAmount(discount?.value);
  if (!v || !(subtotal > 0)) return null;
  if (discount.mode === 'percent' && v > 100) return 'over100';
  if (discount.mode !== 'percent' && round2(v) > subtotal) return 'overSubtotal';
  if (!(total > 0)) return 'freeSale';
  if (limit !== null && enforceLimit && overLimit(subtotal, discount, limit)) return 'overLimit';
  return null;
}

/** True when the discount is above `limit` percent. Compared in paisa; exactly the limit is allowed. */
export function overLimit(subtotal, discount, limit) {
  if (limit === null || limit === undefined) return false;
  const v = toAmount(discount?.value);
  if (!v || !(subtotal > 0)) return false;
  const off = discount.mode === 'percent' ? round2((subtotal * v) / 100) : round2(v);
  return Math.round(off * 100) > Math.round(subtotal * Number(limit));
}

/** Offline, a discount over the limit is accepted and goes to Sales to review. */
export function discountWarning({ subtotal, discount, limit, online }) {
  return !online && overLimit(subtotal, discount, limit) ? 'overLimitOffline' : null;
}
