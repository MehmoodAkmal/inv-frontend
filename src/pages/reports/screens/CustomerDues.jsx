import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BranchDot, Card, CardHeader, EmptyState, SearchInput, branchColorClass, cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { phoneMatches } from '../../../utils/phone';
import SwitchedOffBadge from '../../customers/SwitchedOffBadge';
import ReportFrame from '../parts/ReportFrame';
import DataTable from '../parts/DataTable';
import ReportIcon from '../parts/ReportIcon';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import { useReportFrame } from '../useReportFrame';
import { useReport } from '../useReport';
import { formatDate } from '../../stock/stockShared';
import { formatNumber } from '../reportUtils';
import { BUCKETS } from '../reportData';

/** One stacked bar of how old the money owed is, with the amount per age. */
function AgeingBar({ totals, totalOwed }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const sum = Math.max(1, Number(totalOwed) || BUCKETS.reduce((s, b) => s + (Number(totals?.[b.key]) || 0), 0));
  return (
    <Card>
      <CardHeader title={t('reports.dues.ageingTitle')} description={t('reports.dues.ageingHint')} />
      <div className="p-4">
        <div className="flex h-6 w-full overflow-hidden rounded-md bg-fg/10" role="img" aria-label={t('reports.dues.ageingTitle')}>
          {BUCKETS.map((b) => {
            const v = Number(totals?.[b.key]) || 0;
            return v > 0 ? <span key={b.key} className={cn('h-full', b.color)} style={{ width: `${(v / sum) * 100}%` }} /> : null;
          })}
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {BUCKETS.map((b) => (
            <div key={b.key} className="min-w-0">
              <dt className="flex items-center gap-1.5 text-caption text-muted">
                <span className={cn('h-2.5 w-2.5 shrink-0 rounded-sm', b.color)} aria-hidden="true" />
                {t(`reports.dues.buckets.${b.key}`)}
              </dt>
              <dd className="money mt-0.5 text-body font-semibold text-fg">{fmtCurr(totals?.[b.key] ?? 0, 0)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Card>
  );
}

/** "Who owes me, and for how long?" — as of today; the period does not apply. */
export default function CustomerDues() {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const frame = useReportFrame({ withPeriod: false });
  const params = frame.apiParams.branchId ? { branchId: frame.apiParams.branchId } : {};
  const q = useReport('customer-dues', params);
  const res = q.data;
  const d = res?.data;
  const [query, setQuery] = useState('');
  const showBranch = frame.allBranches;

  const customers = useMemo(() => {
    const s = query.trim().toLowerCase();
    return (d?.customers ?? []).filter((c) => !s || c.name?.toLowerCase().includes(s) || phoneMatches(c.phone, s));
  }, [d, query]);

  const money = (v, strong) => (
    <span className={cn('money', strong ? 'font-semibold text-fg' : v ? 'text-fg' : 'text-muted')}>{fmtCurr(v ?? 0, 0)}</span>
  );
  const columns = [
    {
      key: 'name',
      label: t('reports.dues.customer'),
      sort: (r) => r.name,
      render: (r) => (
        <span className="block">
          <span className="block">{r.name}</span>
          {r.phone && <span className="block text-caption font-normal text-muted">{r.phone}</span>}
          <SwitchedOffBadge customer={r} className="mt-0.5" />
        </span>
      ),
    },
    ...(showBranch
      ? [
          {
            key: 'branch',
            label: t('reports.branches.branch'),
            sort: (r) => r.branchName ?? '',
            render: (r) => (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <BranchDot colorClass={r.branchId ? branchColorClass(r.branchId, frame.branches) : undefined} />
                {r.branchName || '–'}
              </span>
            ),
          },
        ]
      : []),
    { key: 'balance', label: t('reports.dues.owes'), align: 'end', sort: (r) => r.balance, render: (r) => money(r.balance, true) },
    ...BUCKETS.map((b) => ({
      key: b.key,
      label: t(`reports.dues.buckets.${b.key}`),
      align: 'end',
      sort: (r) => r[b.key],
      render: (r) => money(r[b.key]),
    })),
    {
      key: 'oldest',
      label: t('reports.dues.oldest'),
      align: 'end',
      sort: (r) => r.oldestUnpaidDays ?? 0,
      render: (r) =>
        r.oldestUnpaidDate ? (
          <span className={cn('text-body-sm', (r.oldestUnpaidDays ?? 0) > 90 ? 'font-semibold text-danger' : 'text-muted')}>
            {t('reports.dues.daysAgo', { count: r.oldestUnpaidDays ?? 0 })}
          </span>
        ) : (
          '–'
        ),
    },
  ];

  const getExport = (tr) => ({
    sections: [
      {
        title: tr('reports.dues.ageingTitle'),
        columns: [{ label: tr('reports.dues.age') }, { label: tr('reports.dues.owes'), money: true }],
        rows: [...BUCKETS.map((b) => [tr(`reports.dues.buckets.${b.key}`), d?.totals?.[b.key] ?? 0]), [tr('reports.total'), d?.totalOwed ?? 0]],
      },
      {
        title: tr('reports.dues.customersTitle'),
        columns: [
          { label: tr('reports.dues.customer') },
          { label: tr('reports.dues.phone') },
          ...(showBranch ? [{ label: tr('reports.branches.branch') }] : []),
          { label: tr('reports.dues.owes'), money: true },
          ...BUCKETS.map((b) => ({ label: tr(`reports.dues.buckets.${b.key}`), money: true })),
          { label: tr('reports.dues.oldestDate') },
          { label: tr('reports.dues.oldestDays'), number: true },
        ],
        rows: (d?.customers ?? []).map((c) => [
          c.isActive === false ? `${c.name} (${tr('customers.switchedOff')})` : c.name,
          c.phone ?? '',
          ...(showBranch ? [c.branchName ?? ''] : []),
          c.balance,
          ...BUCKETS.map((b) => c[b.key] ?? 0),
          c.oldestUnpaidDate ?? '',
          c.oldestUnpaidDays ?? '',
        ]),
      },
    ],
  });

  const asOf = d?.asOf ? formatDate(`${d.asOf}T12:00:00+05:00`, i18n.language) : '';
  return (
    <ReportFrame
      reportId="customer-dues"
      title={t('nav.items.duesReport')}
      question={t('reports.catalog.dues')}
      frame={frame}
      response={res}
      loading={q.isLoading}
      fetching={q.isFetching}
      error={q.error}
      onRetry={() => q.refetch()}
      showPeriod={false}
      showCompare={false}
      getExport={d ? getExport : null}
      note={d && <span>{t('reports.dues.asOf', { date: asOf })}</span>}
    >
      {q.isLoading || !d ? (
        <ListSkeleton rows={5} className="h-14" />
      ) : d.customerCount === 0 ? (
        <EmptyState icon={<ReportIcon name="dues" />} title={t('reports.dues.noneTitle')} message={t('reports.dues.noneDetail')} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card className="p-4">
              <p className="text-body-sm font-medium text-muted">{t('reports.dues.totalOwed')}</p>
              <p className="money mt-1 text-title font-bold text-fg">{fmtCurr(d.totalOwed, 0)}</p>
              <p className="mt-0.5 text-caption text-muted">{t('reports.dues.customerCount', { count: d.customerCount, formatted: formatNumber(d.customerCount) })}</p>
            </Card>
            <Card className="p-4">
              <p className="text-body-sm font-medium text-muted">{t('reports.dues.overdue')}</p>
              <p className={cn('money mt-1 text-title font-bold', d.totals?.over90 ? 'text-danger' : 'text-fg')}>
                {fmtCurr((d.totals?.days61to90 ?? 0) + (d.totals?.over90 ?? 0), 0)}
              </p>
              <p className="mt-0.5 text-caption text-muted">{t('reports.dues.overdueDetail')}</p>
            </Card>
          </div>
          <AgeingBar totals={d.totals} totalOwed={d.totalOwed} />
          <section aria-label={t('reports.dues.customersTitle')} className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-body font-semibold text-fg">{t('reports.dues.customersTitle')}</h2>
              <SearchInput label={t('reports.dues.search')} value={query} onChange={setQuery} className="sm:w-72" />
            </div>
            {customers.length === 0 ? (
              <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-body-sm text-muted">{t('reports.products.noMatch')}</p>
            ) : (
              <DataTable
                label={t('reports.dues.customersTitle')}
                columns={columns}
                rows={customers}
                rowKey={(r) => r.customerId}
                rowHref={(r) => `/customers/${r.customerId}/ledger`}
                defaultSort={{ key: 'balance', dir: 'desc' }}
              />
            )}
            <p className="text-caption text-muted">{t('reports.dues.statementHint')}</p>
          </section>
        </>
      )}
    </ReportFrame>
  );
}
