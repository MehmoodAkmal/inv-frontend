import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Badge, Button, Card, DateInput, EmptyState, FormError, NativeSelect, PageHeader, RowActions, Skeleton } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { downloadReportCsv } from '../reports/reportExport';
import { errorMessage } from '../reports/reportUtils';
import EntryDialog from './EntryDialog';
import { Amount } from './LedgerFrame';
import MoveDialog from './MoveDialog';
import ReverseMoveDialog from './ReverseMoveDialog';
import { fetchAllMoves, useLedgerStatus, useMoves } from './ledgerQueries';
import { formatDay } from './ledgerRules';
import { allAccountsQuery } from './moneyAccountQueries';
import { EXPORT_CAP, KINDS, accountLabel, isReversed, moveTitleKey, movesCsvFilename, movesCsvSpec, sideLabel } from './moveRules';
import { formatDateTime } from '../../utils/dates';

const PAGE_SIZE = 25;

function MoveRow({ move, onViewEntry, onReverse }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const reversed = isReversed(move);
  const from = sideLabel(move.from, t);
  const to = sideLabel(move.to, t);
  return (
    <li
      className="flex items-start gap-3 px-4 py-3"
      data-testid={`move-row-${move._id}`}
      data-status={move.status}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className={reversed ? 'text-body-sm font-semibold text-muted line-through' : 'text-body-sm font-semibold text-fg'}>
            {t(moveTitleKey(move))}
          </span>
          {reversed && <Badge variant="neutral">{t('ledger.moves.status.reversed')}</Badge>}
        </p>
        <p className="text-caption text-muted">
          {formatDay(move.day, i18n.language)}
          {from && (
            <>
              {' · '}
              {t('ledger.moves.row.from')}: {from}
            </>
          )}
          {to && (
            <>
              {' · '}
              {t('ledger.moves.row.to')}: {to}
            </>
          )}
        </p>
        {move.note && <p className="text-caption text-fg">{move.note}</p>}
        {move.createdBy?.name && (
          <p className="text-caption text-muted">{t('ledger.moves.row.by', { name: move.createdBy.name })}</p>
        )}
        {reversed && (
          <p className="text-caption text-muted" data-testid={`move-reason-${move._id}`}>
            {t('ledger.moves.row.reversedReason', { reason: move.reversalReason ?? '' })}
          </p>
        )}
      </div>
      <p className={reversed ? 'money shrink-0 text-body-sm font-semibold text-muted line-through' : 'money shrink-0 text-body-sm font-semibold text-fg'}>
        <Amount>{fmtCurr(move.amount, 2)}</Amount>
      </p>
      <RowActions
        name={t(moveTitleKey(move))}
        actions={[
          { id: 'entry', label: t('ledger.moves.actions.viewEntry'), icon: 'view', onSelect: () => onViewEntry(move.entryId), hidden: !move.entryId },
          { id: 'reverse', label: t('ledger.moves.actions.reverse'), icon: 'reactivate', danger: true, onSelect: () => onReverse(move), hidden: reversed },
        ]}
      />
    </li>
  );
}

/**
 * Owner money moves: capital put in, drawings, deposits, withdrawals and
 * transfers between money accounts. Newest first, with filters. A mistake is
 * fixed with "Reverse move" (the old row stays, marked Reversed).
 */
export default function MoneyMovesPage() {
  const { t, i18n } = useTranslation();
  const { symbol, code } = useCurrency();
  const status = useLedgerStatus();
  const accountsQ = useQuery(allAccountsQuery());
  const accounts = Array.isArray(accountsQ.data) ? accountsQ.data : [];

  const [filters, setFilters] = useState({ from: '', to: '', kind: '', status: '', accountId: '' });
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [reversing, setReversing] = useState(null);
  const [openEntry, setOpenEntry] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportNote, setExportNote] = useState('');

  const started = status.data?.started !== false;
  const pending = status.data?.openingPending === true;
  const ready = Boolean(status.data) && started;
  const q = useMoves({ ...filters, page, limit: PAGE_SIZE });
  const items = q.data?.items ?? [];
  const pages = q.data?.pages ?? 1;

  // CSV of the CURRENT filters (not the page): fetched only on click, newest EXPORT_CAP rows.
  const downloadCsv = async () => {
    setExporting(true);
    setExportError('');
    setExportNote('');
    try {
      const { items: all, total, capped } = await fetchAllMoves(filters, EXPORT_CAP);
      const lang = i18n.language;
      const periodLabel =
        filters.from || filters.to
          ? `${filters.from ? formatDay(filters.from, lang) : t('ledger.moves.export.start')} - ${filters.to ? formatDay(filters.to, lang) : t('ledger.moves.export.today')}`
          : t('ledger.moves.export.allDates');
      downloadReportCsv(movesCsvFilename(filters), movesCsvSpec(all, { t, lang }), {
        title: t('ledger.moves.title'),
        periodLabel,
        branchLabel: t('ledger.moves.export.allBranches'),
        generatedAt: formatDateTime(new Date(), lang),
        currency: `${code} (${symbol})`,
        labels: {
          period: t('reports.export.period'),
          branch: t('reports.export.branch'),
          generated: t('reports.export.generated'),
          currency: t('reports.export.currency'),
        },
      });
      if (capped) setExportNote(t('ledger.moves.export.capped', { count: EXPORT_CAP.toLocaleString('en-US'), total: total.toLocaleString('en-US') }));
    } catch (err) {
      setExportError(errorMessage(err, t('ledger.moves.export.failed')));
    } finally {
      setExporting(false);
    }
  };
  const setFilter = (key) => (value) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };
  const filtered = Object.values(filters).some(Boolean);

  const kindOptions = [{ value: '', label: t('ledger.moves.filters.allKinds') }, ...KINDS.map((k) => ({ value: k, label: t(`ledger.moves.filterKinds.${k}`) }))];
  const statusOptions = [
    { value: '', label: t('ledger.moves.filters.allStatus') },
    { value: 'active', label: t('ledger.moves.status.active') },
    { value: 'reversed', label: t('ledger.moves.status.reversed') },
  ];
  const accountOptions = [
    { value: '', label: t('ledger.moves.filters.allAccounts') },
    ...accounts.map((a) => ({ value: String(a._id), label: accountLabel(a, t) })),
  ];

  return (
    <div className="mx-auto max-w-[960px] space-y-5">
      <PageHeader
        title={t('ledger.moves.title')}
        description={t('ledger.moves.description')}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={downloadCsv}
              loading={exporting}
              disabled={!ready || q.isLoading || q.isError || items.length === 0}
            >
              {t('ledger.export.csv')}
            </Button>
            <Button onClick={() => setAdding(true)} disabled={!ready || pending}>
              {t('ledger.moves.add')}
            </Button>
          </>
        }
      />
      <p className="rounded-md bg-info/10 p-3 text-body-sm text-info" data-testid="moves-hint">
        {t('ledger.moves.hint')}
      </p>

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
          title={t('ledger.moves.notStarted.title')}
          message={t('ledger.moves.notStarted.detail')}
          action={
            <Button asChild>
              <Link to="/accounts/start">{t('ledger.moves.notStarted.action')}</Link>
            </Button>
          }
        />
      ) : (
        <>
          {pending && (
            <p className="rounded-md bg-warning/10 p-3 text-body-sm text-warning" data-testid="moves-pending">
              {t('ledger.moves.openingPending')}
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <DateInput label={t('ledger.moves.filters.from')} value={filters.from} onChange={setFilter('from')} />
            <DateInput label={t('ledger.moves.filters.to')} value={filters.to} onChange={setFilter('to')} />
            <NativeSelect label={t('ledger.moves.filters.kind')} value={filters.kind} onChange={setFilter('kind')} options={kindOptions} />
            <NativeSelect label={t('ledger.moves.filters.status')} value={filters.status} onChange={setFilter('status')} options={statusOptions} />
            <NativeSelect label={t('ledger.moves.filters.account')} value={filters.accountId} onChange={setFilter('accountId')} options={accountOptions} />
          </div>

          {exportError && <FormError message={exportError} onRetry={downloadCsv} />}
          {exportNote && (
            <p className="rounded-md bg-info/10 p-3 text-body-sm text-info" data-testid="moves-export-capped">
              {exportNote}
            </p>
          )}

          {q.isError ? (
            <FormError message={errorMessage(q.error, t('ledger.moves.loadFailed'))} onRetry={() => q.refetch()} />
          ) : q.isLoading ? (
            <div className="space-y-2" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              title={filtered ? t('ledger.moves.emptyFiltered.title') : t('ledger.moves.empty.title')}
              message={filtered ? t('ledger.moves.emptyFiltered.detail') : t('ledger.moves.empty.detail')}
            />
          ) : (
            <Card>
              <ul className="divide-y divide-border" data-testid="moves-list">
                {items.map((m) => (
                  <MoveRow key={m._id} move={m} onViewEntry={setOpenEntry} onReverse={setReversing} />
                ))}
              </ul>
            </Card>
          )}

          {pages > 1 && (
            <div className="flex items-center justify-between gap-3">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                {t('ledger.moves.prev')}
              </Button>
              <span className="text-body-sm text-muted" data-testid="moves-page">
                {t('ledger.moves.pageOf', { page, pages })}
              </span>
              <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                {t('ledger.moves.next')}
              </Button>
            </div>
          )}
        </>
      )}

      <p className="text-caption text-muted">
        <Link to="/accounts/money" className="text-primary hover:underline">
          {t('ledger.moves.toMoneyAccounts')}
        </Link>
      </p>

      <MoveDialog
        open={adding}
        onOpenChange={setAdding}
        accounts={accounts}
        startDate={status.data?.startDate ?? ''}
        onSaved={() => {
          setAdding(false);
          setPage(1);
          toast.success(t('ledger.moves.toast.saved'));
        }}
      />
      <ReverseMoveDialog
        move={reversing}
        onOpenChange={(o) => !o && setReversing(null)}
        onDone={(_move, { already }) => {
          setReversing(null);
          toast.success(t(already ? 'ledger.moves.toast.alreadyReversed' : 'ledger.moves.toast.reversed'));
          q.refetch();
        }}
      />
      <EntryDialog entryId={openEntry} onClose={() => setOpenEntry(null)} />
    </div>
  );
}
