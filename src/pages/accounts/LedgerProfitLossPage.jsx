import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, NativeSelect, PeriodPicker, Skeleton, cn, focusRing } from '../../design-system';
import { useBranchCount, useBranchSelection } from '../../navigation/branchSelection';
import { printLedger } from '../../utils/printLedger';
import { useBusinessName } from '../../utils/useBusinessName';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../utils/currency';
import { TONE_CLASS, formatPct, periodText } from '../reports/reportUtils';
import LedgerFrame, { Amount, BeforeStart } from './LedgerFrame';
import { ledgerAccountsQuery, useLedgerProfitLoss } from './ledgerQueries';
import { branchOptions, formatDay } from './ledgerRules';
import {
  ARROW,
  PL_COMPARE_OPTIONS,
  byBranchRows,
  changeOf,
  deltaText,
  drillHref,
  plApiParams,
  profitLossPrintRows,
  profitLossSpec,
  readPlState,
  rowAccountId,
  showAmount,
  statementRows,
  systemAccountIds,
  toneOf,
  writePlState,
} from './profitLossRules';

const when = (iso, lang) =>
  iso
    ? new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' }).format(new Date(iso))
    : '';

const TEXT_TONE = { danger: 'text-danger', success: 'text-success' };

/** One statement row. Compare columns show from `sm` up; below that a small "vs previous" line sits under the amount. */
function StatementRow({ r, d, systemIds, fmt, hasCompare }) {
  const { t } = useTranslation();
  if (r.kind === 'heading') {
    return (
      <tr data-testid={`pl-row-${r.key}`}>
        <th scope="colgroup" colSpan={hasCompare ? 4 : 2} className="bg-surface px-4 pb-1 pt-3 text-start text-caption font-semibold uppercase tracking-wide text-muted">
          {r.label}
        </th>
      </tr>
    );
  }
  const strong = r.kind !== 'line';
  const href = drillHref(rowAccountId(r, systemIds), d);
  const tone = toneOf(r, r.cur);
  const ch = hasCompare ? changeOf(r.cur, r.prev, r.goodWhenUp) : null;
  const chTone = ch ? TONE_CLASS[ch.tone] : '';
  const label = href ? (
    <Link to={href} className={cn('inline-flex min-h-touch items-center rounded hover:text-primary', focusRing)}>
      {r.label}
    </Link>
  ) : (
    <span className="inline-flex min-h-touch items-center">{r.label}</span>
  );
  return (
    <tr
      data-testid={`pl-row-${r.key}`}
      className={cn(
        'border-border',
        r.kind === 'subtotal' && 'border-t bg-surface/50',
        r.kind === 'total' && 'border-t-2 bg-surface',
        r.kind === 'line' && 'border-t border-border/50'
      )}
    >
      <th scope="row" className={cn('px-4 py-1 text-start text-body-sm', strong ? 'font-semibold text-fg' : 'font-normal text-fg', r.kind === 'line' && 'ps-8')}>
        {label}
        {r.margin !== undefined && (
          <span className="block text-caption font-normal text-muted" data-testid={`pl-margin-${r.key}`}>
            {t('ledger.pl.marginShort', { pct: formatPct(r.margin, 1) })}
          </span>
        )}
      </th>
      <td className="px-4 py-1 text-end align-top">
        <span className="inline-flex min-h-touch items-center">
          <Amount className={cn('text-body-sm', strong && 'font-semibold', TEXT_TONE[tone])} >
            <span data-testid={`pl-cur-${r.key}`}>{showAmount(r.cur, r.mode, fmt)}</span>
          </Amount>
        </span>
        {ch && (
          <span className={cn('block text-caption sm:hidden', chTone)} data-testid={`pl-mobile-delta-${r.key}`}>
            {t('ledger.pl.vsPrevious')} <span dir="ltr">{deltaText(ch, fmt, t)}</span>
          </span>
        )}
      </td>
      {hasCompare && (
        <>
          <td className="hidden px-4 py-1 text-end align-top sm:table-cell">
            <span className="inline-flex min-h-touch items-center">
              <Amount className={cn('text-body-sm text-muted', strong && 'font-semibold')} >
                <span data-testid={`pl-prev-${r.key}`}>{showAmount(r.prev, r.mode, fmt)}</span>
              </Amount>
            </span>
          </td>
          <td className="hidden px-4 py-1 text-end align-top sm:table-cell" data-testid={`pl-change-${r.key}`}>
            {ch && (
              <span className="inline-flex min-h-touch flex-col items-end justify-center">
                <Amount className={cn('text-body-sm', chTone)}>
                  {ARROW[ch.dir]} {fmt(Math.abs(ch.delta))}
                </Amount>
                {ch.pct !== null && <Amount className={cn('text-caption', chTone)}>{`${Math.abs(ch.pct).toFixed(1)}%`}</Amount>}
              </span>
            )}
          </td>
        </>
      )}
    </tr>
  );
}

function ByBranch({ d, fmt }) {
  const { t } = useTranslation();
  const rows = byBranchRows(d, t);
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-surface-raised" data-testid="pl-by-branch" aria-labelledby="pl-by-branch-title">
      <h2 id="pl-by-branch-title" className="border-b border-border bg-surface px-4 py-2 text-body font-semibold text-fg">
        {t('ledger.pl.byBranch.title')}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-body-sm">
          <thead className="text-caption font-semibold text-muted">
            <tr>
              <th scope="col" className="px-4 py-2 text-start">{t('ledger.pl.byBranch.branch')}</th>
              <th scope="col" className="px-4 py-2 text-end">{t('ledger.pl.rows.netSales')}</th>
              <th scope="col" className="px-4 py-2 text-end">{t('ledger.pl.rows.grossProfit')}</th>
              <th scope="col" className="px-4 py-2 text-end">{t('ledger.pl.rows.netProfit')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((b) => (
              <tr key={b.key} data-testid={`pl-branch-${b.key}`}>
                <th scope="row" className="px-4 py-2 text-start font-medium text-fg">{b.name}</th>
                <td className="px-4 py-2 text-end"><Amount>{showAmount(b.netSales, 'add', fmt)}</Amount></td>
                <td className="px-4 py-2 text-end"><Amount>{showAmount(b.grossProfit, 'add', fmt)}</Amount></td>
                <td className={cn('px-4 py-2 text-end', b.netProfit < 0 ? 'text-danger' : 'text-fg')}><Amount>{showAmount(b.netProfit, 'add', fmt)}</Amount></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PlSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" data-testid="pl-loading">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}

/**
 * Profit and loss from the books (owner): sales to net profit for a period,
 * compared with the previous period, for all branches, Head office or one branch.
 * The period, branch and comparison live in the address, so a link reopens the same view.
 */
export default function LedgerProfitLossPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const business = useBusinessName({ organizationId: user?.organizationId });
  const lang = i18n.language;
  const { fmtCurr } = useCurrency();
  const { branches } = useBranchSelection();
  const { isMultiBranch, isLoading: branchesLoading } = useBranchCount();
  const [searchParams, setSearchParams] = useSearchParams();

  const state = useMemo(() => readPlState(searchParams), [searchParams]);
  // A single-branch shop has no branch to choose: always the whole shop.
  const branch = branchesLoading || isMultiBranch ? state.branch : 'all';
  const write = (next) => setSearchParams(writePlState({ ...state, branch, ...next }, searchParams), { replace: true });

  // Put the full state in the address so it can be shared as it is.
  const complete = ['period', 'compare', 'branch'].every((k) => searchParams.has(k)) && (searchParams.has('date') || searchParams.has('startDate'));
  useEffect(() => {
    if (!complete) setSearchParams(writePlState(state, searchParams), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete]);

  const q = useLedgerProfitLoss(plApiParams({ ...state, branch }));
  const d = q.data;
  const ready = Boolean(d?.started && !d.beforeStart);
  const stale = q.isPlaceholderData;
  const fmt = (v) => fmtCurr(v, 2);

  // Plain figures (sales, discounts, ...) link to their account; a missing chart only means no link.
  const chart = useQuery({ ...ledgerAccountsQuery(), enabled: ready, retry: false });
  const systemIds = useMemo(() => systemAccountIds(chart.data), [chart.data]);

  const options = branchOptions(branches, t);
  const branchLabel = d?.branchName || options.find((o) => o.value === branch)?.label || '';
  const rows = useMemo(() => (ready ? statementRows(d, { t, lang }) : []), [ready, d, t, lang]);
  const hasCompare = ready && Boolean(d.compare);
  const periodLabel = ready ? periodText(d.period, lang) : '';
  const compareLabel = hasCompare ? periodText(d.compareTo, lang) : '';
  const startLink = (
    <Button asChild>
      <Link to="/accounts/start">{t('ledger.pl.startLink')}</Link>
    </Button>
  );

  const print = () => {
    const columns = [{ label: t('ledger.pl.item') }, { label: t('ledger.pl.thisPeriod'), end: true }];
    if (hasCompare) columns.push({ label: t('ledger.pl.previous'), end: true }, { label: t('ledger.pl.change'), end: true });
    printLedger({
      lang,
      business,
      footer: t('print.developedBy'),
      title: t('ledger.pl.title'),
      lines: [
        periodLabel,
        `${t('reports.export.branch')}: ${branchLabel}`,
        hasCompare ? t('reports.comparedWith', { label: compareLabel }) : '',
        d.partial ? t('ledger.pl.partialNote', { date: formatDay(d.effectiveFrom, lang) }) : '',
        t('ledger.pl.salaryNote'),
      ],
      printedOn: t('ledger.pl.printedOn', { time: when(new Date().toISOString(), lang) }),
      columns,
      rows: profitLossPrintRows(d, { t, lang, fmt }),
    });
  };

  const csv = () => ({
    filename: `profit-loss_${d.period.startDate}_${d.period.endDate}_${branch === 'all' ? 'all-branches' : branch}.csv`,
    spec: profitLossSpec(d, { t, lang }),
    periodLabel,
    branchLabel,
  });

  let body = null;
  if (q.isLoading) body = <PlSkeleton />;
  else if (!d) body = null;
  else if (!d.started && d.openingPending) {
    body = <EmptyState title={t('ledger.pl.pending.title')} message={t('ledger.pl.pending.detail')} action={startLink} />;
  } else if (!d.started) {
    body = <EmptyState title={t('ledger.notStarted.title')} message={t('ledger.pl.notStartedDetail')} action={startLink} />;
  } else if (d.beforeStart) body = <BeforeStart startDate={d.startDate} />;
  else {
    body = (
      <section className={cn('space-y-4', stale && 'opacity-60')} aria-busy={stale} aria-label={t('ledger.pl.title')}>
        <p className="text-body-sm text-muted" data-testid="pl-period">
          <span className="font-medium text-fg">{periodLabel}</span>
          {hasCompare && ` · ${t('reports.comparedWith', { label: compareLabel })}`}
        </p>

        {d.partial && (
          <p className="text-caption text-warning" data-testid="pl-partial">
            {t('ledger.pl.partialNote', { date: formatDay(d.effectiveFrom, lang) })}
          </p>
        )}
        {d.compareNote === 'beforeStart' && (
          <p className="text-caption text-muted" data-testid="pl-compare-before">
            {t('ledger.pl.compareBeforeStart', { date: formatDay(d.startDate, lang) })}
          </p>
        )}
        {hasCompare && d.comparePartial && (
          <p className="text-caption text-muted" data-testid="pl-compare-partial">
            {t('ledger.pl.comparePartial', { date: formatDay(d.startDate, lang) })}
          </p>
        )}

        <div className="overflow-x-auto rounded-lg border border-border bg-surface-raised" data-testid="pl-statement">
          <table className="w-full">
            <caption className="sr-only">{t('ledger.pl.title')}</caption>
            <thead className="border-b border-border bg-surface text-caption font-semibold text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 text-start">{t('ledger.pl.item')}</th>
                <th scope="col" className="px-4 py-2 text-end">{t('ledger.pl.thisPeriod')}</th>
                {hasCompare && (
                  <>
                    <th scope="col" className="hidden px-4 py-2 text-end sm:table-cell">
                      {t('ledger.pl.previous')}
                      <span className="block font-normal" data-testid="pl-compare-label">{compareLabel}</span>
                    </th>
                    <th scope="col" className="hidden px-4 py-2 text-end sm:table-cell">{t('ledger.pl.change')}</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <StatementRow key={r.key} r={r} d={d} systemIds={systemIds} fmt={fmt} hasCompare={hasCompare} />
              ))}
            </tbody>
          </table>
        </div>

        {d.byBranch && <ByBranch d={d} fmt={fmt} />}

        <aside className="space-y-2 rounded-lg border border-border bg-surface p-4 text-body-sm text-muted" data-testid="pl-notes">
          <p>{t('ledger.pl.salaryNote')}</p>
          <p>{t('ledger.pl.differencesNote')}</p>
          <p>
            {t('ledger.pl.reportsNote')}{' '}
            <Link to="/reports" className={cn('inline-flex min-h-touch items-center rounded font-medium text-primary hover:underline', focusRing)}>
              {t('ledger.pl.reportsLink')}
            </Link>
          </p>
        </aside>

        <footer className="space-y-1 text-caption text-muted" data-testid="pl-footer">
          <p>{t('ledger.pl.generated', { time: when(d.generatedAt, lang) })}</p>
          <p>{t('ledger.pl.lateNote')}</p>
        </footer>
      </section>
    );
  }

  return (
    <LedgerFrame
      title={t('ledger.pl.title')}
      question={t('ledger.pl.question')}
      error={q.error}
      onRetry={() => q.refetch()}
      canExport={ready && !stale}
      csv={ready ? csv : undefined}
      onPrint={ready ? print : undefined}
      filters={
        <>
          <div className="sm:col-span-2">
            <PeriodPicker value={state.period} onChange={(period) => write({ period })} />
          </div>
          {isMultiBranch && <NativeSelect label={t('ledger.branch.label')} value={branch} onChange={(v) => write({ branch: v })} options={options} />}
          <NativeSelect
            label={t('ledger.pl.compareWith')}
            value={state.compare}
            onChange={(v) => write({ compare: v })}
            options={PL_COMPARE_OPTIONS.map((value) => ({ value, label: t(`ledger.pl.compare.${value}`) }))}
          />
        </>
      }
    >
      {body}
    </LedgerFrame>
  );
}
