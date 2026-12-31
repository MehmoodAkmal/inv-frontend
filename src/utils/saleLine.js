/**
 * One line of a sale, in the cart's receipt or from the server. It is sold
 *   loose:     quantity × sellingPrice
 *   by amount: amount is the line total ("Rs 50 of sugar"), quantity what that weighs
 *   in packs:  packs × packPrice, of packSize units each
 * quantity is always in the product's own unit (kg, litre, piece).
 */
import { packCountText, unitCountText } from './packs';
import { fmtQty, qtyProblem, roundQty } from './quantity';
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

/** The product of a line, as text. */
export const idOfLine = (line) => String(line?.itemId?._id ?? line?.itemId ?? '');

/** The unit of a line, or null. A part of a piece or a bag can't be: the product's unit was changed after the sale. */
export function unitOfLine(line, units = {}) {
  const unit = line?.unit ?? line?.itemId?.unit ?? units[idOfLine(line)] ?? null;
  return unit && qtyProblem(line.quantity, unit) === 'qtyUnit' ? null : unit;
}

/** The sale with the unit on its lines, where units ({ [itemId]: unit }) or the line itself knows it. */
export function withUnits(sale, units) {
  if (!sale?.items) return sale;
  return {
    ...sale,
    items: sale.items.map((line) => {
      const unit = unitOfLine(line, units);
      return unit ? { ...line, unit } : line;
    }),
  };
}

/** The unit of a returned line, from the sale it belongs to. */
export const unitIn = (sale, line) => sale?.items?.find((l) => l.unit && idOfLine(l) === idOfLine(line))?.unit ?? null;

/** A quantity: a weight with its unit ("250 g", "1.5 kg", "2 L"), else the plain number ("2"), also when the unit is not known. */
export const qtyText = (quantity, unit, t) => (isWeighed(unit) ? weightText(qtyToGrams(quantity), unit, t) : quantity);

/**
 * How much was sold, for people: "1 bag (50 kg)", "312 g", "2 kg", "3 piece".
 * The unit is left out where it is not known.
 */
export function soldText(line, t) {
  const unit = line.unit ?? line.itemId?.unit ?? '';
  if (soldInPacks(line)) {
    const packs = line.packName ? packCountText(line.packs, line.packName, t) : fmtQty(line.packs);
    return unit ? `${packs} (${unitCountText(line.quantity, unit, t)})` : packs;
  }
  if (isWeighed(unit)) return qtyText(line.quantity, unit, t);
  return `${fmtQty(line.quantity)}${unit ? ` ${t(`receipt.units.${String(unit).toLowerCase()}`, { defaultValue: unit })}` : ''}`;
}

/** For "Sugar × …" in a list: "1 bag (50 kg)", "250 g", and the plain number of pieces, bags and boxes. */
export const howMuch = (line, t) => (soldInPacks(line) || soldByAmount(line) ? soldText(line, t) : qtyText(line.quantity, line.unit ?? line.itemId?.unit, t));

/** The price of what was counted: of one pack, or of one unit. */
export const soldPrice = (line) => (soldInPacks(line) ? Number(line.packPrice) || 0 : Number(line.sellingPrice) || 0);
