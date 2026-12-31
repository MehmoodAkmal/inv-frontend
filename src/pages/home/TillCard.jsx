import { useTranslation } from 'react-i18next';
import { Skeleton, cn } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { isolate } from '../dayclose/closeShare';
import PartFailed from './PartFailed';
import { drawerView, percentChange, salesSplit } from './homeUtils';

/** Change versus yesterday as a small chip. On a phone it shares the line with the sales, so it may wrap. */
function ChangeChip({ value }) {
  const { t } = useTranslation();
  if (value === null) {
    return <span className="min-w-0 text-caption text-hero-muted">{t('home.till.noCompare')}</span>;
  }
  const up = value >= 0;
  return (
    <span
      className={cn(
        'ds-name inline-flex min-w-0 items-center gap-1 rounded-xl px-2 py-0.5 text-caption font-semibold sm:rounded-full sm:px-2.5 sm:py-1',
        up ? 'bg-white/15 text-hero-accent' : 'bg-white/10 text-hero-fg'
      )}
    >
      <span aria-hidden="true">{up ? '▲' : '▼'}</span>
      {t('home.till.vsYesterday', { value: Math.abs(value).toFixed(0) })}
    </span>
  );
}

function TillTitle() {
  const { t } = useTranslation();
  return (
    <h2 id="till-title" className="text-caption font-semibold uppercase tracking-[0.18em] text-hero-muted rtl:tracking-normal">
      {t('home.till.title')}
    </h2>
  );
}

/** One small number of the till. notes: plain lines under it; wideNote: one more, not on a phone. */
function Figure({ label, value, notes = [], wideNote, testId, className }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="ds-name text-hero-muted">{label}</dt>
      <dd className="money font-semibold text-white sm:mt-1" data-testid={testId}>
        {value}
      </dd>
      {notes.map((note) => (
        <dd key={note} className="ds-name mt-0.5 text-caption text-hero-muted" data-testid={testId && `${testId}-note`}>
          {note}
        </dd>
      ))}
      {wideNote && <dd className="ds-name mt-0.5 hidden text-caption text-hero-muted sm:block">{wideNote}</dd>}
    </div>
  );
}

/** The lines under "Cash in drawer now": why it is not known, or what the number covers. */
function drawerNotes(drawer, canCloseDay, t) {
  if (!drawer.known) {
    if (drawer.reason === 'sentBack') return [t('home.till.drawerSentBack')];
    if (drawer.reason === 'overdrawn') return [t('home.till.drawerOverdrawn')];
    return [t(canCloseDay ? 'home.till.drawerNotCounted' : 'home.till.drawerNotCountedPlain')];
  }
  const { partial, openDays } = drawer;
  return [
    ...(partial ? [t('home.till.drawerPartial', { known: partial.known, total: partial.total, names: partial.names })] : []),
    ...(openDays > 0 ? [t('home.till.drawerOpenDays', { count: openDays })] : []),
  ];
}

/**
 * "Today's till": today's sales (big) and the cash in the drawer right now,
 * shown separately because they are different numbers. "Cash in drawer now"
 * starts from the last count of the drawer (today.drawerNow); when that is not
 * known, or the server is older, the card shows today's cash in and out under
 * its own name, never as the drawer. The bar only shows how today's sales were
 * paid. On a phone the card keeps to what the owner looks at first.
 * showProfit: the person may see profit; the server also leaves it out for others.
 * onRetry: given when the numbers could not be loaded; the card then says so.
 */
export default function TillCard({ summary, loading, showCredit = true, showAccounts = true, canCloseDay = false, showProfit = false, onRetry }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const today = summary?.today ?? {};
  const till = today.till ?? null;
  const sales = Number(till?.salesToday ?? today.totalAmount) || 0;
  const drawer = drawerView(today.drawerNow, i18n.language);
  const other = showAccounts ? Number(till?.otherAccounts) || 0 : 0;
  const owedToday = Number(till ? till.owedFromToday : today.creditSales) || 0;
  const owed = till && showCredit ? owedToday : 0;
  const drawerSales = Number(till?.cashSalesInDrawer) || 0;
  const [drawerShare, otherShare, creditShare] = salesSplit({ drawer: drawerSales, other, credit: owed });
  const hasSplit = drawerShare + otherShare + creditShare > 0;
  const change = percentChange(sales, summary?.yesterday?.totalAmount);
  const saleCount = today.saleCount ?? 0;
  const profit = showProfit && typeof today.grossProfit === 'number' ? today.grossProfit : null;
  const profitYesterday = summary?.yesterday?.grossProfit;
  const amount = (v) => <bdi dir="ltr">{fmtCurr(v, 0)}</bdi>;

  if (onRetry) {
    return (
      <section aria-labelledby="till-title" className="rounded-xl bg-hero px-4 pt-4 text-hero-fg sm:px-7 sm:pt-5">
        <TillTitle />
        <PartFailed onRetry={onRetry} className="text-hero-fg" />
      </section>
    );
  }

  return (
    <section
      aria-labelledby="till-title"
      className="relative overflow-hidden rounded-t-xl bg-hero px-4 pb-6 pt-4 text-hero-fg sm:px-7 sm:pb-9 sm:pt-5"
    >
      {/* Torn-receipt edge: notches the page colour into the bottom of the card */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 -bottom-1.5 h-3 bg-[radial-gradient(circle_at_8px_12px,rgb(var(--surface))_7px,transparent_7.5px)] bg-[length:16px_12px] bg-repeat-x"
      />
      <div className="flex items-end justify-between gap-2 sm:flex-wrap sm:items-start sm:gap-3">
        <div className="shrink-0">
          <TillTitle />
          <p className="mt-1 text-body-sm text-hero-muted sm:mt-2">
            {t('home.till.salesToday')}
            {!loading && (
              // Beside the label on a phone, and wherever profit takes a place below
              <span className={profit === null ? 'sm:hidden' : undefined}>
                {' '}
                <span aria-hidden="true">·</span> {t('home.till.salesCount', { count: saleCount })}
              </span>
            )}
          </p>
          {loading ? (
            <Skeleton className="mt-1 h-8 w-40 bg-white/10 sm:mt-2 sm:h-12 sm:w-56" />
          ) : (
            <p className="money mt-1 text-[2rem] font-bold leading-none text-white sm:text-[3.25rem]">{amount(sales)}</p>
          )}
        </div>
        {!loading && <ChangeChip value={change} />}
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-body-sm sm:mt-6 sm:grid-cols-4 sm:gap-3">
        {/* Keeps the place of the drawer line on a phone while the numbers load */}
        {loading && <Skeleton className="h-10 w-32 bg-white/10 sm:hidden" />}
        {!loading && drawer && (
          <Figure
            label={t('home.till.cashInDrawer')}
            value={drawer.known ? amount(drawer.amount) : t('home.till.drawerUnknown')}
            notes={drawerNotes(drawer, canCloseDay, t)}
            testId="till-drawer"
          />
        )}
        {!loading && profit !== null && (
          <Figure
            label={t(profit < 0 ? 'home.till.lossToday' : 'home.till.profitToday')}
            value={amount(Math.abs(profit))}
            notes={[t('home.till.profitNote')]}
            // No percentage: half a day against a whole day would mislead
            wideNote={
              typeof profitYesterday === 'number' ? t('home.till.profitYesterday', { amount: isolate(fmtCurr(profitYesterday, 0)) }) : null
            }
            testId="till-profit"
          />
        )}
        {!loading && till && !drawer?.known && (
          <Figure label={t('home.till.cashToday')} value={amount(Number(till.cashInDrawerNow) || 0)} testId="till-cash-today" />
        )}
        {!loading && Number(till?.paymentsUndone) > 0 && (
          <Figure
            className="hidden sm:block"
            label={t('home.till.paymentsUndone')}
            value={<bdi dir="ltr">−{fmtCurr(till.paymentsUndone, 0)}</bdi>}
            testId="till-payments-undone"
          />
        )}
        {showAccounts && (loading || other > 0) && (
          <Figure
            className={loading ? 'hidden sm:block' : undefined}
            label={t('home.till.otherAccounts')}
            value={loading ? '…' : amount(other)}
            testId="till-other"
          />
        )}
        {showCredit && (
          <Figure
            className={loading || owedToday === 0 ? 'hidden sm:block' : undefined}
            label={t('home.till.owedToday')}
            value={loading ? '…' : amount(owedToday)}
            testId="till-owed"
          />
        )}
        {profit === null && <Figure className="hidden sm:block" label={t('home.till.sales')} value={loading ? '…' : saleCount} />}
      </dl>

      {till && hasSplit && !loading && (
        <div className="mt-5 hidden sm:block">
          <p className="mb-1.5 text-caption text-hero-muted">{t('home.till.splitTitle')}</p>
          <div
            className="flex h-2.5 overflow-hidden rounded-full bg-white/10"
            role="img"
            aria-label={t('home.till.splitLabel', { cash: drawerShare, other: otherShare, credit: creditShare })}
          >
            <div className="bg-hero-accent" style={{ width: `${drawerShare}%` }} />
            <div className="bg-hero-accent/60" style={{ width: `${otherShare}%` }} />
            <div className="bg-hero-accent/30" style={{ width: `${creditShare}%` }} />
          </div>
        </div>
      )}
    </section>
  );
}
