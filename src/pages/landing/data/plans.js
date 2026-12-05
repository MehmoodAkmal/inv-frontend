/**
 * Pricing plans (carried over from the previous website). Plans are still being
 * decided, so the page shows a "Prices are not final" note. Prices are in US
 * dollars as before; names and features are translated under
 * landing.pricing.plans.<id>.
 */
export const PLANS = [
  {
    id: 'starter',
    monthly: '$0',
    yearly: '$0',
    free: true,
    features: ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'],
  },
  {
    id: 'growth',
    monthly: '$29',
    yearly: '$24',
    highlight: true,
    features: ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8'],
  },
  {
    id: 'enterprise',
    monthly: '$79',
    yearly: '$64',
    features: ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'],
  },
];
