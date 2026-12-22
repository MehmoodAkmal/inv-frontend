import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Badge, Button, Card, DateInput, EmptyState, FormError, NativeSelect, PageHeader, RowActions, Skeleton } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { getCustomers } from '../../services/customerService';
import { downloadReportCsv } from '../reports/reportExport';
import { errorMessage } from '../reports/reportUtils';
import { Amount } from '../accounts/LedgerFrame';
import { formatDay } from '../accounts/ledgerRules';
import ReverseWriteOffDialog from './ReverseWriteOffDialog';
import { fetchAllWriteOffs, writeOffsQuery } from './writeOffQueries';
import { EXPORT_CAP, isReversed, writeOffsCsvFilename, writeOffsCsvSpec } from './writeOffRules';
import { formatDateTime } from '../../utils/dates';

const PAGE_SIZE = 25;

function WriteOffCard({ writeOff, onReverse }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const reversed = isReversed(writeOff);
  return (
    <li className="flex items-start gap-3 px-4 py-3" data-testid={`writeoff-row-${writeOff._id}`} data-status={writeOff.status}>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <Link
            to={`/customers/${writeOff.customerId}/ledger`}
            className={reversed ? 'text-body-sm font-semibold text-muted line-through hover:underline' : 'text-body-sm font-semibold text-fg hover:underline'}
          >
            {writeOff.customerName}
          </Link>
          {reversed && <Badge variant="neutral">{t('customers.writeOffs.status.reversed')}</Badge>}
        </p>
        <p className="text-caption text-muted">
          {formatDay(writeOff.createdAt, i18n.language)}
          {writeOff.createdBy?.name && ` · ${t('customers.writeOffs.row.by', { name: writeOff.createdBy.name })}`}
        </p>
        {writeOff.reason && (
          <p className="text-caption text-fg" data-testid={`writeoff-reason-${writeOff._id}`}>
            {t('customers.writeOffs.row.reason', { reason: writeOff.reason })}
          </p>
        )}
        {reversed && (
          <p className="text-caption text-muted" data-testid={`writeoff-reversed-${writeOff._id}`}>
            {t('customers.writeOffs.row.reversedReason', { reason: writeOff.reversalReason ?? '' })}
          </p>
        )}
      </div>
      <p className={reversed ? 'money shrink-0 text-body-sm font-semibold text-muted line-through' : 'money shrink-0 text-body-sm font-semibold text-fg'}>
        <Amount>{fmtCurr(writeOff.amount, 2)}</Amount>
      </p>
      <RowActions
        name={writeOff.customerName}
        actions={[
          { id: 'ledger', label: t('rowActions.writeoff.ledger'), icon: 'ledger', href: `/customers/${writeOff.customerId}/ledger` },
          { id: 'reverse', label: t('rowActions.writeoff.reverse'), icon: 'reactivate', danger: true, onSelect: () => onReverse(writeOff), hidden: isReversed(writeOff) },
        ]}
      />
    </li>
  );
}

/**
 * Owner only: every customer balance that was written off (bad debt), newest
 * first, with filters. A mistake is fixed with "Reverse write-off" (the old row
 * stays, marked Reversed).
 */
export default function WriteOffsPage() {
  const { t, i18n } = useTranslation();
  const { symbol, code } = useCurrency();
  const [params] = useSearchParams();
  const [filters, setFilters] = useState({ from: '', to: '', status: '', customerId: params.get('customerId') ?? '' });
  const [page, setPage] = useState(1);
  const [reversing, setReversing] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportNote, setExportNote] = useState('');

  const customersQ = useQuery({
    queryKey: ['customers', 'filter'],
    queryFn: () => getCustomers({ includeInactive: true }).then((res) => (Array.isArray(res?.data?.data) ? res.data.data : [])),
    staleTime: 60_000,
  });
  const customers = customersQ.data ?? [];

  // An upside-down range is explained and not sent
  const badRange = Boolean(filters.from && filters.to && filters.from > filters.to);
  const q = useQuery({ ...writeOffsQuery({ ...filters, page, limit: PAGE_SIZE }), enabled: !badRange });
  const items = badRange ? [] : (q.data?.items ?? []);
  const pages = q.data?.pages ?? 1;

  // CSV of the CURRENT filters (not the page): fetched only on click, newest EXPORT_CAP rows.
  const downloadCsv = async () => {
    setExporting(true);
    setExportError('');
    setExportNote('');
    try {
      const { items: all, total, capped } = await fetchAllWriteOffs(filters, EXPORT_CAP);
      const lang = i18n.language;
      const periodLabel =
        filters.from || filters.to
          ? `${filters.from ? formatDay(filters.from, lang) : t('customers.writeOffs.export.start')} - ${filters.to ? formatDay(filters.to, lang) : t('customers.writeOffs.export.today')}`
          : t('customers.writeOffs.export.allDates');
      downloadReportCsv(writeOffsCsvFilename(filters), writeOffsCsvSpec(all, { t, lang }), {
        title: t('customers.writeOffs.title'),
        periodLabel,
        branchLabel: t('customers.writeOffs.export.allBranches'),
        generatedAt: formatDateTime(new Date(), lang),
        currency: `${code} (${symbol})`,
        labels: {
          period: t('reports.export.period'),
          branch: t('reports.export.branch'),
          generated: t('reports.export.generated'),
          currency: t('reports.export.currency'),
        },
      });
      if (capped) setExportNote(t('customers.writeOffs.export.capped', { count: EXPORT_CAP.toLocaleString('en-US'), total: total.toLocaleString('en-US') }));
    } catch (err) {
      setExportError(errorMessage(err, t('customers.writeOffs.export.failed')));
    } finally {
      setExporting(false);
    }
  };

  const setFilter = (key) => (value) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };
  const filtered = Object.values(filters).some(Boolean);

  const statusOptions = [
    { value: '', label: t('customers.writeOffs.filters.allStatus') },
    { value: 'active', label: t('customers.writeOffs.status.active') },
    { value: 'reversed', label: t('customers.writeOffs.status.reversed') },
  ];
  const customerOptions = [
    { value: '', label: t('customers.writeOffs.filters.allCustomers') },
    ...customers.map((c) => ({ value: String(c._id), label: c.name })),
  ];

  return (
    <div className="mx-auto max-w-[960px] space-y-5">
      <PageHeader
        title={t('customers.writeOffs.title')}
        description={t('customers.writeOffs.description')}
        actions={
          <Button variant="secondary" onClick={downloadCsv} loading={exporting} disabled={q.isLoading || q.isError || items.length === 0}>
            {t('customers.writeOffs.export.csv')}
          </Button>
        }
      />
      <p className="rounded-md bg-info/10 p-3 text-body-sm text-info" data-testid="writeoffs-hint">
        {t('customers.writeOffs.hint')}
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <DateInput label={t('customers.writeOffs.filters.from')} value={filters.from} onChange={setFilter('from')} />
        <DateInput
          label={t('customers.writeOffs.filters.to')}
          value={filters.to}
          onChange={setFilter('to')}
          error={badRange ? t('customers.writeOffs.filters.badRange') : undefined}
        />
        <NativeSelect label={t('customers.writeOffs.filters.status')} value={filters.status} onChange={setFilter('status')} options={statusOptions} />
        <NativeSelect label={t('customers.writeOffs.filters.customer')} value={filters.customerId} onChange={setFilter('customerId')} options={customerOptions} />
      </div>

      {exportError && <FormError message={exportError} onRetry={downloadCsv} />}
      {exportNote && (
        <p className="rounded-md bg-info/10 p-3 text-body-sm text-info" data-testid="writeoffs-export-capped">
          {exportNote}
        </p>
      )}

      {badRange ? null : q.isError ? (
        <FormError message={errorMessage(q.error, t('customers.writeOffs.loadFailed'))} onRetry={() => q.refetch()} />
      ) : q.isLoading ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title={filtered ? t('customers.writeOffs.emptyFiltered.title') : t('customers.writeOffs.empty.title')}
          message={filtered ? t('customers.writeOffs.emptyFiltered.detail') : t('customers.writeOffs.empty.detail')}
        />
      ) : (
        <Card>
          <ul className="divide-y divide-border" data-testid="writeoffs-list">
            {items.map((w) => (
              <WriteOffCard key={w._id} writeOff={w} onReverse={setReversing} />
            ))}
          </ul>
        </Card>
      )}

      {pages > 1 && !badRange && (
        <div className="flex items-center justify-between gap-3">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            {t('customers.writeOffs.prev')}
          </Button>
          <span className="text-body-sm text-muted" data-testid="writeoffs-page">
            {t('customers.writeOffs.pageOf', { page, pages })}
          </span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            {t('customers.writeOffs.next')}
          </Button>
        </div>
      )}

      <p className="text-caption text-muted">
        <Link to="/customers" className="text-primary hover:underline">
          {t('customers.writeOffs.toCustomers')}
        </Link>
      </p>

      <ReverseWriteOffDialog
        writeOff={reversing}
        onOpenChange={(o) => !o && setReversing(null)}
        onDone={(_w, { already }) => {
          setReversing(null);
          toast.success(t(already ? 'customers.writeOffs.toast.alreadyReversed' : 'customers.writeOffs.toast.reversed'));
          q.refetch();
        }}
      />
    </div>
  );
}
