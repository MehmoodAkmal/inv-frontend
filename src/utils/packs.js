/**
 * Packs: a product bought in bags, cartons, cans or packets and sold loose.
 * Stock is always kept in the product's own unit (kg, litre, piece); a pack is
 * only a way to type and show it. item.pack = { name, size }; absent = none.
 */
import { MINUS } from './currency';

export const PACK_NAMES = ['bag', 'carton', 'can', 'packet'];

/** The product's pack, or null when it has none (or one this app does not know). */
export function packOf(item) {
  const pack = item?.pack;
  return pack && PACK_NAMES.includes(pack.name) && Number(pack.size) > 0 ? pack : null;
}

// Quantities have at most 3 decimals: whole thousandths avoid 0.1 + 0.2 noise
const thousandths = (n) => Math.round((Number(n) || 0) * 1000);

/** 170 kg in bags of 50 → { packs: 3, rest: 20, negative: false }. Of a minus quantity both parts are positive. */
export function splitPacks(qty, size) {
  const all = thousandths(qty);
  const one = thousandths(size);
  if (!(one > 0)) return { packs: 0, rest: Math.abs(all) / 1000, negative: all < 0 };
  const left = Math.abs(all);
  return { packs: Math.floor(left / one), rest: (left % one) / 1000, negative: all < 0 };
}

/** The quantity in `packs` whole packs. */
export const packsToQty = (packs, size) => (Number(packs) * thousandths(size)) / 1000;

/** Cost of one unit as text, in full: 7,000 for a bag of 48 → "145.83333333333334". "" when it cannot be worked out. */
export function unitCost(packCost, size) {
  const cost = Number(packCost) / Number(size);
  return packCost === '' || !Number.isFinite(cost) ? '' : String(cost);
}

/** Cost of one pack as text, with 2 decimals at most: the other way round. */
export function packCostText(costPrice, size) {
  const cost = Number(costPrice) * Number(size);
  return costPrice === '' || !(Number(size) > 0) || !Number.isFinite(cost) ? '' : String(Math.round(cost * 100) / 100);
}

const number = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 3 });
// Keeps "−3" in one piece inside Urdu
const minus = (text) => `⁦${MINUS}${text}⁩`;
const words = (group, name, n, t, shown = number(n)) => t(`packs.${group}.${name}`, { count: n, n: shown });

/** "3 bags" */
export const packCountText = (packs, name, t) => words('count', name, packs, t);

/** "1 piece", "20 kg", in the language in use. */
export const unitCountText = (qty, unit, t) =>
  unit ? words('units', String(unit).toLowerCase(), Number(qty) || 0, t) : number(Number(qty) || 0);

/** "bags", "cartons", "kg", "pieces": the word alone, for a label. */
export const manyWord = (name, t) => t(`packs.many.${String(name).toLowerCase()}`);

/**
 * "3 bags + 20 kg", "3 bags", "−1 bag − 5 kg". Null when there is no pack or
 * less than one: then the plain number already says it all.
 */
export function packText(qty, item, t) {
  const pack = packOf(item);
  if (!pack) return null;
  const { packs, rest, negative } = splitPacks(qty, pack.size);
  if (packs === 0) return null;
  const first = words('count', pack.name, packs, t, negative ? minus(number(packs)) : undefined);
  return rest > 0 ? `${first} ${negative ? MINUS : '+'} ${unitCountText(rest, item.unit, t)}` : first;
}
