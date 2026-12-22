import { getBranches } from '../services/branchService';

/**
 * The one shared "branch list" request (owner / branches.view): the top bar,
 * Owner Home and the Branches page all read it, so the dashboard asks the
 * server once instead of three times.
 */
export const BRANCHES_LIST_KEY = ['branches', 'list'];
export const BRANCHES_STALE_MS = 5 * 60 * 1000;
export const fetchBranchesList = () =>
  getBranches({ includeInactive: true }).then((res) => res?.data?.data);

export const branchesListQuery = () => ({
  queryKey: BRANCHES_LIST_KEY,
  queryFn: fetchBranchesList,
  staleTime: BRANCHES_STALE_MS,
});
