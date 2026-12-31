import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, Card, Skeleton, cn, focusRing } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import PartFailed from './PartFailed';
import { timeAgo } from './homeUtils';

/** The last few sales, newest first, in plain words. onRetry: given when they could not be loaded. */
export default function RecentSales({ sales, branches, loading, onRetry }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const list = Array.isArray(sales) ? sales : [];
  const branchName = new Map((Array.isArray(branches) ? branches : []).map((b) => [String(b._id), b.name]));

  return (
    <Card>
      <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
        <h2 className="text-body font-semibold text-fg">{t('home.recent.title')}</h2>
        <Link to="/sales" className={cn('rounded text-body-sm font-semibold text-primary hover:underline', focusRing)}>
          {t('home.recent.all')}
        </Link>
      </div>
      {onRetry ? (
        <PartFailed onRetry={onRetry} />
      ) : loading ? (
        <div className="space-y-3 p-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="p-6 text-center">
          <p className="text-body-sm font-semibold text-fg">{t('home.recent.empty')}</p>
          <Link to="/pos" className={cn('mt-1 inline-block rounded text-body-sm font-semibold text-primary hover:underline', focusRing)}>
            {t('home.recent.makeFirst')}
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {list.map((s) => {
            const items = s.items ?? [];
            const first = items[0]?.itemName ?? t('home.recent.sale');
            const more = items.length - 1;
            const ago = timeAgo(s.createdAt);
            const branch = branchName.get(String(s.branchId?._id ?? s.branchId));
            return (
              <li key={s._id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body-sm font-medium text-fg">
                    {first}
                    {more > 0 && <span className="text-muted"> {t('home.recent.more', { count: more })}</span>}
                  </p>
                  <p className="truncate text-caption text-muted">
                    {t(`home.recent.ago.${ago.unit}`, { count: ago.value })}
                    {branch ? ` · ${branch}` : ''}
                  </p>
                </div>
                <Badge variant={s.paymentType === 'credit' ? 'warning' : 'success'}>
                  {s.paymentType === 'credit' ? t('home.till.credit') : t('home.till.cash')}
                </Badge>
                <span className="money w-24 text-end text-body-sm font-semibold text-fg">{fmtCurr(s.totalAmount, 0)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
