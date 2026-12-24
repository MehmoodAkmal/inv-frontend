import { useQueries } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { can as canDo } from '../../utils/features';
import { useBranchCount } from '../../navigation/branchSelection';
import { getBranchById } from '../../services/branchService';
import { getDashboardSummary, getLowStock, getProfitLoss } from '../../services/reportService';
import { getStock } from '../../services/stockService';
import { getStaff } from '../../services/staffService';
import { getSales } from '../../services/saleService';
import { getTransfers } from '../../services/transferService';
import { monthToDateRanges } from '../home/useOwnerHomeData';
import { loadAllPages } from '../../utils/loadAllPages';
import { splitTransfers } from './branchUtils';

const unwrap = (res) => res?.data?.data;

/**
 * Everything one branch's page shows. Each part loads on its own and is only
 * asked for when the person may see it (managers: by permission).
 */
export function useBranchPageData(branchId) {
  const { user, permissions } = useAuth();
  const isOwner = user?.role === 'admin';
  const can = (module, action) => canDo(user, permissions, module, action);
  const r = monthToDateRanges();
  const b = { branchId };
  const on = Boolean(branchId);
  // Stock on the road only matters with 2+ open branches.
  const { isMultiBranch } = useBranchCount();

  const [branch, summary, monthPnl, prevMonthPnl, stock, lowStock, staff, sales, transfers] = useQueries({
    queries: [
      { queryKey: ['branch', branchId], queryFn: () => getBranchById(branchId).then(unwrap), enabled: on, retry: false },
      { queryKey: ['branchPage', 'summary', branchId], queryFn: () => getDashboardSummary(b).then(unwrap), enabled: on && can('reports', 'dashboard') },
      { queryKey: ['branchPage', 'pnl', r.month, branchId], queryFn: () => getProfitLoss({ ...r.month, ...b }).then(unwrap), enabled: on && can('reports', 'profitLoss') },
      { queryKey: ['branchPage', 'pnl', r.prevMonth, branchId], queryFn: () => getProfitLoss({ ...r.prevMonth, ...b }).then(unwrap), enabled: on && can('reports', 'profitLoss') },
      { queryKey: ['branchPage', 'stock', branchId], queryFn: () => getStock(b).then(unwrap), enabled: on && can('stock', 'view') },
      { queryKey: ['branchPage', 'lowStock', branchId], queryFn: () => getLowStock(b).then(unwrap), enabled: on && can('reports', 'lowStock') },
      { queryKey: ['branchPage', 'staff', branchId], queryFn: () => getStaff(b).then(unwrap), enabled: on && isOwner },
      { queryKey: ['branchPage', 'sales', branchId], queryFn: () => getSales({ limit: 5, ...b }).then(unwrap), enabled: on && can('sales', 'view') },
      {
        queryKey: ['branchPage', 'transfers', branchId],
        queryFn: () => loadAllPages((page) => getTransfers({ status: 'sent', ...page, ...b }), { limit: 100 }).then((list) => splitTransfers(list, branchId)),
        enabled: on && can('transfers', 'view') && isMultiBranch,
      },
    ],
  });

  return { isOwner, can, isMultiBranch, branch, summary, monthPnl, prevMonthPnl, stock, lowStock, staff, sales, transfers };
}
