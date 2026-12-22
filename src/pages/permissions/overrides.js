/**
 * One person's own access settings ("overrides") on top of the shop setting for
 * their role. Only the differences are stored, so later changes to the shop
 * setting still reach them.
 */

/** What the person can do: their own setting where there is one, else the shop setting. */
export function resolveOverrides(catalog, roleDefault, overrides) {
  return Object.fromEntries(
    Object.entries(catalog || {}).map(([module, actions]) => [
      module,
      Object.fromEntries(
        actions.map((action) => [
          action,
          Boolean(overrides?.[module]?.[action] ?? roleDefault?.[module]?.[action]),
        ])
      ),
    ])
  );
}

/**
 * Tick or untick one box. Going back to the shop value removes the key; every
 * other stored key is left as it is.
 */
export function toggleOverride(roleDefault, overrides, module, action) {
  const role = Boolean(roleDefault?.[module]?.[action]);
  const value = !(overrides?.[module]?.[action] ?? role);
  const actions = { ...overrides?.[module] };
  if (value === role) delete actions[action];
  else actions[action] = value;
  const next = { ...overrides, [module]: actions };
  if (Object.keys(actions).length === 0) delete next[module];
  return next;
}

/** Keys ("module.action") whose own setting differs between `saved` and `current`. */
export function changedOverrideKeys(catalog, saved, current) {
  return Object.entries(catalog || {}).flatMap(([module, actions]) =>
    actions
      .filter((action) => saved?.[module]?.[action] !== current?.[module]?.[action])
      .map((action) => `${module}.${action}`)
  );
}
