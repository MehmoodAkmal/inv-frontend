import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BranchDot, Skeleton, branchColorClass, cn, focusRing } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import PartFailed from './PartFailed';

/**
 * Owner only: every branch side by side. The bar on top shows each branch's
 * share of today's sales in its own colour, the tiles below give today, the
 * month so far and the month's net profit. A month that is not here (yet) shows
 * a dash, not 0. onRetry: given when today's numbers could not be loaded.
 */
export default function BranchStrip({ branches, todayRows, monthRows, loading, showCompare = true, showProfit = true, onRetry }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const list = (Array.isArray(branches) ? branches : []).filter((b) => b.isActive !== false);
  if (!loading && list.length < 2) return null; // one branch: the till card already says it all

  const today = new Map((todayRows ?? []).map((r) => [String(r.branchId), r]));
  const month = new Map((monthRows ?? []).map((r) => [String(r.branchId), r]));
  const totalToday = list.reduce((s, b) => s + (today.get(String(b._id))?.totalRevenue ?? 0), 0);

  return (
    <section aria-labelledby="branches-title" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="branches-title" className="text-title-sm font-bold text-fg">
          {t('home.branches.title')}
        </h2>
        {showCompare && (
          <Link to="/reports/branches" className={cn('rounded text-body-sm font-semibold text-primary hover:underline', focusRing)}>
            {t('home.branches.compare')}
          </Link>
        )}
      </div>

      {onRetry ? (
        <PartFailed onRetry={onRetry} />
      ) : loading ? (
        <Skeleton className="h-28 w-full" />
      ) : (
        <>
          <div className="flex h-3 overflow-hidden rounded-full bg-border" aria-hidden="true">
            {totalToday > 0 &&
              list.map((b) => {
                const v = today.get(String(b._id))?.totalRevenue ?? 0;
                return v > 0 ? (
                  <div key={b._id} className={branchColorClass(b, list)} style={{ width: `${(v / totalToday) * 100}%` }} />
                ) : null;
              })}
          </div>

          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((b) => {
              const d = today.get(String(b._id));
              const m = month.get(String(b._id));
              const share = totalToday > 0 ? Math.round(((d?.totalRevenue ?? 0) / totalToday) * 100) : 0;
              const net = m?.netProfit ?? 0;
              return (
                <li key={b._id} className="relative overflow-hidden rounded-lg border border-border bg-surface-raised p-4">
                  <span aria-hidden="true" className={cn('absolute inset-y-0 start-0 w-1', branchColorClass(b, list))} />
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex min-w-0 items-center gap-2 text-body-sm font-semibold text-fg">
                      <BranchDot colorClass={branchColorClass(b, list)} />
                      <span className="truncate">{b.name}</span>
                    </p>
                    <span className="text-caption text-muted">{t('home.branches.share', { value: share })}</span>
                  </div>
                  <p className="money mt-2 text-title font-bold text-fg">{fmtCurr(d?.totalRevenue ?? 0, 0)}</p>
                  <p className="text-caption text-muted">
                    {t('home.branches.todaySales', { count: d?.saleCount ?? 0 })}
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-dashed border-border pt-3 text-caption">
                    <div>
                      <dt className="text-muted">{t('home.branches.month')}</dt>
                      <dd className="money font-semibold text-fg">{monthRows ? fmtCurr(m?.totalRevenue ?? 0, 0) : '—'}</dd>
                    </div>
                    {showProfit && (
                      <div>
                        <dt className="text-muted">{t('home.branches.netProfit')}</dt>
                        <dd className={cn('money font-semibold', !monthRows ? 'text-muted' : net < 0 ? 'text-danger' : 'text-success')}>
                          {monthRows ? fmtCurr(net, 0) : '—'}
                        </dd>
                      </div>
                    )}
                  </dl>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
