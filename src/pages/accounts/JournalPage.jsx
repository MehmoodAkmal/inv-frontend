import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Badge, Button, Card, DateInput, EmptyState, FormError, NativeSelect, PageHeader, RowActions, Skeleton } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { downloadReportCsv } from '../reports/reportExport';
import { errorMessage } from '../reports/reportUtils';
import EntryDialog from './EntryDialog';
import JournalDialog from './JournalDialog';
import { Amount } from './LedgerFrame';
import ReverseJournalDialog from './ReverseJournalDialog';
import { fetchAllJournals, useJournalAccounts, useJournals, useLedgerStatus } from './ledgerQueries';
import { EXPORT_CAP, isReversed, journalCsvFilename, journalCsvSpec, accountOptions, sideNames, warningKeys } from './journalRules';
import { formatDay } from './ledgerRules';
import { formatDateTime } from '../../utils/dates';

const PAGE_SIZE = 25;
const SHOWN_NAMES = 3;

function names(list, t) {
  if (list.length <= SHOWN_NAMES) return list.join(', ');
  return `${list.slice(0, SHOWN_NAMES).join(', ')} ${t('ledger.journal.row.more', { count: list.length - SHOWN_NAMES })}`;
}

function JournalRow({ journal, onViewEntry, onReverse, onReverseCopy }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const reversed = isReversed(journal);
  const debits = names(sideNames(journal, 'debit', t, i18n.language), t);
  const credits = names(sideNames(journal, 'credit', t, i18n.language), t);
  return (
    <li className="flex items-start gap-3 px-4 py-3" data-testid={`journal-row-${journal._id}`} data-status={journal.status}>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className={reversed ? 'text-body-sm font-semibold text-muted line-through' : 'text-body-sm font-semibold text-fg'}>
            {journal.reason}
          </span>
          {reversed && <Badge variant="neutral">{t('ledger.journal.status.reversed')}</Badge>}
        </p>
        <p className="text-caption text-muted">
          {formatDay(journal.day, i18n.language)}
          {journal.reference && (
            <>
              {' · '}
              {t('ledger.journal.row.reference', { reference: journal.reference })}
            </>
          )}
        </p>
        <p className="text-caption text-fg">
          {t('ledger.debit')}: {debits}
        </p>
        <p className="text-caption text-fg">
          {t('ledger.credit')}: {credits}
        </p>
        {journal.createdBy?.name && <p className="text-caption text-muted">{t('ledger.journal.row.by', { name: journal.createdBy.name })}</p>}
        {reversed && (
          <p className="text-caption text-muted" data-testid={`journal-reason-${journal._id}`}>
            {t('ledger.journal.row.reversedReason', { reason: journal.reversalReason ?? '' })}
          </p>
        )}
      </div>
      <p className={reversed ? 'money shrink-0 text-body-sm font-semibold text-muted line-through' : 'money shrink-0 text-body-sm font-semibold text-fg'}>
        <Amount>{fmtCurr(journal.totalAmount, 2)}</Amount>
      </p>
      <RowActions
        name={journal.reason}
        actions={[
          { id: 'entry', label: t('ledger.journal.actions.viewEntry'), icon: 'view', onSelect: () => onViewEntry(journal.entryId), hidden: !journal.entryId },
          { id: 'reverse', label: t('ledger.journal.actions.reverse'), icon: 'reactivate', danger: true, onSelect: () => onReverse(journal), hidden: reversed },
          { id: 'copy', label: t('ledger.journal.actions.reverseCopy'), icon: 'edit', danger: true, onSelect: () => onReverseCopy(journal), hidden: reversed },
        ]}
      />
    </li>
  );
}

/**
 * Manual entries: corrections and adjustments that have no bill behind them.
 * Owner only. Newest first, with filters. A mistake is fixed with "Reverse entry"
 * (the old row stays, marked Reversed).
 */
export default function JournalPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { symbol, code } = useCurrency();
  const status = useLedgerStatus();
  const accountsQ = useJournalAccounts();
  const accounts = Array.isArray(accountsQ.data) ? accountsQ.data : [];

  const [filters, setFilters] = useState({ from: '', to: '', status: '', accountId: '' });
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState({ open: false, prefill: null });
  const [reversing, setReversing] = useState(null); // { journal, copy }
  const [openEntry, setOpenEntry] = useState(null);
  const [warnings, setWarnings] = useState([]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportNote, setExportNote] = useState('');

  const started = status.data?.started !== false;
  const pending = status.data?.openingPending === true;
  const ready = Boolean(status.data) && started;
  const q = useJournals({ ...filters, page, limit: PAGE_SIZE });
  const items = q.data?.items ?? [];
  const pages = q.data?.pages ?? 1;

  // CSV of the CURRENT filters (not the page): fetched only on click, newest EXPORT_CAP rows.
  const downloadCsv = async () => {
    setExporting(true);
    setExportError('');
    setExportNote('');
    try {
      const { items: all, total, capped } = await fetchAllJournals(filters, EXPORT_CAP);
      const periodLabel =
        filters.from || filters.to
          ? `${filters.from ? formatDay(filters.from, lang) : t('ledger.journal.export.start')} - ${filters.to ? formatDay(filters.to, lang) : t('ledger.journal.export.today')}`
          : t('ledger.journal.export.allDates');
      downloadReportCsv(journalCsvFilename(filters), journalCsvSpec(all, { t, lang }), {
        title: t('ledger.journal.title'),
        periodLabel,
        branchLabel: t('ledger.journal.export.allBranches'),
        generatedAt: formatDateTime(new Date(), lang),
        currency: `${code} (${symbol})`,
        labels: {
          period: t('reports.export.period'),
          branch: t('reports.export.branch'),
          generated: t('reports.export.generated'),
          currency: t('reports.export.currency'),
        },
      });
      if (capped) setExportNote(t('ledger.journal.export.capped', { count: EXPORT_CAP.toLocaleString('en-US'), total: total.toLocaleString('en-US') }));
    } catch (err) {
      setExportError(errorMessage(err, t('ledger.journal.export.failed')));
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
    { value: '', label: t('ledger.journal.filters.allStatus') },
    { value: 'active', label: t('ledger.journal.status.active') },
    { value: 'reversed', label: t('ledger.journal.status.reversed') },
  ];
  const accountFilterOptions = [
    { value: '', label: t('ledger.journal.filters.allAccounts') },
    ...accountOptions(accounts, t, lang),
  ];

  return (
    <div className="mx-auto max-w-[960px] space-y-5">
      <PageHeader
        title={t('ledger.journal.title')}
        description={t('ledger.journal.description')}
        actions={
          <>
            <Button variant="secondary" onClick={downloadCsv} loading={exporting} disabled={!ready || q.isLoading || q.isError || items.length === 0}>
              {t('ledger.export.csv')}
            </Button>
            <Button onClick={() => setDialog({ open: true, prefill: null })} disabled={!ready || pending}>
              {t('ledger.journal.add')}
            </Button>
          </>
        }
      />
      <p className="rounded-md bg-info/10 p-3 text-body-sm text-info" data-testid="journal-hint">
        {t('ledger.journal.hint')}
      </p>

      {warnings.length > 0 && (
        <div className="space-y-2 rounded-md bg-info/10 p-3 text-body-sm text-info" role="status" data-testid="journal-warnings">
          <p className="font-semibold">{t('ledger.journal.warnings.title')}</p>
          <ul className="list-disc space-y-1 ps-5">
            {warnings.map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ul>
          <Button variant="ghost" size="sm" onClick={() => setWarnings([])}>
            {t('ledger.journal.warnings.dismiss')}
          </Button>
        </div>
      )}

      {status.isLoading ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : status.isError ? (
        <FormError message={errorMessage(status.error, t('ledger.errors.load'))} onRetry={() => status.refetch()} />
      ) : !started ? (
        <EmptyState
          title={t('ledger.journal.notStarted.title')}
          message={t('ledger.journal.notStarted.detail')}
          action={
            <Button asChild>
              <Link to="/accounts/start">{t('ledger.journal.notStarted.action')}</Link>
            </Button>
          }
        />
      ) : (
        <>
          {pending && (
            <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning" data-testid="journal-pending">
              {t('ledger.journal.openingPending')}
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <DateInput label={t('ledger.journal.filters.from')} value={filters.from} onChange={setFilter('from')} />
            <DateInput label={t('ledger.journal.filters.to')} value={filters.to} onChange={setFilter('to')} />
            <NativeSelect label={t('ledger.journal.filters.status')} value={filters.status} onChange={setFilter('status')} options={statusOptions} />
            <NativeSelect label={t('ledger.journal.filters.account')} value={filters.accountId} onChange={setFilter('accountId')} options={accountFilterOptions} />
          </div>

          {exportError && <FormError message={exportError} onRetry={downloadCsv} />}
          {exportNote && (
            <p className="rounded-md bg-info/10 p-3 text-body-sm text-info" data-testid="journal-export-capped">
              {exportNote}
            </p>
          )}

          {q.isError ? (
            <FormError message={errorMessage(q.error, t('ledger.journal.loadFailed'))} onRetry={() => q.refetch()} />
          ) : q.isLoading ? (
            <div className="space-y-2" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              title={filtered ? t('ledger.journal.emptyFiltered.title') : t('ledger.journal.empty.title')}
              message={filtered ? t('ledger.journal.emptyFiltered.detail') : t('ledger.journal.empty.detail')}
            />
          ) : (
            <Card>
              <ul className="divide-y divide-border" data-testid="journal-list">
                {items.map((j) => (
                  <JournalRow
                    key={j._id}
                    journal={j}
                    onViewEntry={setOpenEntry}
                    onReverse={(journal) => setReversing({ journal, copy: false })}
                    onReverseCopy={(journal) => setReversing({ journal, copy: true })}
                  />
                ))}
              </ul>
            </Card>
          )}

          {pages > 1 && (
            <div className="flex items-center justify-between gap-3">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                {t('ledger.journal.prev')}
              </Button>
              <span className="text-body-sm text-muted" data-testid="journal-page">
                {t('ledger.journal.pageOf', { page, pages })}
              </span>
              <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                {t('ledger.journal.next')}
              </Button>
            </div>
          )}
        </>
      )}

      <JournalDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        accounts={accounts}
        startDate={status.data?.startDate ?? ''}
        prefill={dialog.prefill}
        onSaved={(journal) => {
          setDialog({ open: false, prefill: null });
          setPage(1);
          setWarnings(warningKeys(journal));
          toast.success(t('ledger.journal.toast.saved'));
        }}
      />
      <ReverseJournalDialog
        journal={reversing?.journal ?? null}
        copy={Boolean(reversing?.copy)}
        onOpenChange={(o) => !o && setReversing(null)}
        onDone={(journal, { already }) => {
          const copy = Boolean(reversing?.copy);
          setReversing(null);
          toast.success(t(already ? 'ledger.journal.toast.alreadyReversed' : 'ledger.journal.toast.reversed'));
          q.refetch();
          // Reverse and copy: open the form again with the same lines, ready to fix
          if (copy) {
            setDialog({
              open: true,
              prefill: { lines: journal.lines, reason: journal.reason, reference: journal.reference ?? '' },
            });
          }
        }}
      />
      <EntryDialog entryId={openEntry} onClose={() => setOpenEntry(null)} />
    </div>
  );
}
