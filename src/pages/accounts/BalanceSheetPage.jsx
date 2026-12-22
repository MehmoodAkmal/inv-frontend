import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Button, DateInput, EmptyState, NativeSelect, Skeleton, Tooltip, cn, focusRing, todayKarachi } from '../../design-system';
import { useBranchCount, useBranchSelection } from '../../navigation/branchSelection';
import { printLedger } from '../../utils/printLedger';
import { useBusinessName } from '../../utils/useBusinessName';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../utils/currency';
import LedgerFrame, { Amount, BeforeStart } from './LedgerFrame';
import { useBalanceSheet } from './ledgerQueries';
import { branchOptions, formatDay } from './ledgerRules';
import { asOfText, balanceSheetPrintRows, balanceSheetSpec, drillHref, equityLabel, groupLines, lineLabel, signed, warningTexts } from './balanceSheetRules';

/** The value, but only after it stopped changing for `ms` (so typing a date does not fire a request per key). */
function useDebounced(value, ms = 400) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

const when = (iso, lang) =>
  iso
    ? new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' }).format(new Date(iso))
    : '';

/** One row: a name (a link when it has a drill-down) and its amount. */
function Row({ label, code, amount, href, testId, tip, children, strong }) {
  const { fmtCurr } = useCurrency();
  const fmt = (v) => fmtCurr(v, 2);
  const name = (
    <>
      {code && <Amount className="text-muted">{code}</Amount>}
      <span className="min-w-0">{label}</span>
    </>
  );
  return (
    <li data-testid={testId}>
      <div className="flex min-h-touch items-center gap-2 px-4 py-1">
        {href ? (
          <Link to={href} className={cn('flex min-h-touch min-w-0 flex-1 items-center gap-2 rounded text-body-sm font-medium text-fg hover:text-primary', focusRing)}>
            {name}
          </Link>
        ) : (
          <span className={cn('flex min-w-0 flex-1 items-center gap-2 text-body-sm', strong ? 'font-semibold text-fg' : 'text-fg')}>{name}</span>
        )}
        {tip}
        <Amount className={cn('text-body-sm', amount < 0 && 'text-danger', strong && 'font-semibold')}>{signed(amount, fmt)}</Amount>
      </div>
      {children}
    </li>
  );
}

function InfoTip({ text }) {
  const { t } = useTranslation();
  return (
    <Tooltip content={text}>
      <button
        type="button"
        aria-label={t('ledger.bs.whatIsThis')}
        title={text}
        className={cn('inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-body-sm font-semibold text-muted hover:text-fg', focusRing)}
      >
        <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full border border-border">i</span>
      </button>
    </Tooltip>
  );
}

function Side({ id, title, total, totalLabel, children }) {
  const { fmtCurr } = useCurrency();
  return (
    <section aria-labelledby={`bs-${id}`} data-testid={`bs-${id}`} className="overflow-hidden rounded-lg border border-border bg-surface-raised">
      <h2 id={`bs-${id}`} className="border-b border-border bg-surface px-4 py-2 text-body font-semibold text-fg">{title}</h2>
      {children}
      <div className="flex min-h-touch items-center justify-between gap-2 border-t-2 border-border bg-surface px-4 py-2 font-bold text-fg" data-testid={`bs-total-${id}`}>
        <span className="text-body-sm">{totalLabel}</span>
        <Amount className="text-body-sm">{fmtCurr(total, 2)}</Amount>
      </div>
    </section>
  );
}

function Group({ title, children }) {
  return (
    <div className="border-b border-border last:border-b-0">
      <h3 className="px-4 pt-2 text-caption font-semibold uppercase tracking-wide text-muted">{title}</h3>
      <ul className="pb-1">{children}</ul>
    </div>
  );
}

/** Lines of Assets or Liabilities, grouped, with the Head office extras. */
function SideLines({ lines, side, d }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { fmtCurr } = useCurrency();
  return groupLines(lines, side).map((g) => (
    <Group key={g.key} title={t(`ledger.bs.groups.${g.key}`)}>
      {g.lines.map((l) => {
        const isHoBranchView = l.labelKey === 'dueToHo' || l.labelKey === 'dueFromHo';
        const byBranch = l.labelKey === 'dueFromBranches' || l.labelKey === 'dueToBranches' ? d.hoAccount?.byBranch : null;
        return (
          <Row
            key={l.key}
            testId={`bs-line-${l.key}`}
            label={lineLabel(l, t, lang)}
            code={l.labelKey ? '' : l.account && /^\d{3,5}$/.test(String(l.account.code)) ? l.account.code : ''}
            amount={l.amount}
            href={drillHref(l.drill, d)}
            tip={isHoBranchView ? <InfoTip text={t('ledger.bs.hoTip')} /> : null}
          >
            {byBranch?.length > 0 && (
              <ul className="ps-8 pb-1" data-testid="bs-ho-branches">
                {byBranch.map((b) => (
                  <li key={String(b.branchId)} className="flex min-h-touch items-center justify-between gap-2 px-4 text-body-sm text-muted" data-testid={`bs-ho-branch-${b.branchId}`}>
                    <span className="min-w-0">{b.name}</span>
                    <Amount>{fmtCurr(b.amount, 2)}</Amount>
                  </li>
                ))}
              </ul>
            )}
          </Row>
        );
      })}
    </Group>
  ));
}

function Partitions({ d }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const fmt = (v) => signed(v, (x) => fmtCurr(x, 2));
  return (
    <details className="rounded-lg border border-border bg-surface-raised" data-testid="bs-partitions">
      <summary className={cn('flex min-h-touch cursor-pointer items-center px-4 text-body-sm font-semibold text-fg', focusRing)}>
        {t('ledger.bs.partitions.title')}
      </summary>
      <div className="space-y-2 border-t border-border p-4">
        <p className="text-caption text-muted">{t('ledger.bs.partitions.note')}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-body-sm">
            <caption className="sr-only">{t('ledger.bs.partitions.title')}</caption>
            <thead className="text-caption font-semibold text-muted">
              <tr>
                <th scope="col" className="px-2 py-1 text-start">{t('ledger.bs.partitions.branch')}</th>
                <th scope="col" className="px-2 py-1 text-end">{t('ledger.bs.partitions.assets')}</th>
                <th scope="col" className="px-2 py-1 text-end">{t('ledger.bs.partitions.liabilities')}</th>
                <th scope="col" className="px-2 py-1 text-end">{t('ledger.bs.partitions.equity')}</th>
                <th scope="col" className="px-2 py-1 text-end">{t('ledger.bs.partitions.profit')}</th>
                <th scope="col" className="px-2 py-1 text-end">{t('ledger.bs.difference')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {d.partitions.map((p) => (
                <tr key={p.branch} data-testid={`bs-part-${p.branch}`}>
                  <th scope="row" className="px-2 py-1 text-start font-medium text-fg">
                    {p.branch === 'head' ? t('ledger.branch.head') : p.name}
                    {p.isActive === false && <span className="text-muted"> ({t('ledger.bs.partitions.closed')})</span>}
                  </th>
                  <td className="px-2 py-1 text-end"><Amount>{fmt(p.totalAssets)}</Amount></td>
                  <td className="px-2 py-1 text-end"><Amount>{fmt(p.totalLiabilities)}</Amount></td>
                  <td className="px-2 py-1 text-end"><Amount>{fmt(p.equity)}</Amount></td>
                  <td className="px-2 py-1 text-end"><Amount>{fmt(p.profit)}</Amount></td>
                  <td className="px-2 py-1 text-end"><Amount>{fmt(p.difference)}</Amount></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}

function SheetSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" data-testid="bs-loading">
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}

/**
 * Balance sheet (owner): what you have, what you owe and what is yours, on one
 * day, for all branches, Head office or one branch.
 */
export default function BalanceSheetPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const business = useBusinessName({ organizationId: user?.organizationId });
  const lang = i18n.language;
  const { fmtCurr } = useCurrency();
  const { branches } = useBranchSelection();
  const { isMultiBranch } = useBranchCount();
  const [asOfInput, setAsOfInput] = useState(() => todayKarachi());
  const [branch, setBranch] = useState('all');
  const asOf = useDebounced(asOfInput, 400);
  const q = useBalanceSheet({ asOf: asOf || undefined, branch });
  const d = q.data;
  const ready = Boolean(d?.started && !d.beforeStart && !d.beforeBranchOpened);
  const options = branchOptions(branches, t);
  const branchLabel = d?.branchName || options.find((o) => o.value === branch)?.label || '';
  const fmt = (v) => fmtCurr(v, 2);
  const stale = q.isPlaceholderData;

  const print = () => {
    printLedger({
      lang,
      business,
      footer: t('print.developedBy'),
      title: t('ledger.bs.title'),
      lines: [asOfText(d, t, lang), `${t('reports.export.branch')}: ${branchLabel}`, t('ledger.bs.openingNote')],
      printedOn: t('ledger.bs.printedOn', { time: when(new Date().toISOString(), lang) }),
      columns: [{ label: t('ledger.tb.account') }, { label: t('ledger.bs.amount'), end: true }],
      rows: balanceSheetPrintRows(d, { t, lang, fmt }),
    });
  };

  const csv = () => ({
    filename: `balance-sheet_${d.asOf}_${branch === 'all' ? 'all-branches' : branch}.csv`,
    spec: balanceSheetSpec(d, { t, lang }),
    periodLabel: asOfText(d, t, lang),
    branchLabel,
  });

  const notes = ready ? warningTexts(d, t, lang, branches) : [];
  const startLink = (
    <Button asChild>
      <Link to="/accounts/start">{t('ledger.bs.startLink')}</Link>
    </Button>
  );

  let body = null;
  if (q.isLoading) body = <SheetSkeleton />;
  else if (!d) body = null;
  else if (!d.started && d.openingPending) {
    body = <EmptyState title={t('ledger.bs.pending.title')} message={t('ledger.bs.pending.detail')} action={startLink} />;
  } else if (!d.started) {
    body = <EmptyState title={t('ledger.notStarted.title')} message={t('ledger.bs.notStartedDetail')} action={startLink} />;
  } else if (d.beforeStart) body = <BeforeStart startDate={d.startDate} />;
  else if (d.beforeBranchOpened) {
    body = <EmptyState title={t('ledger.bs.branchOpened.title', { date: formatDay(d.branchOpenedOn, lang) })} message={t('ledger.bs.branchOpened.detail')} />;
  } else {
    body = (
      <section className={cn('space-y-4', stale && 'opacity-60')} aria-busy={stale} aria-label={t('ledger.bs.title')}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="bs-summary">
          {[
            ['assets', d.assets.total],
            ['liabilities', d.liabilities.total],
            ['equity', d.equity.total],
          ].map(([key, value]) => (
            <div key={key} className="rounded-lg border border-border bg-surface-raised p-4" data-testid={`bs-sum-${key}`}>
              <p className="text-caption font-medium text-muted">{t(`ledger.bs.summary.${key}`)}</p>
              <Amount className="mt-1 text-title font-bold text-fg">{fmt(value)}</Amount>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2" aria-live="polite">
          {d.balanced ? (
            <Badge variant="success">{t('ledger.bs.differenceZero')}</Badge>
          ) : (
            <Badge variant="danger">
              {t('ledger.bs.difference')} <Amount>{fmt(d.difference)}</Amount>
            </Badge>
          )}
          {!d.balanced && <span className="text-caption text-muted">{t('ledger.bs.differenceHelp')}</span>}
        </div>

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2" data-testid="bs-layout">
          <div className="min-w-0" data-testid="bs-col-left">
            <Side id="assets" title={t('ledger.bs.sections.assets')} total={d.assets.total} totalLabel={t('ledger.bs.totals.assets')}>
              {d.assets.lines.length === 0 && <p className="px-4 py-3 text-body-sm text-muted">{t('ledger.bs.none')}</p>}
              <SideLines lines={d.assets.lines} side="assets" d={d} />
            </Side>
          </div>
          <div className="min-w-0 space-y-4" data-testid="bs-col-right">
            <Side id="liabilities" title={t('ledger.bs.sections.liabilities')} total={d.liabilities.total} totalLabel={t('ledger.bs.totals.liabilities')}>
              {d.liabilities.lines.length === 0 && <p className="px-4 py-3 text-body-sm text-muted">{t('ledger.bs.none')}</p>}
              <SideLines lines={d.liabilities.lines} side="liabilities" d={d} />
            </Side>
            <Side id="equity" title={t('ledger.bs.sections.equity')} total={d.equity.total} totalLabel={t('ledger.bs.totals.equity')}>
              <ul className="py-1">
                {d.equity.lines.map((l) => (
                  <Row key={l.key} testId={`bs-eq-${l.key}`} label={equityLabel(l, d, t)} amount={l.amount} href={drillHref(l.drill, d)} />
                ))}
              </ul>
            </Side>
          </div>
        </div>

        {d.partitions && <Partitions d={d} />}

        {notes.length > 0 && (
          <ul className="space-y-1" data-testid="bs-warnings">
            {notes.map((n) => (
              <li key={n.text} className="text-caption text-warning" data-code={n.code}>
                {n.text}
              </li>
            ))}
          </ul>
        )}

        <footer className="space-y-1 text-caption text-muted" data-testid="bs-footer">
          <p>{t('ledger.bs.generated', { time: when(d.generatedAt, lang) })}</p>
          <p>{t('ledger.bs.lateNote')}</p>
          <p>{t('ledger.bs.openingNote')}</p>
        </footer>
      </section>
    );
  }

  return (
    <LedgerFrame
      title={t('ledger.bs.title')}
      question={t('ledger.bs.question')}
      note={t('ledger.tb.cumulative')}
      error={q.error}
      onRetry={() => q.refetch()}
      canExport={ready && !stale}
      csv={ready ? csv : undefined}
      onPrint={ready ? print : undefined}
      filters={
        <>
          <DateInput label={t('ledger.tb.asOfLabel')} value={asOfInput} max={todayKarachi()} onChange={setAsOfInput} />
          {isMultiBranch && <NativeSelect label={t('ledger.branch.label')} value={branch} onChange={setBranch} options={options} />}
        </>
      }
    >
      {body}
    </LedgerFrame>
  );
}
