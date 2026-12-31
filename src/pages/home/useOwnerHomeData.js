import { useQueries, useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { can as canDo, hasFeature } from '../../utils/features';
import { canSeeCostFor } from '../../utils/useCanSeeCost';
import { getDashboardSummary, getHomeBalances, getProfitLoss, getLowStock, getBranchComparison, getMonthCloseStatus } from '../../services/reportService';
import { getOutstandingBalance } from '../../services/paymentService';
import { branchesListQuery } from '../../navigation/branchesQuery';
import { getSales, getSalesForReview } from '../../services/saleService';
import { getTransfers } from '../../services/transferService';
import { getAdjustments } from '../../services/adjustmentService';
import { getStockCounts } from '../../services/stockCountService';
import { useBranchCount, useBranchSelection } from '../../navigation/branchSelection';
import { getDayCloses } from '../../services/dayCloseService';
import { karachiToday, toISODate } from '../../design-system';
import { addDaysISO, monthOf, monthsCovering, unclosedList } from '../dayclose/dayCloseUtils';
import { pendingQuery } from '../dayclose/dayCloseQueries';
import { ratesQuery } from '../rates/rateQueries';
import { loadAllPages } from '../../utils/loadAllPages';
import { couldNotLoad, isUnknownToServer, wasRefused } from './homeUtils';
import { HOME_REVIEW_SAMPLE, reviewQueueSummary } from '../sales/review/reviewUtils';

/**
 * The day-close lists Owner Home needs, from the same month requests:
 * - unclosed: days with sales in the last `days` days (before today) that
 *   nobody closed, newest first. Days sent back by the owner are included;
 *   days waiting for the owner's OK are not.
 * - todayStatus: where each branch stands today (GET /day-close todayStatus),
 *   taken from the response of the month that holds the SERVER's today.
 *   [] when the server is older and does not send it.
 * - today: the server's date in Pakistan ("YYYY-MM-DD"), or null.
 */
export async function fetchRecentDayCloses({ today, branchParams = {}, days = 7, load = getDayCloses }) {
  const months = monthsCovering(today, days);
  const lists = await Promise.all(months.map((month) => load({ ...branchParams, month }).then(unwrap)));
  const serverToday = lists.find((res) => typeof res?.today === 'string')?.today ?? null;
  const todayIndex = serverToday ? months.indexOf(monthOf(serverToday)) : -1;
  const todayList = todayIndex >= 0 ? lists[todayIndex]?.todayStatus : null;
  return {
    unclosed: unclosedList(lists, { since: addDaysISO(today, -days) }),
    todayStatus: Array.isArray(todayList) ? todayList : [],
    today: serverToday,
  };
}

/** This month up to today (Pakistan time), and the same days of the previous month (for "vs last month"). */
export function monthToDateRanges(moment = new Date()) {
  const now = karachiToday(moment);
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

// Today's numbers and recent sales: sales made on another device show within
// a minute of coming back to Home (no polling). Sales on this device refresh
// them straight away (utils/salesChanged).
const HOME_FRESH_MS = 60_000;

// The stock value reads the whole stock: asked less often
const BALANCES_FRESH_MS = 5 * 60_000;

function unwrap(res) {
  return res?.data?.data;
}
const idOf = (ref) => String(ref?._id ?? ref ?? '');

/**
 * Transfers in transit that `branchId` (or any branch, for 'all') still has
 * to book in: { count, first }.
 */
export function incomingTransfers(list = [], branchId = 'all') {
  const mine = branchId === 'all' ? list : list.filter((tr) => idOf(tr.toBranchId) === branchId);
  return { count: mine.length, first: mine[0] ?? null };
}

/**
 * Everything the Owner Home needs, fetched in parallel. Each part loads and
 * fails on its own, so one missing permission never blanks the whole page.
 */
export function useOwnerHomeData() {
  const { user, permissions } = useAuth();
  const isOwner = user?.role === 'admin';
  const can = (module, action) => canDo(user, permissions, module, action);
  const { selectedBranchId, ownBranch } = useBranchSelection();
  // "Branches today" only for shops with 2+ open branches (not while loading).
  const { isMultiBranch } = useBranchCount();
  // Owner: the top-bar choice. Others: the server already limits them to their branch.
  const branchId = isOwner ? selectedBranchId : 'all';
  const oneBranch = branchId !== 'all';
  const b = oneBranch ? { branchId } : {};
  const receivingBranch = isOwner ? branchId : (ownBranch?.id ?? 'all');
  const r = monthToDateRanges();

  const queries = useQueries({
    queries: [
      { queryKey: ['home', 'summary', branchId], queryFn: () => getDashboardSummary(b).then(unwrap), enabled: can('reports', 'dashboard'), staleTime: HOME_FRESH_MS },
      { queryKey: ['home', 'pnl', r.month, branchId], queryFn: () => getProfitLoss({ ...r.month, ...b }).then(unwrap), enabled: can('reports', 'profitLoss') },
      { queryKey: ['home', 'pnl', r.prevMonth, branchId], queryFn: () => getProfitLoss({ ...r.prevMonth, ...b }).then(unwrap), enabled: can('reports', 'profitLoss') },
      { queryKey: ['home', 'lowStock', branchId], queryFn: () => getLowStock(b).then(unwrap), enabled: can('reports', 'lowStock') },
      { queryKey: ['home', 'dues'], queryFn: () => getOutstandingBalance({ limit: 5 }).then(unwrap), enabled: can('payments', 'viewLedger') },
      // Shared with the top bar and the Branches page (one request)
      { ...branchesListQuery(), enabled: isOwner },
      { queryKey: ['home', 'branchesToday', r.today], queryFn: () => getBranchComparison({ startDate: r.today, endDate: r.today }).then(unwrap), enabled: isOwner && isMultiBranch, staleTime: HOME_FRESH_MS },
      { queryKey: ['home', 'branchesMonth', r.month], queryFn: () => getBranchComparison(r.month).then(unwrap), enabled: isOwner && isMultiBranch },
      { queryKey: ['home', 'recentSales', branchId], queryFn: () => getSales({ limit: 6, ...b }).then(unwrap), enabled: can('sales', 'view'), staleTime: HOME_FRESH_MS },
      {
        queryKey: ['home', 'incoming', receivingBranch],
        queryFn: () =>
          loadAllPages(
            (page) => getTransfers({ status: 'sent', ...page, ...(receivingBranch !== 'all' ? { branchId: receivingBranch } : {}) }),
            { limit: 100 }
          ).then((list) => incomingTransfers(list, receivingBranch)),
        enabled: can('transfers', 'receive'),
      },
      {
        queryKey: ['home', 'pendingAdjustments', branchId],
        queryFn: () => getAdjustments({ status: 'pending', limit: 1, ...b }).then((res) => res?.data?.pagination?.total ?? 0),
        enabled: isOwner && hasFeature(user, 'adjustments'),
      },
      {
        queryKey: ['home', 'pendingCounts', branchId],
        queryFn: () => getStockCounts({ status: 'submitted', limit: 1, ...b }).then((res) => res?.data?.pagination?.total ?? 0),
        enabled: isOwner && hasFeature(user, 'stockCounts'),
      },
      // Same key as the Reports home banner, so closing a month there updates Home too
      { queryKey: ['monthClose', 'status'], queryFn: () => getMonthCloseStatus().then(unwrap), enabled: isOwner && hasFeature(user, 'profitReports') },
      // Sales waiting for review, for any reason (reviewUtils). The first few
      // are enough to word the row by reason; the count gives the total.
      {
        queryKey: ['home', 'salesReview', branchId],
        queryFn: () =>
          getSalesForReview({ status: 'pending', limit: HOME_REVIEW_SAMPLE, ...b }).then((res) =>
            reviewQueueSummary(res?.data?.data ?? [], res?.data?.pagination?.total ?? 0)
          ),
        enabled: can('sales', 'review'),
      },
      // Days with sales in the last week whose cash drawer was not counted,
      // and where each branch stands today (for the evening reminder).
      // Key starts with 'dayClose' so closing a day refreshes it.
      {
        queryKey: ['dayClose', 'recentUnclosed', branchId, r.today],
        queryFn: () => fetchRecentDayCloses({ today: r.today, branchParams: b }),
        enabled: can('dayClose', 'view'),
      },
      // Manager / cashier closes waiting for the owner's OK (every branch, oldest first)
      pendingQuery({ enabled: isOwner && hasFeature(user, 'dayClose') }),
      // Products whose rate changes daily (shared with the menu, one request)
      { ...ratesQuery(), enabled: isOwner },
    ],
  });

  const [
    summary,
    monthPnl,
    prevMonthPnl,
    lowStock,
    dues,
    branches,
    branchesToday,
    branchesMonth,
    recentSales,
    incoming,
    pendingAdjustments,
    pendingCounts,
    monthClose,
    salesReview,
    recentDayCloses,
    pendingDayCloses,
    rates,
  ] = queries;

  // What is owed and what the stock cost: heavier, so only after the till is here
  const mayAskBalances = can('reports', 'dashboard');
  const balancesQuery = useQuery({
    queryKey: ['home', 'balances', branchId],
    queryFn: () => getHomeBalances(b).then(unwrap),
    enabled: mayAskBalances && !summary.isLoading,
    staleTime: BALANCES_FRESH_MS,
  });
  const { toReceive, toPay, stockValue } = balancesQuery.data ?? {};
  const balances = {
    // A right or a feature that was just taken away hides its part before the server does
    data: balancesQuery.data && {
      branchId: balancesQuery.data.branchId ?? null,
      ...(can('payments', 'viewLedger') ? { toReceive } : {}),
      ...(can('suppliers', 'view') ? { toPay } : {}),
      ...(can('reports', 'lowStock') && hasFeature(user, 'reports') && canSeeCostFor(user, permissions) ? { stockValue } : {}),
    },
    // Not for an older server or a refusal: then there is no card
    failed: couldNotLoad(balancesQuery) && !isUnknownToServer(balancesQuery) && !wasRefused(balancesQuery),
    refetch: balancesQuery.refetch,
    // Also while it waits for the till
    isLoading: mayAskBalances && balancesQuery.data === undefined && !balancesQuery.isError && balancesQuery.fetchStatus !== 'paused',
  };

  // A feature that was just switched off must not show what was loaded before
  const only = (on, query) => (on ? query : { ...query, data: undefined, isLoading: false, isError: false, fetchStatus: 'idle' });
  const owner = (feature) => isOwner && hasFeature(user, feature);

  // The branch list, the rates and the finished month are shared with other
  // screens: they may be here although Home itself could not load anything.
  const shared = [branches, rates, monthClose];
  const all = [...queries, balancesQuery];
  const missing = all.filter(couldNotLoad);
  const own = all.filter((q) => !shared.includes(q));

  return {
    /** Nothing of Home loaded, and nothing is on its way */
    allFailed: missing.length > 0 && !own.some((q) => q.data !== undefined || q.isLoading),
    retryAll: () => missing.forEach((q) => q.refetch()),
    isOwner,
    can,
    branchId,
    oneBranch,
    isMultiBranch,
    summary,
    monthPnl: only(can('reports', 'profitLoss'), monthPnl),
    prevMonthPnl: only(can('reports', 'profitLoss'), prevMonthPnl),
    lowStock,
    dues: only(can('payments', 'viewLedger'), dues),
    balances,
    branches,
    branchesToday,
    branchesMonth,
    recentSales,
    incoming: only(can('transfers', 'receive'), incoming),
    pendingAdjustments: only(owner('adjustments'), pendingAdjustments),
    pendingCounts: only(owner('stockCounts'), pendingCounts),
    monthClose: only(owner('profitReports'), monthClose),
    salesReview,
    recentDayCloses: only(can('dayClose', 'view'), recentDayCloses),
    pendingDayCloses: only(owner('dayClose'), pendingDayCloses),
    rates,
  };
}
