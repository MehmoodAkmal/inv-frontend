import { useTranslation } from 'react-i18next';
import { Skeleton, cn } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { percentChange } from './homeUtils';

/** Change versus yesterday as a small chip. */
function ChangeChip({ value }) {
  const { t } = useTranslation();
  if (value === null) {
    return <span className="text-caption text-sidebar-muted">{t('home.till.noCompare')}</span>;
  }
  const up = value >= 0;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-caption font-semibold',
        up ? 'bg-primary/20 text-sidebar-accent' : 'bg-white/10 text-sidebar-fg'
      )}
    >
      <span aria-hidden="true">{up ? '▲' : '▼'}</span>
      {t('home.till.vsYesterday', { value: Math.abs(value).toFixed(0) })}
    </span>
  );
}

/**
 * "Today's till": the day's takings on a charcoal receipt with a torn edge.
 * Cash vs credit is shown as one split bar so the owner sees at a glance how
 * much of today is actually in the drawer.
 */
export default function TillCard({ summary, loading }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const today = summary?.today ?? {};
  const total = Number(today.totalAmount) || 0;
  const cash = Number(today.cashSales) || 0;
  const credit = Number(today.creditSales) || 0;
  const cashShare = total > 0 ? Math.round((cash / (cash + credit || 1)) * 100) : 0;
  const change = percentChange(total, summary?.yesterday?.totalAmount);

  return (
    <section
      aria-labelledby="till-title"
      className="relative overflow-hidden rounded-t-xl bg-sidebar px-5 pb-9 pt-5 text-sidebar-fg sm:px-7"
    >
      {/* Torn-receipt edge: notches the page colour into the bottom of the card */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 -bottom-1.5 h-3 bg-[radial-gradient(circle_at_8px_12px,rgb(var(--surface))_7px,transparent_7.5px)] bg-[length:16px_12px] bg-repeat-x"
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="till-title" className="text-caption font-semibold uppercase tracking-[0.18em] text-sidebar-muted rtl:tracking-normal">
            {t('home.till.title')}
          </h2>
          {loading ? (
            <Skeleton className="mt-3 h-12 w-56 bg-white/10" />
          ) : (
            <p className="money mt-2 text-[2.75rem] font-bold leading-none text-white sm:text-[3.25rem]">
              {fmtCurr(total, 0)}
            </p>
          )}
        </div>
        {!loading && <ChangeChip value={change} />}
      </div>

      <div className="mt-6">
        <div
          className="flex h-2.5 overflow-hidden rounded-full bg-white/10"
          role="img"
          aria-label={t('home.till.splitLabel', { cash: cashShare, credit: total > 0 ? 100 - cashShare : 0 })}
        >
          <div className="bg-primary" style={{ width: `${cashShare}%` }} />
          <div className="bg-sidebar-accent/60" style={{ width: `${total > 0 ? 100 - cashShare : 0}%` }} />
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-3 text-body-sm">
          <div>
            <dt className="flex items-center gap-1.5 text-sidebar-muted">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-primary" />
              {t('home.till.cash')}
            </dt>
            <dd className="money mt-1 font-semibold text-white">{loading ? '…' : fmtCurr(cash, 0)}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-sidebar-muted">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-sidebar-accent/60" />
              {t('home.till.credit')}
            </dt>
            <dd className="money mt-1 font-semibold text-white">{loading ? '…' : fmtCurr(credit, 0)}</dd>
          </div>
          <div>
            <dt className="text-sidebar-muted">{t('home.till.sales')}</dt>
            <dd className="money mt-1 font-semibold text-white">{loading ? '…' : today.saleCount ?? 0}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
