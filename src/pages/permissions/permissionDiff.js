/**
 * Compare the saved role permissions with the ones on screen.
 * A missing module or action counts as "off", so `undefined` and `false` match.
 */

/** Keys ("module.action") whose value differs between `saved` and `current`. */
export function changedKeys(catalog, saved, current) {
  const keys = [];
  for (const [module, actions] of Object.entries(catalog || {})) {
    for (const action of actions) {
      if (Boolean(saved?.[module]?.[action]) !== Boolean(current?.[module]?.[action])) {
        keys.push(`${module}.${action}`);
      }
    }
  }
  return keys;
}

/** Set of module names that have at least one changed action. */
export function changedModules(catalog, saved, current) {
  return new Set(changedKeys(catalog, saved, current).map((key) => key.split('.')[0]));
}
