/** Report data shaping shared by the screens and their exports (pure, testable). */
import { hasProfit } from './reportUtils';

/** The figures shown (and exported), in order. profit: only with reports.profitLoss. */
export function summaryRows(d, c) {
  if (!d) return [];
  const profit = hasProfit(d);
  const costs = (x) => (x ? (Number(x.expenses) || 0) + (Number(x.salaries) || 0) : null);
  const rows = [
    { key: 'netSales', value: d.netSales, prev: c?.netSales, kind: 'money' },
    { key: 'salesBeforeReturns', value: d.salesBeforeReturns, prev: c?.salesBeforeReturns, kind: 'money' },
    { key: 'returns', value: d.returns?.amount, prev: c?.returns?.amount, kind: 'money', goodWhenUp: false },
    { key: 'saleCount', value: d.saleCount, prev: c?.saleCount, kind: 'number' },
    { key: 'averageSale', value: d.averageSale, prev: c?.averageSale, kind: 'money' },
  ];
  if (profit) {
    rows.push(
      { key: 'costOfGoods', value: d.costOfGoods, prev: c?.costOfGoods, kind: 'money', goodWhenUp: false },
      { key: 'grossProfit', value: d.grossProfit, prev: c?.grossProfit, kind: 'money' },
      { key: 'grossMarginPct', value: d.grossMarginPct, prev: c?.grossMarginPct, kind: 'pct' },
      { key: 'expenses', value: d.expenses, prev: c?.expenses, kind: 'money', goodWhenUp: false },
      { key: 'salaries', value: d.salaries, prev: c?.salaries, kind: 'money', goodWhenUp: false },
      { key: 'expensesSalaries', value: costs(d), prev: costs(c), kind: 'money', goodWhenUp: false },
      // Lost / found stock (the server sends them with the profit figures; older closed months have none)
      ...(typeof d.stockLost === 'number'
        ? [
            { key: 'stockLost', value: d.stockLost, prev: c?.stockLost, kind: 'money', goodWhenUp: false },
            { key: 'stockFound', value: d.stockFound ?? 0, prev: c?.stockFound, kind: 'money' },
          ]
        : []),
      { key: 'netProfit', value: d.netProfit, prev: c?.netProfit, kind: 'money' },
      { key: 'netMarginPct', value: d.netMarginPct, prev: c?.netMarginPct, kind: 'pct' }
    );
  }
  rows.push(
    { key: 'cashCollected', value: d.cashCollected, prev: c?.cashCollected, kind: 'money' },
    { key: 'moneyOwedNow', value: d.moneyOwedNow, prev: null, kind: 'money', goodWhenUp: false }
  );
  return rows;
}

const catAmount = (x, category) => x?.expensesByCategory?.find((e) => e.category === category)?.amount ?? 0;

/**
 * Statement lines, top to bottom. minus: shown as a deduction; goodWhenUp=false
 * for costs. Expense categories are the union of this and the compare period.
 */
export function statementLines(total, compareTotal) {
  const cats = [
    ...new Set([...(total?.expensesByCategory ?? []), ...(compareTotal?.expensesByCategory ?? [])].map((e) => e.category)),
  ];
  return [
    { key: 'revenue', get: (x) => x?.revenue },
    { key: 'returns', get: (x) => x?.returns, minus: true, goodWhenUp: false },
    { key: 'netSales', get: (x) => x?.netSales, kind: 'subtotal' },
    { key: 'costOfGoods', get: (x) => x?.costOfGoods, minus: true, goodWhenUp: false },
    { key: 'grossProfit', get: (x) => x?.grossProfit, kind: 'subtotal', margin: (x) => x?.grossMarginPct },
    { key: 'expensesHeader', kind: 'header' },
    ...cats.map((cat) => ({ key: `cat:${cat}`, category: cat, get: (x) => catAmount(x, cat), minus: true, goodWhenUp: false, indent: true })),
    { key: 'expenses', get: (x) => x?.expenses, minus: true, goodWhenUp: false, kind: 'subtotal-minor' },
    { key: 'salaries', get: (x) => x?.salaries, minus: true, goodWhenUp: false },
    // Net profit = gross profit - expenses - salaries - stock lost + stock found
    { key: 'stockLost', get: (x) => x?.stockLost ?? 0, minus: true, goodWhenUp: false },
    { key: 'stockFound', get: (x) => x?.stockFound ?? 0 },
    { key: 'netProfit', get: (x) => x?.netProfit, kind: 'total', margin: (x) => x?.netMarginPct },
  ];
}

/**
 * Lines of the movements table. goodWhenUp: true (sold), false (returns,
 * removals) or null (neither, e.g. transfers). byReason rows come from both periods.
 */
export function movementLines(m, cm) {
  const reasons = [...new Set([...(m?.adjusted?.byReason ?? []), ...(cm?.adjusted?.byReason ?? [])].map((r) => r.reason))];
  const reason = (x, r) => x?.adjusted?.byReason?.find((b) => b.reason === r);
  // Stock typed in when the shop started (setup or a new product): its own line,
  // only when there is some, so "Bought in" is real purchases. Older movements
  // have no flag and stay in "Bought in".
  const hasOpening = Number(m?.openingStock?.units) > 0 || Number(cm?.openingStock?.units) > 0;
  // Stock in the owner undid: only when there is some
  const hasUndone = Number(m?.purchaseUndone?.units) > 0 || Number(cm?.purchaseUndone?.units) > 0;
  // Products that were moved to loose ones: only when there are some. Out counts bags, in counts kg.
  const moved = ['repackedOut', 'repackedIn'].filter((key) => Number(m?.[key]?.units) > 0 || Number(cm?.[key]?.units) > 0);
  return [
    { key: 'purchased', get: (x) => x?.purchased?.units, value: (x) => x?.purchased?.value, goodWhenUp: null },
    ...(hasOpening
      ? [{ key: 'openingStock', get: (x) => x?.openingStock?.units ?? 0, value: (x) => x?.openingStock?.value ?? 0, goodWhenUp: null }]
      : []),
    ...(hasUndone
      ? [{ key: 'purchaseUndone', get: (x) => x?.purchaseUndone?.units ?? 0, value: (x) => x?.purchaseUndone?.value ?? 0, goodWhenUp: null }]
      : []),
    { key: 'sold', get: (x) => x?.sold?.units, goodWhenUp: true },
    { key: 'returnedByCustomers', get: (x) => x?.returnedByCustomers?.units, goodWhenUp: false },
    { key: 'transferredIn', get: (x) => x?.transferredIn?.units, goodWhenUp: null },
    { key: 'transferredOut', get: (x) => x?.transferredOut?.units, goodWhenUp: null },
    { key: 'transferCancelledBack', get: (x) => x?.transferCancelledBack?.units, goodWhenUp: null },
    ...moved.map((key) => ({ key, get: (x) => x?.[key]?.units ?? 0, goodWhenUp: null })),
    { key: 'adjustedAdded', get: (x) => x?.adjusted?.added, value: (x) => x?.adjusted?.valueAdded, goodWhenUp: null },
    { key: 'adjustedRemoved', get: (x) => x?.adjusted?.removed, value: (x) => x?.adjusted?.valueRemoved, goodWhenUp: false },
    ...reasons.map((r) => ({
      key: `reason:${r}`,
      reason: r,
      indent: true,
      get: (x) => (reason(x, r) ? (reason(x, r).added ?? 0) - (reason(x, r).removed ?? 0) : 0),
      signed: true,
      goodWhenUp: null,
    })),
  ];
}

/** Which top / bottom lists to show: profit lists need the profit figures. */
export const rankingTabs = (profit) => [...(profit ? ['topByProfit', 'bottomByProfit'] : []), 'topByUnits', 'bottomByUnits'];

/** Whether the stock report has its money figures: the server leaves them out for people who may not see cost. */
export const hasStockValue = (onHand) => typeof onHand?.stockValue === 'number';

export const STOCK_LISTS = ['lowStock', 'outOfStock', 'slowMovers'];

export const BUCKETS = [
  { key: 'days0to30', color: 'bg-info' },
  { key: 'days31to60', color: 'bg-warning/60' },
  { key: 'days61to90', color: 'bg-warning' },
  { key: 'over90', color: 'bg-danger' },
];
