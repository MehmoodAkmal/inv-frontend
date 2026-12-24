import { useTranslation } from 'react-i18next';
import { Skeleton, cn } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { percentChange, salesSplit } from './homeUtils';

/** Change versus yesterday as a small chip. */
function ChangeChip({ value }) {
  const { t } = useTranslation();
  if (value === null) {
    return <span className="text-caption text-hero-muted">{t('home.till.noCompare')}</span>;
  }
  const up = value >= 0;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-caption font-semibold',
        up ? 'bg-white/15 text-hero-accent' : 'bg-white/10 text-hero-fg'
      )}
    >
      <span aria-hidden="true">{up ? '▲' : '▼'}</span>
      {t('home.till.vsYesterday', { value: Math.abs(value).toFixed(0) })}
    </span>
  );
}

/**
 * "Today's till": today's sales (big) and the cash in the drawer right now,
 * shown separately because they are different numbers. The bar only shows how
 * today's sales were paid (cash in the drawer, another account, on credit);
 * it is never called "the till".
 */
export default function TillCard({ summary, loading, showCredit = true, showAccounts = true }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const today = summary?.today ?? {};
  const till = today.till ?? null;
  const sales = Number(till?.salesToday ?? today.totalAmount) || 0;
  const inDrawer = Number(till?.cashInDrawerNow) || 0;
  const other = showAccounts ? Number(till?.otherAccounts) || 0 : 0;
  const owed = showCredit ? Number(till?.owedFromToday) || 0 : 0;
  const drawerSales = Number(till?.cashSalesInDrawer) || 0;
  const [drawerShare, otherShare, creditShare] = salesSplit({ drawer: drawerSales, other, credit: owed });
  const hasSplit = drawerShare + otherShare + creditShare > 0;
  const change = percentChange(sales, summary?.yesterday?.totalAmount);

  return (
    <section
      aria-labelledby="till-title"
      className="relative overflow-hidden rounded-t-xl bg-hero px-5 pb-9 pt-5 text-hero-fg sm:px-7"
    >
      {/* Torn-receipt edge: notches the page colour into the bottom of the card */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 -bottom-1.5 h-3 bg-[radial-gradient(circle_at_8px_12px,rgb(var(--surface))_7px,transparent_7.5px)] bg-[length:16px_12px] bg-repeat-x"
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="till-title" className="text-caption font-semibold uppercase tracking-[0.18em] text-hero-muted rtl:tracking-normal">
            {t('home.till.title')}
          </h2>
          <p className="mt-2 text-body-sm text-hero-muted">{t('home.till.salesToday')}</p>
          {loading ? (
            <Skeleton className="mt-2 h-12 w-56 bg-white/10" />
          ) : (
            <p className="money mt-1 text-[2.75rem] font-bold leading-none text-white sm:text-[3.25rem]">
              {fmtCurr(sales, 0)}
            </p>
          )}
        </div>
        {!loading && <ChangeChip value={change} />}
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 text-body-sm sm:grid-cols-4">
        {till && (
          <div>
            <dt className="text-hero-muted">{t('home.till.cashInDrawer')}</dt>
            <dd className="money mt-1 font-semibold text-white" data-testid="till-drawer">
              {loading ? '…' : fmtCurr(inDrawer, 0)}
            </dd>
          </div>
        )}
        {!loading && Number(till?.paymentsUndone) > 0 && (
          <div>
            <dt className="text-hero-muted">{t('home.till.paymentsUndone')}</dt>
            <dd className="money mt-1 font-semibold text-white" data-testid="till-payments-undone">
              <bdi dir="ltr">−{fmtCurr(till.paymentsUndone, 0)}</bdi>
            </dd>
          </div>
        )}
        {showAccounts && (loading || other > 0) && (
          <div>
            <dt className="text-hero-muted">{t('home.till.otherAccounts')}</dt>
            <dd className="money mt-1 font-semibold text-white" data-testid="till-other">
              {loading ? '…' : fmtCurr(other, 0)}
            </dd>
          </div>
        )}
        {showCredit && (
          <div>
            <dt className="text-hero-muted">{t('home.till.owedToday')}</dt>
            <dd className="money mt-1 font-semibold text-white" data-testid="till-owed">
              {loading ? '…' : fmtCurr(till ? owed : Number(today.creditSales) || 0, 0)}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-hero-muted">{t('home.till.sales')}</dt>
          <dd className="money mt-1 font-semibold text-white">{loading ? '…' : today.saleCount ?? 0}</dd>
        </div>
      </dl>

      {till && hasSplit && !loading && (
        <div className="mt-5">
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
