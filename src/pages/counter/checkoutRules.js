import { qtyProblem } from '../../utils/quantity';
import { checkoutProblem, lineTotal, round2 } from './cartMath';
import { discountProblem } from './discountRules';

/** An open product nobody wrote a price for yet. */
export const lacksPrice = (line) => Boolean(line.open) && !(Number(line.price) > 0);

/** An open product priced below its lowest price for staff. */
export const belowLowest = (line) => Boolean(line.open) && !lacksPrice(line) && line.minPrice > 0 && line.price < line.minPrice;

/**
 * The discount takes the whole sale below the lowest prices known here. The
 * other lines count as 0, because staff never get a cost: the server checks those.
 */
export function discountBelowLowest({ lines, totals }) {
  if (!(totals.discount > 0)) return false;
  const known = (lines ?? []).filter((l) => l.open && l.minPrice > 0);
  return totals.total < round2(known.reduce((sum, l) => sum + lineTotal({ qty: l.qty, price: l.minPrice }), 0));
}

/**
 * Why "Take payment" can't go ahead yet (an i18n key under counter.errors),
 * or null. Quantity rules come first (a fraction of a piece, more than 3
 * decimals, zero; packs are always whole); then cartMath's own checks run. cartMath only allows whole
 * numbers, so it is given each line with a quantity of 1: its other checks
 * (branch, empty cart, customer, cash) see the same cart as before.
 * Discount rules (discountRules.js) come between the two: over 100 percent,
 * a free sale, and (online only) above the person's limit. `discount` is what
 * was typed ({ mode, value }), `limit` the percent this person may give
 * (null for the owner).
 * An open product without a price always blocks, for everyone, online and
 * offline. Below the lowest price only blocks staff who are online: offline the
 * sale is saved and the owner reviews it.
 */
export function counterProblem({ lines, branchId, totals, payment, discount, limit = null, online = true }) {
  if (lines?.some(lacksPrice)) return 'needPrice';
  if (lines?.some((l) => qtyProblem(l.qty, l.unit))) return 'badQuantity';
  if (lines?.length) {
    const holdToLowest = online && limit !== null;
    if (holdToLowest && lines.some(belowLowest)) return 'priceBelowLowest';
    const bad = discountProblem({ subtotal: totals.subtotal, total: totals.total, discount, limit, enforceLimit: online });
    if (bad) return bad;
    if (holdToLowest && discountBelowLowest({ lines, totals })) return 'discountTooLow';
  }
  return checkoutProblem({ lines: (lines ?? []).map((l) => ({ ...l, qty: 1 })), branchId, totals, payment });
}
