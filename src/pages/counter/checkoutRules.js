import { qtyProblem } from '../../utils/quantity';
import { checkoutProblem } from './cartMath';
import { discountProblem } from './discountRules';

/**
 * Why "Take payment" can't go ahead yet (an i18n key under counter.errors),
 * or null. Quantity rules come first (a fraction of a piece, more than 3
 * decimals, zero); then cartMath's own checks run. cartMath only allows whole
 * numbers, so it is given each line with a quantity of 1: its other checks
 * (branch, empty cart, customer, cash) see the same cart as before.
 * Discount rules (discountRules.js) come between the two: over 100 percent,
 * a free sale, and (online only) above the person's limit. `discount` is what
 * was typed ({ mode, value }), `limit` the percent this person may give
 * (null for the owner).
 */
export function counterProblem({ lines, branchId, totals, payment, discount, limit = null, online = true }) {
  if (lines?.some((l) => qtyProblem(l.qty, l.unit))) return 'badQuantity';
  if (lines?.length) {
    const bad = discountProblem({ subtotal: totals.subtotal, total: totals.total, discount, limit, enforceLimit: online });
    if (bad) return bad;
  }
  return checkoutProblem({ lines: (lines ?? []).map((l) => ({ ...l, qty: 1 })), branchId, totals, payment });
}
