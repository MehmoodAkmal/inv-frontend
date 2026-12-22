import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Button, DateInput, NativeSelect, Skeleton, cn, focusRing } from '../../design-system';
import { useBranchSelection } from '../../navigation/branchSelection';
import { printLedger } from '../../utils/printLedger';
import { useBusinessName } from '../../utils/useBusinessName';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../utils/currency';
import EntryDialog from './EntryDialog';
import LedgerFrame, { Amount, LedgerNotStarted } from './LedgerFrame';
import toast from 'react-hot-toast';
import JournalDialog from './JournalDialog';
import { useAccountLines, useJournalAccounts, useLedgerAccounts, useLedgerStatus } from './ledgerQueries';
import { accountLedgerSpec, accountName, branchName, branchOptions, formatDay, groupByType, shownCode, sourceLink } from './ledgerRules';

/** The picker: every account, grouped by type. */
function AccountPicker() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { branches } = useBranchSelection();
  const status = useLedgerStatus();
  const list = useLedgerAccounts();
  const groups = groupByType(list.data);
  const error = status.error || list.error;

  return (
    <LedgerFrame
      title={t('ledger.gl.title')}
      question={t('ledger.gl.pickQuestion')}
      error={error}
      onRetry={() => {
        status.refetch();
        list.refetch();
      }}
    >
      {status.isLoading || list.isLoading ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : status.data && status.data.started === false ? (
        <LedgerNotStarted />
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.type} aria-labelledby={`gl-type-${g.type}`}>
              <h2 id={`gl-type-${g.type}`} className="mb-2 text-body font-semibold text-fg">
                {t(`ledger.accountTypes.${g.type}`)}
              </h2>
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface-raised">
                {g.accounts.map((a) => (
                  <li key={a.id}>
                    <Link
                      to={`/accounts/ledger/${a.id}`}
                      className={cn('flex min-h-touch items-center gap-3 px-4 py-2 hover:bg-fg/5', focusRing)}
                    >
                      {shownCode(a) && <Amount className="text-muted">{shownCode(a)}</Amount>}
                      <span className="min-w-0 flex-1 truncate text-body-sm font-medium text-fg">{accountName(a, t, lang)}</span>
                      {a.branchName && <span className="text-caption text-muted">{a.branchName || branchName(a.branchId, branches, t)}</span>}
                      {a.isActive === false && <Badge variant="neutral">{t('ledger.gl.off')}</Badge>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </LedgerFrame>
  );
}

const dayParam = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : '');
const branchParam = (v) => (v === 'head' || /^[a-f0-9]{24}$/i.test(v ?? '') ? v : 'all');

/** One account: opening balance, the lines (50 at a time), closing balance. */
function AccountView({ accountId }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const business = useBusinessName({ organizationId: user?.organizationId });
  const lang = i18n.language;
  const { fmtCurr } = useCurrency();
  const { branches } = useBranchSelection();
  // Drill-down links from the Balance sheet arrive with ?branch=&from=&to= (initial values only).
  const [params] = useSearchParams();
  const [from, setFrom] = useState(() => dayParam(params.get('from')));
  const [to, setTo] = useState(() => dayParam(params.get('to')));
  const [branch, setBranch] = useState(() => branchParam(params.get('branch')));
  const [openEntry, setOpenEntry] = useState(null);
  const [adding, setAdding] = useState(false);
  const q = useAccountLines({ accountId, from, to, branch });
  // "Add manual entry" only for an account the server allows (a drawer, customer dues, stock... are not)
  const status = useLedgerStatus();
  const postable = useJournalAccounts();
  const journalAccounts = Array.isArray(postable.data) ? postable.data : [];
  const canAddEntry = journalAccounts.some((a) => String(a.accountId) === String(accountId)) && status.data?.openingPending !== true;

  const pages = q.data?.pages ?? [];
  const first = pages[0];
  const last = pages[pages.length - 1];
  const started = first ? first.started !== false : true;
  const view = first && started
    ? { account: first.account, opening: first.opening, closing: last.closing, rows: pages.flatMap((p) => p.rows ?? []), from: first.from, to: first.to }
    : null;
  const options = branchOptions(branches, t);
  const branchLabel = options.find((o) => o.value === branch)?.label ?? '';
  const money = (v) => (v ? fmtCurr(v, 2) : '–');
  const name = view ? accountName(view.account, t, lang) : '';
  const srcLabel = (type) => t(`ledger.source.${type}`, { defaultValue: type });
  const range = view ? t('ledger.gl.range', { from: formatDay(view.from, lang), to: formatDay(view.to, lang) }) : '';
  const hasMore = Boolean(q.hasNextPage);

  const print = () => {
    const spec = accountLedgerSpec(view, { t, lang }).sections[0];
    const num = (v) => (v === '' ? '' : fmtCurr(v, 2));
    printLedger({
      lang,
      business,
      footer: t('print.developedBy'),
      title: `${t('ledger.gl.title')}: ${[shownCode(view.account), name].filter(Boolean).join(' ')}`,
      lines: [range, `${t('reports.export.branch')}: ${branchLabel}`, hasMore ? t('ledger.gl.printPartial') : ''],
      columns: spec.columns.map((c, i) => ({ label: c.label, end: i >= 3 })),
      rows: spec.rows.slice(0, -1).map((r) => [r[0], r[1], r[2], num(r[3]), num(r[4]), num(r[5])]),
      footRows: [[t('ledger.closing'), '', '', '', '', fmtCurr(view.closing, 2)]],
    });
  };

  const csv = () => ({
    filename: `ledger_${shownCode(view.account) || "account"}_${view.from}_${view.to}.csv`,
    spec: accountLedgerSpec(view, { t, lang }),
    periodLabel: range,
    branchLabel,
  });

  const ready = Boolean(view);
  return (
    <LedgerFrame
      title={ready ? [shownCode(view.account), name].filter(Boolean).join(' · ') : t('ledger.gl.title')}
      question={t('ledger.gl.question')}
      back={{ to: '/accounts/ledger', label: t('ledger.gl.allAccounts') }}
      error={q.error}
      onRetry={() => q.refetch()}
      actions={
        canAddEntry ? (
          <Button onClick={() => setAdding(true)}>{t('ledger.journal.addForAccount')}</Button>
        ) : null
      }
      canExport={ready}
      csv={ready ? csv : undefined}
      onPrint={ready ? print : undefined}
      filters={
        <>
          <DateInput label={t('ledger.gl.from')} value={from || first?.from || ''} onChange={setFrom} />
          <DateInput label={t('ledger.gl.to')} value={to || first?.to || ''} onChange={setTo} />
          <NativeSelect label={t('ledger.branch.label')} value={branch} onChange={setBranch} options={options} />
        </>
      }
    >
      {q.isLoading ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : first && !started ? (
        <LedgerNotStarted />
      ) : view ? (
        <section className="space-y-3" aria-label={t('ledger.gl.title')}>
          <div className="overflow-x-auto rounded-lg border border-border bg-surface-raised">
            <table className="w-full text-body-sm">
              <caption className="sr-only">{name}</caption>
              <thead className="border-b border-border bg-surface text-caption font-semibold text-muted">
                <tr>
                  <th scope="col" className="whitespace-nowrap px-4 py-2 text-start">{t('ledger.date')}</th>
                  <th scope="col" className="px-4 py-2 text-start">{t('ledger.memo')}</th>
                  <th scope="col" className="px-4 py-2 text-end">{t('ledger.debit')}</th>
                  <th scope="col" className="px-4 py-2 text-end">{t('ledger.credit')}</th>
                  <th scope="col" className="px-4 py-2 text-end">{t('ledger.balance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr className="bg-surface font-semibold text-fg" data-testid="gl-opening">
                  <td className="px-4 py-2" colSpan={4}>{t('ledger.opening')}</td>
                  <td className="px-4 py-2 text-end"><Amount>{fmtCurr(view.opening, 2)}</Amount></td>
                </tr>
                {view.rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-muted">{t('ledger.gl.noRows')}</td>
                  </tr>
                )}
                {view.rows.map((r) => {
                  const href = sourceLink(r.sourceType);
                  return (
                    <tr key={r.entryId} data-testid={`gl-row-${r.entryId}`}>
                      <td className="whitespace-nowrap px-4 py-1 text-muted">{formatDay(r.date, lang)}</td>
                      <td className="px-4 py-1">
                        <button
                          type="button"
                          onClick={() => setOpenEntry(r.entryId)}
                          className={cn('block min-h-touch rounded text-start font-medium text-fg hover:text-primary', focusRing)}
                        >
                          {r.memo || srcLabel(r.sourceType)}
                        </button>
                        <span className="block text-caption text-muted">
                          {href ? (
                            <Link to={href} className={cn('rounded text-primary hover:underline', focusRing)}>
                              {srcLabel(r.sourceType)}
                            </Link>
                          ) : (
                            srcLabel(r.sourceType)
                          )}
                          {r.branchId !== undefined && branches?.length > 1 && (
                            <> · {branchName(r.branchId, branches, t)}</>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-1 text-end"><Amount>{money(r.debit)}</Amount></td>
                      <td className="px-4 py-1 text-end"><Amount>{money(r.credit)}</Amount></td>
                      <td className="px-4 py-1 text-end"><Amount>{fmtCurr(r.runningBalance, 2)}</Amount></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-border bg-surface font-bold text-fg">
                <tr data-testid="gl-closing">
                  <th scope="row" colSpan={4} className="px-4 py-2 text-start">{t('ledger.closing')}</th>
                  <td className="px-4 py-2 text-end"><Amount>{fmtCurr(view.closing, 2)}</Amount></td>
                </tr>
              </tfoot>
            </table>
          </div>
          {hasMore && (
            <div className="flex justify-center">
              <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
                {t('ledger.gl.loadMore')}
              </Button>
            </div>
          )}
          <p className="text-caption text-muted">{t('ledger.gl.balanceNote')}</p>
        </section>
      ) : null}
      <EntryDialog entryId={openEntry} onClose={() => setOpenEntry(null)} />
      <JournalDialog
        open={adding}
        onOpenChange={setAdding}
        accounts={journalAccounts}
        startDate={status.data?.startDate ?? ''}
        prefill={{ lines: [{ accountId }] }}
        onSaved={() => {
          setAdding(false);
          toast.success(t('ledger.journal.toast.saved'));
        }}
      />
    </LedgerFrame>
  );
}

/** /accounts/ledger (picker) and /accounts/ledger/:accountId (one account). */
export default function GeneralLedgerPage() {
  const { accountId } = useParams();
  const { search } = useLocation();
  // key: moving to another account (or another drill-down link) starts with fresh filters
  return accountId ? <AccountView key={`${accountId}${search}`} accountId={accountId} /> : <AccountPicker />;
}
