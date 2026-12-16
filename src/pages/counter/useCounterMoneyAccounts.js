import { useEffect, useState } from 'react';
import { getPickerAccounts } from '../../services/moneyAccountService';

/**
 * The money accounts the Counter can take payment into (the drawer first,
 * then JazzCash, bank…). Kept in localStorage so the chips still show
 * offline; offline with nothing saved there is only Cash (the drawer).
 * A failed fetch (no right to see them, no answer) keeps what was saved.
 */

export const moneyAccountsKey = (organizationId, branchId) =>
  `dp.moneyAccounts.${organizationId ?? ''}:${branchId ?? ''}`;

/** Only what the chips and the receipt need. */
const slim = (rows) =>
  (Array.isArray(rows) ? rows : [])
    .filter((a) => a && a._id)
    .map((a) => ({ _id: String(a._id), name: String(a.name ?? ''), moneyKind: a.moneyKind ?? null, isDrawer: Boolean(a.isDrawer) }));

export function readCachedAccounts(organizationId, branchId) {
  if (!branchId) return [];
  try {
    const raw = window.localStorage.getItem(moneyAccountsKey(organizationId, branchId));
    return raw ? slim(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function writeCachedAccounts(organizationId, branchId, accounts) {
  try {
    window.localStorage.setItem(moneyAccountsKey(organizationId, branchId), JSON.stringify(accounts));
  } catch {
    // storage full or blocked: the chips just aren't there offline
  }
}

/**
 * { accounts } for one branch: saved ones at once, then fresh ones when
 * online (again when the connection comes back).
 */
export function useCounterMoneyAccounts({ organizationId, branchId, online }) {
  const cacheKey = moneyAccountsKey(organizationId, branchId);
  const [state, setState] = useState(() => ({ key: cacheKey, accounts: readCachedAccounts(organizationId, branchId) }));
  // A new branch: start from what is saved for it (set during render, no flash of the old list)
  if (state.key !== cacheKey) setState({ key: cacheKey, accounts: readCachedAccounts(organizationId, branchId) });

  useEffect(() => {
    if (!branchId || !online) return undefined;
    let live = true;
    getPickerAccounts(branchId, { timeout: 10_000 })
      .then((res) => {
        const accounts = slim(res?.data?.data);
        writeCachedAccounts(organizationId, branchId, accounts);
        if (live) setState({ key: moneyAccountsKey(organizationId, branchId), accounts });
      })
      .catch(() => {
        // keep the saved list (or Cash only)
      });
    return () => {
      live = false;
    };
  }, [organizationId, branchId, online]);

  return { accounts: state.key === cacheKey ? state.accounts : [] };
}
