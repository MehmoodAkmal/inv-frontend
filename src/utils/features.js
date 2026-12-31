/**
 * Features the Smart Counter POS team can switch off for one client. The server is the
 * guard; these only keep hidden things out of sight and stop requests it would
 * refuse. `user.disabledFeatures` lists what is off; no list means everything is on.
 */
export const FEATURE_KEYS = [
  'udhaar',
  'suppliers',
  'discounts',
  'returns',
  'expenses',
  'salaries',
  'transfers',
  'adjustments',
  'stockCounts',
  'dayClose',
  'reports',
  'profitReports',
  'moneyAccounts',
  'accounting',
];

/** A feature → the features it cannot work without. */
export const FEATURE_REQUIRES = { accounting: ['moneyAccounts'] };

/** Permission module → the feature it belongs to. Other modules are core. */
const MODULE_FEATURE = {
  customers: 'udhaar',
  payments: 'udhaar',
  suppliers: 'suppliers',
  returns: 'returns',
  expenses: 'expenses',
  salary: 'salaries',
  transfers: 'transfers',
  adjustments: 'adjustments',
  stockCounts: 'stockCounts',
  dayClose: 'dayClose',
};

export const hasFeature = (user, key) => !key || !(user?.disabledFeatures ?? []).includes(key);

/** The feature behind one permission, or null when it is core. */
export function featureOfPermission(module, action) {
  if (module === 'reports') return action === 'profitLoss' ? 'profitReports' : null;
  return MODULE_FEATURE[module] ?? null;
}

/** Feature first, then permission (the owner has every permission). */
export function can(user, permissions, module, action) {
  if (!hasFeature(user, featureOfPermission(module, action))) return false;
  return user?.role === 'admin' || Boolean(permissions?.[module]?.[action]);
}
