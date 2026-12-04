import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card, Skeleton, cn, focusRing } from '../../design-system';
import { formatDate } from '../stock/stockShared';

function TransferList({ title, list, direction }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="px-4 py-3">
      <h3 className="text-body-sm font-semibold text-fg">{title}</h3>
      {list.length === 0 ? (
        <p className="mt-1 text-body-sm text-muted">{t('branchPage.transfers.none')}</p>
      ) : (
        <ul className="mt-1 divide-y divide-border">
          {list.slice(0, 5).map((tr) => {
            const other = direction === 'in' ? tr.fromBranchId?.name : tr.toBranchId?.name;
            const count = tr.items?.length ?? 0;
            return (
              <li key={tr._id} className="flex items-center justify-between gap-3 py-2 text-body-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-fg">
                    {t(direction === 'in' ? 'branchPage.transfers.from' : 'branchPage.transfers.to', { name: other ?? '' })}
                  </p>
                  <p className="truncate text-caption text-muted">
                    {tr.transferNumber} · {formatDate(tr.createdAt, i18n.language)}
                  </p>
                </div>
                <span className="shrink-0 text-caption text-muted">{t('branchPage.transfers.items', { count })}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Stock on the road to or from this branch. */
export default function BranchTransfersCard({ transfers }) {
  const { t } = useTranslation();
  const d = transfers.data ?? { incoming: [], outgoing: [] };
  return (
    <Card>
      <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
        <h2 className="text-body font-semibold text-fg">{t('branchPage.transfers.title')}</h2>
        <Link to="/stock/transfers" className={cn('rounded text-body-sm font-semibold text-primary hover:underline', focusRing)}>
          {t('branchPage.transfers.all')}
        </Link>
      </div>
      {transfers.isLoading ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-8 w-full" />
        </div>
      ) : (
        <div className="divide-y divide-dashed divide-border">
          <TransferList title={t('branchPage.transfers.incoming', { count: d.incoming.length })} list={d.incoming} direction="in" />
          <TransferList title={t('branchPage.transfers.outgoing', { count: d.outgoing.length })} list={d.outgoing} direction="out" />
        </div>
      )}
    </Card>
  );
}
