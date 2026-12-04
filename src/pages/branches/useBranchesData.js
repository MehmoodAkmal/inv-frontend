import { useQueries } from '@tanstack/react-query';
import { getBranches } from '../../services/branchService';
import { getAccountProfile } from '../../services/accountService';
import { getBranchComparison, getLowStock } from '../../services/reportService';
import { getStaff } from '../../services/staffService';
import { monthToDateRanges } from '../home/useOwnerHomeData';

const unwrap = (res) => res?.data?.data;

/** Everything the Branches list shows, loaded in parallel (owner only). */
export function useBranchesData() {
  const r = monthToDateRanges();
  const [branches, profile, today, month, lowStock, staff] = useQueries({
    queries: [
      { queryKey: ['branches', 'list'], queryFn: () => getBranches({ includeInactive: true }).then(unwrap) },
      { queryKey: ['account', 'profile'], queryFn: () => getAccountProfile().then(unwrap) },
      { queryKey: ['branches', 'compare', r.today], queryFn: () => getBranchComparison({ startDate: r.today, endDate: r.today }).then(unwrap) },
      { queryKey: ['branches', 'compare', r.month], queryFn: () => getBranchComparison(r.month).then(unwrap) },
      { queryKey: ['branches', 'lowStock'], queryFn: () => getLowStock().then(unwrap) },
      { queryKey: ['branches', 'staff'], queryFn: () => getStaff().then(unwrap) },
    ],
  });
  return { branches, profile, today, month, lowStock, staff };
}
