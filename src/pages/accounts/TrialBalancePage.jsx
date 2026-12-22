import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, DateInput, NativeSelect, Skeleton, cn, focusRing, todayKarachi } from '../../design-system';
import { useBranchSelection } from '../../navigation/branchSelection';
import { printLedger } from '../../utils/printLedger';
import { useBusinessName } from '../../utils/useBusinessName';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../utils/currency';
import LedgerFrame, { Amount, BeforeStart, LedgerNotStarted } from './LedgerFrame';
import { useTrialBalance } from './ledgerQueries';
import { accountName, branchOptions, difference, formatDay, shownCode, trialBalanceSpec } from './ledgerRules';

/**
 * Trial balance (owner): every account's balance on one day, debit and credit
 * side by side. When debit and credit totals match, the books balance.
 */
export default function TrialBalancePage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const business = useBusinessName({ organizationId: user?.organizationId });
  const lang = i18n.language;
  const { fmtCurr } = useCurrency();
  const { branches } = useBranchSelection();
  const [asOf, setAsOf] = useState(() => todayKarachi());
  const [branch, setBranch] = useState('all');
  const q = useTrialBalance({ asOf, branch });
  const d = q.data;
  const ready = Boolean(d?.started && !d.beforeStart);
  const options = branchOptions(branches, t);
  const branchLabel = options.find((o) => o.value === branch)?.label ?? '';
  const money = (v) => (v ? fmtCurr(v, 2) : '–');
  const diff = ready ? difference(d.totals) : 0;
  const asOfLabel = formatDay(d?.asOf ?? asOf, lang);

  const print = () => {
    const spec = trialBalanceSpec(d, { t, lang }).sections[0];
    printLedger({
      lang,
      business,
      footer: t('print.developedBy'),
      title: t('ledger.tb.title'),
      lines: [t('ledger.tb.asOf', { date: asOfLabel }), `${t('reports.export.branch')}: ${branchLabel}`, t('ledger.tb.cumulative')],
      columns: [{ label: spec.columns[0].label }, { label: spec.columns[1].label }, { label: spec.columns[2].label, end: true }, { label: spec.columns[3].label, end: true }],
      rows: spec.rows.slice(0, -1).map((r) => [r[0], r[1], r[2] ? fmtCurr(r[2], 2) : '', r[3] ? fmtCurr(r[3], 2) : '']),
      footRows: [[t('ledger.tb.total'), '', fmtCurr(d.totals.debit, 2), fmtCurr(d.totals.credit, 2)]],
    });
  };

  const csv = () => ({
    filename: `trial-balance_${d.asOf}_${branch === 'all' ? 'all-branches' : branch}.csv`,
    spec: trialBalanceSpec(d, { t, lang }),
    periodLabel: t('ledger.tb.asOf', { date: asOfLabel }),
    branchLabel,
  });

  return (
    <LedgerFrame
      title={t('ledger.tb.title')}
      question={t('ledger.tb.question')}
      note={t('ledger.tb.cumulative')}
      error={q.error}
      onRetry={() => q.refetch()}
      canExport={ready}
      csv={ready ? csv : undefined}
      onPrint={ready ? print : undefined}
      filters={
        <>
          <DateInput label={t('ledger.tb.asOfLabel')} value={asOf} max={todayKarachi()} onChange={setAsOf} />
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
      ) : !d ? null : !d.started ? (
        <LedgerNotStarted />
      ) : d.beforeStart ? (
        <BeforeStart startDate={d.startDate} />
      ) : (
        <section className="space-y-3" aria-label={t('ledger.tb.title')}>
          <div className="flex flex-wrap items-center gap-2" aria-live="polite">
            {d.balanced ? (
              <Badge variant="success">{t('ledger.tb.balanced')}</Badge>
            ) : (
              <Badge variant="danger">
                {t('ledger.tb.difference')}{' '}
                <Amount>{fmtCurr(diff, 2)}</Amount>
              </Badge>
            )}
            {branch === 'all' && d.hoAccountNet != null && (
              <span className="text-caption text-muted" data-testid="ho-check">
                {d.hoAccountNet === 0 ? (
                  t('ledger.tb.hoOk')
                ) : (
                  <>
                    {t('ledger.tb.hoOff')} <Amount className="text-danger">{fmtCurr(d.hoAccountNet, 2)}</Amount>
                  </>
                )}
              </span>
            )}
          </div>

          {d.rows.length === 0 ? (
            <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-body-sm text-muted">
              {t('ledger.tb.empty')}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-surface-raised">
              <table className="w-full text-body-sm">
                <caption className="sr-only">{t('ledger.tb.title')}</caption>
                <thead className="border-b border-border bg-surface text-caption font-semibold text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2 text-start">
                      {t('ledger.tb.account')}
                    </th>
                    <th scope="col" className="px-4 py-2 text-end">
                      {t('ledger.debit')}
                    </th>
                    <th scope="col" className="px-4 py-2 text-end">
                      {t('ledger.credit')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {d.rows.map((r) => (
                    <tr key={r.account.id} data-testid={`tb-row-${r.account.systemKey ?? r.account.id}`}>
                      <td className="px-4 py-1">
                        <Link
                          to={`/accounts/ledger/${r.account.id}`}
                          className={cn('inline-flex min-h-touch items-center gap-2 rounded font-medium text-fg hover:text-primary', focusRing)}
                        >
                          {shownCode(r.account) && <Amount className="text-muted">{shownCode(r.account)}</Amount>}
                          <span>{accountName(r.account, t, lang)}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-1 text-end">
                        <Amount>{money(r.debit)}</Amount>
                      </td>
                      <td className="px-4 py-1 text-end">
                        <Amount>{money(r.credit)}</Amount>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-border bg-surface font-bold text-fg">
                  <tr data-testid="tb-totals">
                    <th scope="row" className="px-4 py-2 text-start">
                      {t('ledger.tb.total')}
                    </th>
                    <td className="px-4 py-2 text-end">
                      <Amount>{fmtCurr(d.totals.debit, 2)}</Amount>
                    </td>
                    <td className="px-4 py-2 text-end">
                      <Amount>{fmtCurr(d.totals.credit, 2)}</Amount>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}
    </LedgerFrame>
  );
}
