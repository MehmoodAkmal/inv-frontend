import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Button, EmptyState, Spinner, cn, focusRing } from '../../design-system';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../utils/currency';
import { copyText } from '../../utils/copyText';
import { errorMessage } from '../reports/reportUtils';
import LedgerFrame, { Amount } from './LedgerFrame';
import { useRunLedgerChecksSection } from './ledgerQueries';
import {
  MAX_ROWS,
  SECTIONS,
  buildReport,
  checkBadge,
  checkedAt,
  emptySections,
  groupChecks,
  hintOf,
  rowLabel,
  sectionKind,
  startState,
  summarize,
} from './checksRules';

const when = (iso, lang) =>
  iso
    ? new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' }).format(new Date(iso))
    : '';

const BANNER = {
  ok: 'border-success/30 bg-success/10 text-success',
  look: 'border-warning/30 bg-warning/10 text-warning',
  fail: 'border-danger/30 bg-danger/10 text-danger',
};

/** One line of the progress list: the section, and what it is doing. */
function ProgressRow({ section, state }) {
  const { t } = useTranslation();
  const kind = state.status === 'done' ? sectionKind(state.data) : null;
  let label = t('ledger.checks.progress.waiting');
  if (state.status === 'running') label = t('ledger.checks.progress.running');
  else if (state.status === 'error') label = t('ledger.checks.progress.failed');
  else if (kind === 'comingSoon') label = t('ledger.checks.progress.comingSoon');
  else if (kind === 'skipped') label = t('ledger.checks.progress.skipped');
  else if (state.status === 'done') label = t('ledger.checks.progress.done');
  return (
    <li className="flex min-h-touch items-center justify-between gap-3 px-4 py-2" data-testid={`section-${section}`} data-state={state.status === 'done' ? kind : state.status}>
      <span className="flex items-center gap-2 text-body-sm font-medium text-fg">
        {state.status === 'running' ? <Spinner className="text-primary" /> : <span aria-hidden="true" className="inline-block h-4 w-4" />}
        {t(`ledger.checks.sections.${section}`)}
      </span>
      <span className={cn('text-caption', state.status === 'error' ? 'text-danger' : 'text-muted')}>{label}</span>
    </li>
  );
}

function RowsTable({ check, fmt }) {
  const { t } = useTranslation();
  const rows = check.rows ?? [];
  if (!rows.length) return null;
  const shown = rows.slice(0, MAX_ROWS);
  const cell = (v) => (v == null ? '-' : fmt(v));
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-body-sm">
        <thead className="bg-surface text-caption font-semibold text-muted">
          <tr>
            <th scope="col" className="px-3 py-2 text-start">{t('ledger.checks.col.branch')}</th>
            <th scope="col" className="px-3 py-2 text-end">{t(`ledger.checks.col.books.${check.key}`, { defaultValue: t('ledger.checks.col.books.default') })}</th>
            <th scope="col" className="px-3 py-2 text-end">{t(`ledger.checks.col.records.${check.key}`, { defaultValue: t('ledger.checks.col.records.default') })}</th>
            <th scope="col" className="px-3 py-2 text-end">{t('ledger.checks.col.difference')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {shown.map((row, i) => (
            <tr key={`${row.branchId ?? 'ho'}-${i}`} data-testid={`row-${check.key}-${i}`}>
              <th scope="row" className="min-h-touch px-3 py-2 text-start font-medium text-fg">{rowLabel(check, row, t)}</th>
              <td className="px-3 py-2 text-end"><Amount>{cell(row.books)}</Amount></td>
              <td className="px-3 py-2 text-end"><Amount>{cell(row.documents)}</Amount></td>
              <td className={cn('px-3 py-2 text-end', row.difference ? 'font-semibold text-danger' : 'text-muted')}><Amount>{cell(row.difference)}</Amount></td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > shown.length && (
        <p className="border-t border-border px-3 py-2 text-caption text-muted">{t('ledger.checks.moreRows', { count: rows.length - shown.length })}</p>
      )}
    </div>
  );
}

function CheckCard({ check, fmt }) {
  const { t } = useTranslation();
  const badge = checkBadge(check);
  const hint = hintOf(check);
  const passed = hint === 'none';
  const title = t(`ledger.checks.titles.${check.key}`, { defaultValue: check.label || check.key });
  return (
    <article className="space-y-3 rounded-lg border border-border bg-surface-raised p-4" data-testid={`check-${check.key}`} data-status={check.status}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 text-body font-semibold text-fg">{title}</h3>
        <Badge variant={badge.variant} data-testid={`badge-${check.key}`}>{t(`ledger.checks.badge.${badge.key}`)}</Badge>
      </header>
      {passed ? (
        <details className="group">
          <summary className={cn('flex min-h-touch cursor-pointer items-center rounded text-body-sm text-muted', focusRing)}>{t('ledger.checks.matches')}</summary>
          <div className="mt-2 space-y-2">
            <RowsTable check={check} fmt={fmt} />
          </div>
        </details>
      ) : (
        <>
          {(check.rows ?? []).length > 0 && (
            <section className="space-y-2">
              <h4 className="text-caption font-semibold uppercase tracking-wide text-muted">{t('ledger.checks.compared')}</h4>
              <RowsTable check={check} fmt={fmt} />
            </section>
          )}
          <section className="space-y-1">
            <h4 className="text-caption font-semibold uppercase tracking-wide text-muted">{t('ledger.checks.whatToDo')}</h4>
            <p className="text-body-sm text-fg" data-testid={`hint-${check.key}`}>{t(`ledger.checks.hint.${hint}`)}</p>
          </section>
        </>
      )}
    </article>
  );
}

/**
 * Checks (owner): do the books agree with the records? Nothing is fetched until
 * the owner taps "Run checks"; the sections then run one after another, each its
 * own request, so one slow or failed section never stops the others.
 */
export default function ChecksPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { user } = useAuth();
  const { fmtCurr } = useCurrency();
  const fmt = (v) => fmtCurr(v, 2);
  const run = useRunLedgerChecksSection();
  const [sections, setSections] = useState(emptySections);
  const [running, setRunning] = useState(false);
  const [ranOnce, setRanOnce] = useState(false);
  const [copied, setCopied] = useState('idle');
  const alive = useRef(true);
  const busy = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const set = (key, value) => alive.current && setSections((prev) => ({ ...prev, [key]: value }));

  const runAll = async () => {
    if (busy.current) return;
    busy.current = true;
    setRunning(true);
    setRanOnce(true);
    setCopied('idle');
    setSections(emptySections());
    try {
      for (const key of SECTIONS) {
        if (!alive.current) return;
        set(key, { status: 'running' });
        try {
          const data = await run.mutateAsync(key);
          set(key, { status: 'done', data });
          // The ledger has not started: the other sections would say the same.
          if (data?.started === false) {
            SECTIONS.slice(SECTIONS.indexOf(key) + 1).forEach((k) => set(k, { status: 'idle' }));
            return;
          }
        } catch (error) {
          set(key, { status: 'error', error });
        }
      }
    } finally {
      busy.current = false;
      if (alive.current) setRunning(false);
    }
  };

  const state = startState(sections);
  const finished = ranOnce && !running;
  const summary = useMemo(() => summarize(sections), [sections]);
  const checks = useMemo(() => SECTIONS.flatMap((s) => sections[s]?.data?.checks ?? []), [sections]);
  const groups = useMemo(() => groupChecks(checks), [checks]);
  const errored = SECTIONS.filter((s) => sections[s].status === 'error');
  const allFailed = finished && errored.length === SECTIONS.length;
  const stamp = checkedAt(sections);
  const showResults = finished && !state && !allFailed;

  const copy = async () => {
    const text = buildReport({ shop: user?.organizationName || user?.businessName || '', sections });
    setCopied((await copyText(text)) ? 'done' : 'failed');
  };

  let banner = null;
  if (showResults) {
    const text =
      summary.level === 'ok'
        ? t('ledger.checks.banner.ok')
        : summary.level === 'look'
          ? t('ledger.checks.banner.look', { count: summary.look })
          : t('ledger.checks.banner.fail');
    banner = (
      <div role="status" className={cn('rounded-lg border p-4 text-body font-semibold', BANNER[summary.level])} data-testid="checks-banner" data-level={summary.level}>
        {text}
      </div>
    );
  }

  const startLink = (
    <Button asChild>
      <Link to="/accounts/start">{t('ledger.pl.startLink')}</Link>
    </Button>
  );

  return (
    <LedgerFrame
      title={t('ledger.checks.title')}
      question={t('ledger.checks.question')}
      hideExport
      error={allFailed ? errored.map((s) => sections[s].error).find(Boolean) : null}
      onRetry={runAll}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={runAll} disabled={running} data-testid="run-checks">
          {running ? t('ledger.checks.running') : ranOnce ? t('ledger.checks.runAgain') : t('ledger.checks.run')}
        </Button>
        <p className="text-caption text-muted">{t('ledger.checks.blocksNothing')}</p>
      </div>

      {state === 'pending' && (
        <EmptyState title={t('ledger.pl.pending.title')} message={t('ledger.pl.pending.detail')} action={startLink} />
      )}
      {state === 'notStarted' && (
        <EmptyState title={t('ledger.notStarted.title')} message={t('ledger.checks.notStartedDetail')} action={startLink} />
      )}

      {ranOnce && !state && (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface-raised" data-testid="checks-progress" aria-label={t('ledger.checks.progress.label')} aria-busy={running}>
          {SECTIONS.map((s) => (
            <Fragment key={s}>
              <ProgressRow section={s} state={sections[s]} />
              {sections[s].status === 'error' && !allFailed && (
                <li className="px-4 pb-2 text-caption text-danger" data-testid={`section-error-${s}`}>
                  {errorMessage(sections[s].error, t('ledger.checks.sectionError'))}
                </li>
              )}
            </Fragment>
          ))}
        </ul>
      )}

      {banner}

      {showResults &&
        groups.map((g) => (
          <section key={g.key} className="space-y-3" aria-labelledby={`group-${g.key}`} data-testid={`group-${g.key}`}>
            <h2 id={`group-${g.key}`} className="text-body font-semibold text-fg">{t(`ledger.checks.groups.${g.key}`)}</h2>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {g.checks.map((c) => (
                <CheckCard key={c.key} check={c} fmt={fmt} />
              ))}
            </div>
          </section>
        ))}

      {showResults && (
        <footer className="space-y-2" data-testid="checks-footer">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={copy} data-testid="copy-report">
              {copied === 'done' ? t('ledger.checks.copied') : t('ledger.checks.copy')}
            </Button>
            {copied === 'failed' && <span className="text-body-sm text-danger" role="status">{t('ledger.checks.copyFailed')}</span>}
          </div>
          {stamp && <p className="text-caption text-muted" data-testid="checked-at">{t('ledger.checks.checkedAt', { time: when(stamp, lang) })}</p>}
        </footer>
      )}
    </LedgerFrame>
  );
}
