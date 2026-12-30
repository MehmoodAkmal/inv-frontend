/**
 * One line of a sale, in the cart's receipt or from the server. It is sold
 *   loose:     quantity × sellingPrice
 *   by amount: amount is the line total ("Rs 50 of sugar"), quantity what that weighs
 *   in packs:  packs × packPrice, of packSize units each
 * quantity is always in the product's own unit (kg, litre, piece).
 */
import { packCountText, unitCountText } from './packs';
import { fmtQty, roundQty } from './quantity';
import { isWeighed, qtyToGrams, weightText } from './weight';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** quantity × price, rounded as the server does (lineAmount): 2.5 × 19.99 is 49.98. */
export function lineAmount(qty, price) {
  const q = Number(qty) || 0;
  const p = Number(price) || 0;
  if (Number.isInteger(q)) return round2(q * p);
  return Math.round(Number((roundQty(q) * p * 100).toPrecision(12))) / 100;
}

export const soldInPacks = (line) => Number(line?.packs) > 0;
export const soldByAmount = (line) => !soldInPacks(line) && line?.amount !== undefined && line?.amount !== null;

/**
 * How much was sold, for people: "1 bag (50 kg)", "312 g", "2 kg". The unit is
 * left out where it is not known (a sale from the server does not have it).
 */
export function soldText(line, t) {
  const unit = line.unit ?? line.itemId?.unit ?? '';
  if (soldInPacks(line)) {
    const packs = line.packName ? packCountText(line.packs, line.packName, t) : fmtQty(line.packs);
    return unit ? `${packs} (${unitCountText(line.quantity, unit, t)})` : packs;
  }
  if (soldByAmount(line) && isWeighed(unit)) return weightText(qtyToGrams(line.quantity), unit, t);
  return `${fmtQty(line.quantity)}${unit ? ` ${t(`receipt.units.${String(unit).toLowerCase()}`, { defaultValue: unit })}` : ''}`;
}

/** soldText for a line sold by amount or in packs; the plain number, as always, for any other. */
export const howMuch = (line, t) => (soldInPacks(line) || soldByAmount(line) ? soldText(line, t) : line.quantity);

/** The price of what was counted: of one pack, or of one unit. */
export const soldPrice = (line) => (soldInPacks(line) ? Number(line.packPrice) || 0 : Number(line.sellingPrice) || 0);
