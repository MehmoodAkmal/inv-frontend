/**
 * Weights typed at the Counter. Grams (ml for litres) are the truth: always a
 * whole number of them. The cart and the server keep kg and litres.
 */
import { roundQty, unitAllowsDecimals } from './quantity';

/** What can be typed for a product's unit: the small one first, as people ask for 250 g. */
const TYPED_IN = { kg: ['g', 'kg'], litre: ['ml', 'litre'] };

/** Grams (or ml) in one of each. */
const GRAMS_IN = { g: 1, ml: 1, kg: 1000, litre: 1000 };

/** Quick amounts. `label`: a key under counter.weight; without one the weight itself is the name. */
const CHIPS = {
  kg: [
    { grams: 125, label: 'adhaPao' },
    { grams: 250, label: 'pao' },
    { grams: 500, label: 'adhaKilo' },
    { grams: 1000 },
  ],
  litre: [{ grams: 250 }, { grams: 500 }, { grams: 1000 }],
};

const unitKey = (unit) => String(unit ?? '').toLowerCase();

/** True for products sold by weight or volume (kg, litre). */
export const isWeighed = unitAllowsDecimals;

export const typedUnits = (unit) => TYPED_IN[unitKey(unit)] ?? [];
export const weightChips = (unit) => CHIPS[unitKey(unit)] ?? [];

export const qtyToGrams = (qty) => Math.round((Number(qty) || 0) * 1000);
export const gramsToQty = (grams) => roundQty(grams / 1000);

/** Grams as the number to write in the box for a unit: 1500 in kg is "1.5". */
export const gramsAsText = (grams, typedUnit) => String(roundQty(grams / GRAMS_IN[typedUnit]));

/**
 * What was typed: { grams } or { problem }, a key under counter.weight.
 * 1.5 as grams is refused, not rounded: the person almost surely means kilos.
 */
export function readWeight(text, typedUnit) {
  const typed = Number(text);
  if (!text || !(typed > 0)) return { grams: 0, problem: 'aboveZero' };
  const grams = Number((typed * GRAMS_IN[typedUnit]).toFixed(3));
  if (!Number.isInteger(grams)) return { grams: 0, problem: 'whole' };
  return { grams, problem: null };
}

/** "250 g", "1.5 kg", "500 ml", "2 litre", in the language in use. */
export function weightText(grams, unit, t) {
  const [small, large] = typedUnits(unit);
  const shownIn = grams < 1000 ? small : large;
  return t(`counter.weight.amount.${shownIn}`, { n: gramsAsText(grams, shownIn) });
}
