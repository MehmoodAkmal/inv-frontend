/**
 * Plans by shop size; names and text are under landing.pricing.plans.<id>.
 *
 * PRICING_MODE 'contact' shows "Contact us for price". To show prices, fill
 * every `price` with rupees per month, e.g. { monthly: 2500, yearly: 2000 },
 * and set the mode to 'prices'. While any amount is null the page stays on
 * 'contact'.
 */
export const PRICING_MODE = 'contact';

export const PLANS = [
  { id: 'one', price: { monthly: null, yearly: null } },
  { id: 'few', price: { monthly: null, yearly: null } },
  { id: 'many', price: { monthly: null, yearly: null } },
];

/** What all plans include: landing.pricing.every.<id>. */
export const EVERY_PLAN = ['counter', 'stock', 'products', 'staff', 'languages', 'import'];

/** 'prices' only when asked for and every amount is a number. */
export function pricingMode(mode, plans) {
  const complete = plans.every((p) => Number.isFinite(p.price?.monthly) && Number.isFinite(p.price?.yearly));
  return mode === 'prices' && complete ? 'prices' : 'contact';
}
