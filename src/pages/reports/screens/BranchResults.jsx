import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BranchDot, EmptyState, branchColorClass, cn, focusRing } from '../../../design-system';
import { useBranchCount } from '../../../navigation/branchSelection';
import MultiBranchNeeded from '../../branches/MultiBranchNeeded';
import { useCurrency } from '../../../utils/currency';
import ReportFrame from '../parts/ReportFrame';
import DataTable from '../parts/DataTable';
import ChangeText from '../parts/ChangeText';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import ReportIcon from '../parts/ReportIcon';
import { useReportFrame } from '../useReportFrame';
import { useReport } from '../useReport';
import { formatPct, periodText } from '../reportUtils';
import { hasFeature } from '../../../utils/features';

function ShareBar({ pct, colorClass }) {
  const v = Math.max(0, Math.min(100, Number(pct) || 0));
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 w-14 overflow-hidden rounded-full bg-fg/10 xl:w-24" aria-hidden="true">
        <span className={cn('block h-full rounded-full', colorClass)} style={{ width: `${v}%` }} />
      </span>
      <span className="money text-body-sm text-fg">{formatPct(v)}</span>
    </span>
  );
}

/** One open branch: nothing to compare, so say what is needed instead. */
function SingleBranchView() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-[1280px] space-y-6">
      <div>
        <Link
          to="/reports"
          className={cn('inline-flex min-h-touch items-center gap-1 rounded text-body-sm font-medium text-primary hover:underline', focusRing)}
        >
          <span aria-hidden="true" className="rtl:rotate-180">
            ←
          </span>
          {t('nav.items.allReports')}
        </Link>
        <h1 className="mt-1 text-title font-bold tracking-tight text-fg">{t('nav.items.branchResults')}</h1>
      </div>
      <MultiBranchNeeded feature="branchResults" />
    </div>
  );
}

/** "Which branch is doing best?" — one row per branch (owner only). */
export default function BranchResults() {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const { isSingleBranch, isMultiBranch } = useBranchCount();
  const frame = useReportFrame();
  const profit = hasFeature(frame.user, 'profitReports');
  const udhaar = hasFeature(frame.user, 'udhaar');
  // Every branch side by side, so the branch choice does not apply here
  const { branchId: _ignored, ...params } = frame.apiParams;
  // Not loaded until the shop is known to have 2+ branches (skeleton meanwhile).
  const q = useReport('branch-performance', params, { enabled: isMultiBranch });
  const res = q.data;
  const d = res?.data;
  const comparing = frame.compare !== 'none' && Boolean(res?.compare);
  const compareLabel = comparing ? periodText(res?.compareTo, i18n.language) : '';
  const rows = d?.branches ?? [];
  const money = (v) => <span className="money">{fmtCurr(v, 0)}</span>;
  const color = (row) => branchColorClass(row.branchId, frame.branches);

  const columns = [
    {
      key: 'branch',
      label: t('reports.branches.branch'),
      sort: (r) => r.branchName,
      render: (r) => (
        <span className="inline-flex items-center gap-2">
          <BranchDot colorClass={color(r)} />
          <span className="whitespace-nowrap">{r.branchName}</span>
          {r.isActive === false && <span className="text-caption font-normal text-muted">({t('branches.status.closed')})</span>}
        </span>
      ),
    },
    { key: 'netSales', label: t('reports.figures.netSales'), align: 'end', sort: (r) => r.netSales, render: (r) => money(r.netSales) },
    {
      key: 'share',
      label: t('reports.branches.share'),
      sort: (r) => r.shareOfSalesPct,
      render: (r) => <ShareBar pct={r.shareOfSalesPct} colorClass={color(r)} />,
    },
    { key: 'grossProfit', label: t('reports.figures.grossProfit'), align: 'end', sort: (r) => r.grossProfit, render: (r) => money(r.grossProfit) },
    {
      key: 'netProfit',
      label: t('reports.figures.netProfit'),
      align: 'end',
      sort: (r) => r.netProfit,
      render: (r) => <span className={cn('money font-semibold', r.netProfit < 0 ? 'text-danger' : 'text-fg')}>{fmtCurr(r.netProfit, 0)}</span>,
    },
    ...(comparing
      ? [
          {
            key: 'growth',
            label: t('reports.branches.growth'),
            align: 'end',
            sort: (r) => r.growth?.netSalesPct ?? -Infinity,
            render: (r) => <ChangeText pct={r.growth?.netSalesPct ?? null} empty={<span className="text-caption text-muted">–</span>} />,
          },
        ]
      : []),
  ].filter((col) => profit || !['grossProfit', 'netProfit'].includes(col.key));

  const total = d?.total;
  const footer = total && {
    netSales: money(total.netSales),
    share: <span className="money">100%</span>,
    grossProfit: money(total.grossProfit),
    netProfit: <span className={cn('money', total.netProfit < 0 ? 'text-danger' : 'text-fg')}>{fmtCurr(total.netProfit, 0)}</span>,
    growth: undefined,
  };

  const getExport = (tr) => ({
    sections: [
      {
        title: tr('nav.items.branchResults'),
        columns: [
          { label: tr('reports.branches.branch') },
          { label: tr('reports.figures.netSales'), money: true },
          { label: tr('reports.branches.share'), pct: true },
          { label: tr('reports.figures.saleCount'), number: true },
          { label: tr('reports.figures.grossProfit'), money: true },
          { label: tr('reports.figures.expenses'), money: true },
          { label: tr('reports.figures.salaries'), money: true },
          { label: tr('reports.figures.netProfit'), money: true },
          { label: tr('reports.figures.cashCollected'), money: true },
          { label: tr('reports.figures.moneyOwedNow'), money: true },
          ...(comparing ? [{ label: `${tr('reports.branches.growth')} (${compareLabel})`, pct: true }] : []),
        ],
        rows: [
          ...rows.map((r) => [
            r.branchName,
            r.netSales,
            r.shareOfSalesPct,
            r.saleCount,
            r.grossProfit,
            r.expenses,
            r.salaries,
            r.netProfit,
            r.cashCollected,
            r.moneyOwedNow,
            ...(comparing ? [r.growth?.netSalesPct ?? null] : []),
          ]),
          ...(total
            ? [[tr('reports.total'), total.netSales, 100, total.saleCount, total.grossProfit, total.expenses, total.salaries, total.netProfit, total.cashCollected, total.moneyOwedNow, ...(comparing ? [null] : [])]]
            : []),
        ],
      },
    ],
  });

  // The export leaves out the same columns (by position in its column list)
  const exportData = (tr) => {
    const { sections } = getExport(tr);
    const hidden = [
      !profit && ['reports.figures.grossProfit', 'reports.figures.netProfit'],
      !udhaar && ['reports.figures.moneyOwedNow'],
    ]
      .flat()
      .filter(Boolean)
      .map((key) => tr(key));
    return {
      sections: sections.map((section) => {
        const keep = section.columns.map((column) => !hidden.includes(column.label));
        return {
          ...section,
          columns: section.columns.filter((_, i) => keep[i]),
          rows: section.rows.map((row) => row.filter((_, i) => keep[i])),
        };
      }),
    };
  };

  if (isSingleBranch) return <SingleBranchView />;

  return (
    <ReportFrame
      reportId="branches"
      title={t('nav.items.branchResults')}
      question={t('reports.catalog.branches')}
      frame={frame}
      response={res}
      loading={q.isLoading || !isMultiBranch}
      fetching={q.isFetching}
      error={q.error}
      onRetry={() => q.refetch()}
      getExport={d ? exportData : null}
      showBranch={false}
    >
      {q.isLoading || !d ? (
        <ListSkeleton rows={4} className="h-16" />
      ) : rows.length === 0 ? (
        <EmptyState icon={<ReportIcon name="compare" />} title={t('reports.empty.noBranches')} />
      ) : (
        <>
          {!total?.saleCount && <p className="text-body-sm text-muted">{t('reports.empty.noSales')}</p>}
          <DataTable
            label={t('nav.items.branchResults')}
            columns={columns}
            rows={rows}
            rowKey={(r) => r.branchId}
            rowHref={(r) => `/branches/${r.branchId}`}
            defaultSort={{ key: profit ? 'netProfit' : 'netSales', dir: 'desc' }}
            footer={footer}
          />
          <p className="text-caption text-muted">{t('reports.branches.hint')}</p>
        </>
      )}
    </ReportFrame>
  );
}
