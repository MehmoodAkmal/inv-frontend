import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BranchDot, branchColorClass, cn, focusRing } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import ReportFrame from '../parts/ReportFrame';
import KpiCard from '../parts/KpiCard';
import SalesChart from './SalesChart';
import { useReportFrame } from '../useReportFrame';
import { useReport } from '../useReport';
import { changePct, countCell, formatPct, hasProfit, moneyCell, pctCell, periodText } from '../reportUtils';
import { summaryRows } from '../reportData';
import { hasFeature } from '../../../utils/features';

function BranchCallout({ kind, branch, branches }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  return (
    <Link
      to={`/branches/${branch.branchId}`}
      className={cn('block rounded-lg border border-border bg-surface-raised p-4 shadow-sm hover:bg-surface', focusRing)}
    >
      <p className="text-caption font-semibold uppercase tracking-wide text-muted">{t(`reports.summary.${kind}`)}</p>
      <p className="mt-1 flex items-center gap-2 text-body font-semibold text-fg">
        <BranchDot colorClass={branchColorClass(branch.branchId, branches)} />
        {branch.branchName}
      </p>
      <p className="mt-1 text-body-sm text-muted">
        {t('reports.summary.branchLine', { profit: fmtCurr(branch.netProfit, 0), sales: fmtCurr(branch.netSales, 0) })}
      </p>
    </Link>
  );
}

/** "How did my business do?" — key numbers, the sales curve and the best / worst branch. */
export default function BusinessSummary() {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const frame = useReportFrame();
  const q = useReport('business-summary', frame.apiParams);
  const res = q.data;
  const d = res?.data;
  const c = frame.compare !== 'none' ? res?.compare : null;
  const loading = q.isLoading || !d;
  const on = (key) => hasFeature(frame.user, key);
  const profit = hasProfit(d) && on('profitReports');
  const compareLabel = c && res?.compareTo ? periodText(res.compareTo, i18n.language) : null;
  const vs = compareLabel ? t('reports.vs', { label: compareLabel }) : undefined;
  const money = (v) => fmtCurr(v, 0);
  // Figures of features this shop doesn't have. Expenses and salaries stay while they are not zero.
  const hidden = new Set(
    [
      !on('udhaar') && 'moneyOwedNow',
      !on('profitReports') && ['grossProfit', 'netProfit', 'grossMarginPct', 'netMarginPct'],
      !on('expenses') && !d?.expenses && 'expenses',
      !on('salaries') && !d?.salaries && 'salaries',
      !on('expenses') && !on('salaries') && !d?.expenses && !d?.salaries && 'expensesSalaries',
    ]
      .flat()
      .filter(Boolean)
  );
  const rows = summaryRows(d, c).filter((r) => !hidden.has(r.key));
  const row = (key) => rows.find((r) => r.key === key) ?? {};
  const pct = (key) => (c ? changePct(row(key).value, row(key).prev) : null);

  const cards = [
    { key: 'netSales', detail: d && t('reports.kpi.salesCount', { count: d.saleCount ?? 0 }) },
    profit && { key: 'grossProfit', detail: t('reports.kpi.margin', { pct: formatPct(d.grossMarginPct) }) },
    profit && {
      key: 'expensesSalaries',
      goodWhenUp: false,
      detail: t('reports.kpi.expensesSalariesDetail', { expenses: money(d.expenses), salaries: money(d.salaries) }),
    },
    profit && {
      key: 'netProfit',
      tone: d.netProfit < 0 ? 'danger' : undefined,
      detail: t('reports.kpi.margin', { pct: formatPct(d.netMarginPct) }),
    },
    {
      key: 'cashCollected',
      detail: d && t('reports.kpi.cashDetail', { sales: money(d.cashCollectedDetail?.cashSales), payments: money(d.cashCollectedDetail?.customerPayments) }),
    },
    { key: 'moneyOwedNow', goodWhenUp: false, noChange: true, detail: t('reports.kpi.owedDetail') },
    // What the business owes its suppliers now (whole business; only sent to the owner / profit-and-loss viewers)
    on('suppliers') && typeof d?.owedToSuppliers === 'number' && {
      key: 'owedToSuppliers',
      value: d.owedToSuppliers,
      noChange: true,
      detail: t('reports.kpi.owedToSuppliersDetail'),
    },
  ]
    .filter(Boolean)
    .filter((card) => !hidden.has(card.key));

  const getExport = (tr) => ({
    sections: [
      {
        title: tr('reports.export.keyFigures'),
        columns: [
          { label: tr('reports.export.item') },
          { label: tr('reports.export.thisPeriod') },
          ...(c ? [{ label: tr('reports.export.comparePeriod') }, { label: tr('reports.export.changePct'), pct: true }] : []),
        ],
        rows: [
          ...rows.map((r) => {
            const cell = (v) => (r.kind === 'money' ? moneyCell(v) : r.kind === 'pct' ? pctCell(v) : countCell(v));
            return [
              tr(`reports.figures.${r.key}`),
              cell(r.value),
              ...(c ? [cell(r.prev), r.kind === 'pct' ? null : changePct(r.value, r.prev)] : []),
            ];
          }),
          // A snapshot of now: the same in both columns, so no change
          ...(on('suppliers') && typeof d?.owedToSuppliers === 'number'
            ? [[tr('reports.figures.owedToSuppliers'), moneyCell(d.owedToSuppliers), ...(c ? [null, null] : [])]]
            : []),
        ],
      },
      {
        title: d?.seriesUnit === 'month' ? tr('reports.summary.byMonth') : tr('reports.summary.byDay'),
        columns: [
          { label: tr('reports.export.date') },
          { label: tr('reports.figures.saleCount'), number: true },
          { label: tr('reports.figures.netSales'), money: true },
          ...(profit ? [{ label: tr('reports.figures.grossProfit'), money: true }] : []),
        ],
        rows: (d?.series ?? []).map((p) => [p.date, p.saleCount, p.netSales, ...(profit ? [p.grossProfit] : [])]),
      },
    ],
  });

  return (
    <ReportFrame
      reportId="business-summary"
      title={t('nav.items.businessSummary')}
      question={t('reports.catalog.summary')}
      frame={frame}
      response={res}
      loading={loading}
      fetching={q.isFetching}
      error={q.error}
      onRetry={() => q.refetch()}
      getExport={d ? getExport : null}
    >
      <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2', profit ? 'xl:grid-cols-3' : 'lg:grid-cols-3')}>
        {cards.map((card) => (
          <KpiCard
            key={card.key}
            label={t(`reports.figures.${card.key}`)}
            value={d ? money(card.value ?? row(card.key).value) : ''}
            detail={card.detail}
            pct={card.noChange ? null : pct(card.key)}
            goodWhenUp={card.goodWhenUp ?? true}
            changeLabel={vs}
            tone={card.tone}
            loading={loading}
          />
        ))}
      </div>

      <SalesChart
        series={d?.series}
        unit={d?.seriesUnit}
        showProfit={profit}
        compareTotal={c?.netSales}
        compareLabel={compareLabel}
        loading={loading}
      />

      {frame.allBranches && profit && d?.bestBranch && d?.worstBranch && d.bestBranch.branchId !== d.worstBranch.branchId && (
        <section aria-label={t('reports.summary.branchesTitle')}>
          <h2 className="mb-2 text-body font-semibold text-fg">{t('reports.summary.branchesTitle')}</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <BranchCallout kind="best" branch={d.bestBranch} branches={frame.branches} />
            <BranchCallout kind="worst" branch={d.worstBranch} branches={frame.branches} />
          </div>
        </section>
      )}
    </ReportFrame>
  );
}
