import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Button, EmptyState, cn, focusRing } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { getTransfers } from '../../../services/transferService';
import { branchParam, formatDateTime, formatQty } from '../stockShared';
import StatusBadge from '../parts/StatusBadge';
import ListSkeleton from '../parts/ListSkeleton';
import Pager from '../parts/Pager';
import StockIcon from '../parts/StockIcon';
import TransferRoute from './TransferRoute';

/** Transfers with one status ('all' = every status), newest first. */
export default function TransferList({ status, branchId, page, onPage, branches, showValue, rightsFor, onOpen, onReceive, onNew }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const params = { ...branchParam(branchId), ...(status !== 'all' ? { status } : {}), page, limit: 20 };
  const q = useQuery({
    queryKey: ['transfers', 'list', params],
    queryFn: () => getTransfers(params).then((r) => r.data),
  });

  if (q.isLoading) return <ListSkeleton rows={4} className="h-20" />;
  if (q.isError) {
    return (
      <EmptyState
        icon={<StockIcon name="truck" />}
        title={t('stock.errors.loadTitle')}
        message={t('stock.errors.load')}
        action={{ label: t('stock.errors.retry'), onClick: () => q.refetch() }}
      />
    );
  }
  const list = q.data?.data ?? [];
  if (list.length === 0) {
    return (
      <EmptyState
        icon={<StockIcon name="truck" />}
        title={t(`transfers.empty.${status}.title`)}
        message={t(`transfers.empty.${status}.message`)}
        action={onNew ? { label: t('transfers.actions.new'), onClick: onNew } : undefined}
      />
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-2">
        {list.map((tr) => {
          const rights = rightsFor(tr);
          return (
            <li
              key={tr._id}
              className="flex flex-col gap-3 rounded-lg border border-border bg-surface-raised p-3 sm:flex-row sm:items-center"
            >
              <button
                type="button"
                onClick={() => onOpen(tr._id)}
                className={cn('min-w-0 flex-1 rounded text-start', focusRing)}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-fg">{tr.transferNumber}</span>
                  <StatusBadge kind="transfer" status={tr.status} />
                  {tr.totalShortfallQuantity > 0 && (
                    <Badge variant="danger">{t('transfers.list.short', { qty: formatQty(tr.totalShortfallQuantity) })}</Badge>
                  )}
                </span>
                <TransferRoute transfer={tr} branches={branches} className="mt-1 block text-body-sm text-fg" />
                <span className="mt-0.5 block text-caption text-muted">
                  {t('transfers.list.summary', { count: tr.items?.length ?? 0, qty: formatQty(tr.totalQuantity) })}
                  {showValue ? ` · ${fmtCurr(tr.totalValue, 0)}` : ''}
                  {' · '}
                  {formatDateTime(tr.sentAt ?? tr.createdAt, i18n.language)}
                </span>
              </button>
              {rights.canReceive && (
                <Button size="sm" onClick={() => onReceive(tr)} className="shrink-0">
                  {t('transfers.actions.receive')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <Pager pagination={q.data?.pagination} page={page} onPage={onPage} />
    </>
  );
}
