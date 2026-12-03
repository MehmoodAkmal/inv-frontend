import { useQueries } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { getDashboardSummary, getProfitLoss, getLowStock, getBranchComparison } from '../../services/reportService';
import { getOutstandingBalance } from '../../services/paymentService';
import { getBranches } from '../../services/branchService';
import { getSales } from '../../services/saleService';
import { toISODate } from '../../design-system';

/** Month-to-date range, and the same days of the previous month (for "vs last month"). */
export function monthToDateRanges(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  // Same day of last month, clamped to that month's length (31 Mar -> 28/29 Feb)
  const prevMonthDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  const prevEnd = new Date(prevStart.getFullYear(), prevStart.getMonth(), Math.min(now.getDate(), prevMonthDays));
  return {
    today: toISODate(now),
    month: { startDate: toISODate(start), endDate: toISODate(now) },
    prevMonth: { startDate: toISODate(prevStart), endDate: toISODate(prevEnd) },
  };
}

const unwrap = (res) => res?.data?.data;

/**
 * Everything the Owner Home needs, fetched in parallel. Each part loads and
 * fails on its own, so one missing permission never blanks the whole page.
 */
export function useOwnerHomeData() {
  const { user, permissions } = useAuth();
  const isOwner = user?.role === 'admin';
  const can = (module, action) => isOwner || Boolean(permissions?.[module]?.[action]);
  const r = monthToDateRanges();

  const queries = useQueries({
    queries: [
      { queryKey: ['home', 'summary'], queryFn: () => getDashboardSummary().then(unwrap), enabled: can('reports', 'dashboard') },
      { queryKey: ['home', 'pnl', r.month], queryFn: () => getProfitLoss(r.month).then(unwrap), enabled: can('reports', 'profitLoss') },
      { queryKey: ['home', 'pnl', r.prevMonth], queryFn: () => getProfitLoss(r.prevMonth).then(unwrap), enabled: can('reports', 'profitLoss') },
      { queryKey: ['home', 'lowStock'], queryFn: () => getLowStock().then(unwrap), enabled: can('reports', 'lowStock') },
      { queryKey: ['home', 'dues'], queryFn: () => getOutstandingBalance({ limit: 5 }).then(unwrap), enabled: can('payments', 'viewLedger') },
      { queryKey: ['home', 'branches'], queryFn: () => getBranches().then(unwrap), enabled: isOwner },
      { queryKey: ['home', 'branchesToday', r.today], queryFn: () => getBranchComparison({ startDate: r.today, endDate: r.today }).then(unwrap), enabled: isOwner },
      { queryKey: ['home', 'branchesMonth', r.month], queryFn: () => getBranchComparison(r.month).then(unwrap), enabled: isOwner },
      { queryKey: ['home', 'recentSales'], queryFn: () => getSales({ limit: 6 }).then(unwrap), enabled: can('sales', 'view') },
    ],
  });

  const [summary, monthPnl, prevMonthPnl, lowStock, dues, branches, branchesToday, branchesMonth, recentSales] = queries;

  return {
    isOwner,
    can,
    summary,
    monthPnl,
    prevMonthPnl,
    lowStock,
    dues,
    branches,
    branchesToday,
    branchesMonth,
    recentSales,
  };
}
