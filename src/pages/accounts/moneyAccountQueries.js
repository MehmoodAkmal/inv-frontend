import { useQuery } from '@tanstack/react-query';
import { getAllMoneyAccounts, getPickerAccounts } from '../../services/moneyAccountService';

/** Query for one branch's payment picker (active accounts, drawer first). */
export const pickerAccountsQuery = (branchId) => ({
  queryKey: ['moneyAccounts', 'picker', String(branchId ?? '')],
  queryFn: () => getPickerAccounts(branchId).then((res) => res?.data?.data ?? []),
  enabled: Boolean(branchId),
  staleTime: 5 * 60_000,
  // No right to see them (403) or no answer: the money goes to the drawer.
  retry: false,
});

/** Owner list: every money account (inactive too). */
export const allAccountsQuery = () => ({
  queryKey: ['moneyAccounts', 'all'],
  queryFn: () => getAllMoneyAccounts().then((res) => res?.data?.data ?? []),
});

/** After a change: the owner list and every picker are out of date. */
export const refreshMoneyAccounts = (qc) => qc.invalidateQueries({ queryKey: ['moneyAccounts'] });

/** Active accounts a branch can use; [] while loading or when they can't be read. */
export function usePickerAccounts(branchId) {
  const query = useQuery(pickerAccountsQuery(branchId));
  return Array.isArray(query.data) ? query.data : [];
}

/** True when there is something to choose: the drawer alone is no choice. */
export const hasChoice = (accounts) => (accounts ?? []).some((a) => !a.isDrawer);
