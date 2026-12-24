/**
 * Rights that do nothing for a role are not offered on the rights pages:
 *  - `notUsed` from the server: actions it never allows for the role;
 *  - modules the app has no page for in that role (App.jsx routes, navConfig).
 * Only the boxes are hidden. The stored values stay as they are, also on save.
 */
const NO_PAGE = {
  manager: ['branches'],
  cashier: ['branches', 'expenses', 'salary'],
};

/** The catalog ({ module: [action] }) without those rights. notUsed: { module: [action] }, absent on older servers. */
export function usableCatalog(catalog, role, notUsed) {
  return Object.fromEntries(
    Object.entries(catalog ?? {})
      .filter(([module]) => !NO_PAGE[role]?.includes(module))
      .map(([module, actions]) => [module, actions.filter((action) => !notUsed?.[module]?.includes(action))])
      .filter(([, actions]) => actions.length > 0)
  );
}
