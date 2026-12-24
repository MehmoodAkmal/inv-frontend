import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, EmptyState, SearchInput, cn } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import ReportFrame from '../parts/ReportFrame';
import DataTable from '../parts/DataTable';
import ReportIcon from '../parts/ReportIcon';
import ListSkeleton from '../../stock/parts/ListSkeleton';
import { useReportFrame } from '../useReportFrame';
import { useReport } from '../useReport';
import { karachiDay } from '../../../utils/dates';
import { formatDate } from '../../stock/stockShared';
import { formatNumber } from '../reportUtils';

/**
 * "What do I owe my suppliers?" — balances as of now, for the whole business
 * (suppliers are not tied to a branch, so there is no period or branch choice).
 */
export default function SupplierDues() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { fmtCurr } = useCurrency();
  const frame = useReportFrame({ withPeriod: false });
  const q = useReport('supplier-dues', {});
  const res = q.data;
  const d = res?.data;
  const [query, setQuery] = useState('');

  const suppliers = useMemo(() => {
    const s = query.trim().toLowerCase();
    return (d?.suppliers ?? []).filter((x) => !s || x.name?.toLowerCase().includes(s) || (x.phone ?? '').includes(s));
  }, [d, query]);

  const date = (iso) => (iso ? formatDate(iso, lang) : '–');
  const columns = [
    {
      key: 'name',
      label: t('reports.supplierDues.supplier'),
      sort: (r) => r.name,
      render: (r) => (
        <span className="block">
          <span className="block">{r.name}</span>
          <span className="block text-caption font-normal text-muted">
            {[r.phone, r.isActive === false ? t('suppliers.inactive') : null].filter(Boolean).join(' · ')}
          </span>
        </span>
      ),
    },
    {
      key: 'balance',
      label: t('reports.supplierDues.balance'),
      align: 'end',
      sort: (r) => r.balance,
      render: (r) =>
        r.balance < 0 ? (
          <span className="money text-info">{t('reports.supplierDues.ahead', { amount: fmtCurr(-r.balance, 0) })}</span>
        ) : (
          <span className="money font-semibold text-fg">{fmtCurr(r.balance, 0)}</span>
        ),
    },
    { key: 'lastPurchase', label: t('reports.supplierDues.lastPurchase'), align: 'end', sort: (r) => r.lastPurchaseAt ?? '', render: (r) => date(r.lastPurchaseAt) },
    { key: 'lastPayment', label: t('reports.supplierDues.lastPayment'), align: 'end', sort: (r) => r.lastPaymentAt ?? '', render: (r) => date(r.lastPaymentAt) },
  ];

  const getExport = (tr) => ({
    sections: [
      {
        title: tr('reports.supplierDues.listTitle'),
        columns: [
          { label: tr('reports.supplierDues.supplier') },
          { label: tr('reports.dues.phone') },
          { label: tr('reports.supplierDues.balance'), money: true },
          { label: tr('reports.supplierDues.lastPurchase') },
          { label: tr('reports.supplierDues.lastPayment') },
        ],
        rows: [
          ...(d?.suppliers ?? []).map((s) => [
            s.name,
            s.phone ?? '',
            s.balance,
            karachiDay(s.lastPurchaseAt ?? null),
            karachiDay(s.lastPaymentAt ?? null),
          ]),
          [tr('reports.supplierDues.totalOwed'), '', d?.totalOwed ?? 0, '', ''],
          [tr('reports.supplierDues.totalAhead'), '', d?.totalAdvance ?? 0, '', ''],
        ],
      },
    ],
  });

  const asOf = d?.asOf ? formatDate(`${d.asOf}T12:00:00+05:00`, lang) : '';
  return (
    <ReportFrame
      reportId="supplier-dues"
      title={t('nav.items.supplierDues')}
      question={t('reports.catalog.supplierDues')}
      frame={frame}
      response={res}
      loading={q.isLoading}
      fetching={q.isFetching}
      error={q.error}
      onRetry={() => q.refetch()}
      showPeriod={false}
      showCompare={false}
      showBranch={false}
      getExport={d ? getExport : null}
      note={d && <span>{t('reports.supplierDues.asOf', { date: asOf })}</span>}
    >
      {q.isLoading || !d ? (
        <ListSkeleton rows={5} className="h-14" />
      ) : d.suppliers.length === 0 ? (
        <EmptyState icon={<ReportIcon name="dues" />} title={t('reports.supplierDues.noneTitle')} message={t('reports.supplierDues.noneDetail')} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card className="p-4">
              <p className="text-body-sm font-medium text-muted">{t('reports.supplierDues.totalOwed')}</p>
              <p className="money mt-1 text-title font-bold text-fg" data-testid="supplier-total-owed">
                {fmtCurr(d.totalOwed, 0)}
              </p>
              <p className="mt-0.5 text-caption text-muted">
                {t('reports.supplierDues.count', { count: d.supplierCount, formatted: formatNumber(d.supplierCount) })}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-body-sm font-medium text-muted">{t('reports.supplierDues.totalAhead')}</p>
              <p className={cn('money mt-1 text-title font-bold', d.totalAdvance ? 'text-info' : 'text-fg')}>
                {fmtCurr(d.totalAdvance, 0)}
              </p>
              <p className="mt-0.5 text-caption text-muted">{t('reports.supplierDues.aheadDetail')}</p>
            </Card>
          </div>
          <section aria-label={t('reports.supplierDues.listTitle')} className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-body font-semibold text-fg">{t('reports.supplierDues.listTitle')}</h2>
              <SearchInput label={t('suppliers.search')} value={query} onChange={setQuery} className="sm:w-72" />
            </div>
            {suppliers.length === 0 ? (
              <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-body-sm text-muted">
                {t('reports.products.noMatch')}
              </p>
            ) : (
              <DataTable
                label={t('reports.supplierDues.listTitle')}
                columns={columns}
                rows={suppliers}
                rowKey={(r) => r.supplierId}
                rowHref={(r) => `/suppliers/${r.supplierId}`}
                defaultSort={{ key: 'balance', dir: 'desc' }}
              />
            )}
            <p className="text-caption text-muted">{t('reports.supplierDues.openHint')}</p>
          </section>
        </>
      )}
    </ReportFrame>
  );
}
